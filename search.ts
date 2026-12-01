// search.ts — the solver: Kociemba two-phase IDA* with the strength tricks
// that separate it from a plain first-solution two-phase:
//
//   * many views of the same cube: all 24 whole-cube rotations and the
//     inverse cube (48 views), each view solved independently and the
//     shortest solution kept, mapped back into the original frame;
//   * iterative improvement: a first solution (<= 22) is found quickly,
//     then the search keeps hunting for strictly shorter ones (total
//     length ascending, so refutations are shallow and heavily pruned)
//     until the node budget runs out or the length reaches 14 (at or
//     under every par in this contest, so no points are left behind);
//   * every limit is a node count, never the clock, so two runs of the
//     same input produce byte-identical output.
//
// Phase 1 searches (twist, flip, slice) into G1; phase 2 finishes inside
// G1 with (cornPerm, edgePerm, slicePerm).  Both use IDA* with the exact
// projected-distance pruning tables from tables.ts.  The phase-1 DFS
// carries the edge permutation in a preallocated stack, so reaching a G1
// node costs a few dozen operations and no allocation.  A move-order rule
// (on one axis, faces in increasing face order, never the same face twice
// in a row) prunes commuting duplicates; it is safe because moves on one
// axis commute, so every solution has a canonical form of equal length.

import {
  invert, inverseSequence,
  isIdentity, fromFacelets, toFacelets, permuteFacelets, ROTATION_VIEWS as RV,
  MOVES,
} from './cubie.ts';
import type { Cubie as CubieT } from './cubie.ts';
import {
  N_SLICE, N_SPERM, SLICE_SOLVED, PHASE2_MOVES,
  twistMove, flipMove, sliceMove, cornPermMove, edgePermMove, slicePermMove,
  twistOf, flipOf, sliceOf, cornPermOf,
  phase1Bound, phase2Bound,
} from './tables.ts';

class CapOut extends Error {}

// One axis per face pair: U/D = 0, R/L = 1, F/B = 2.
const AXIS = [0, 1, 2, 0, 1, 2];
const MAX_DEPTH = 25;

export interface SolveOptions {
  /** Total node budget across all views for one cube. */
  nodeBudget: number;
  /** Per-view node cap for the quick first-solution round (round A). */
  roundACap?: number;
  /** Per-view node caps for the improvement cycles (rounds B, C, ...). */
  improveCaps?: number[];
}

export class Solver {
  nodes = 0;
  private viewStart = 0;
  private viewCap = 0;
  private moves1: number[] = new Array(MAX_DEPTH);
  private moves2: number[] = new Array(MAX_DEPTH);
  private epStack = new Int8Array(MAX_DEPTH * 12);
  private kid1 = new Int32Array(MAX_DEPTH * 18 * 5);
  private kidH1 = new Int32Array(MAX_DEPTH * 18);
  private kid2 = new Int32Array(MAX_DEPTH * 10 * 4);
  private kidH = new Int32Array(MAX_DEPTH * 10);
  private bucketCnt1 = new Int32Array(MAX_DEPTH * 32);
  private bucketOrd1 = new Int32Array(MAX_DEPTH * 18);
  private bucketCnt2 = new Int32Array(MAX_DEPTH * 32);
  private bucketOrd2 = new Int32Array(MAX_DEPTH * 18);
  private solution: number[] | null = null;
  private foundDepth2 = 0;

  private tick(): void {
    this.nodes++;
    if (this.nodes - this.viewStart > this.viewCap) throw new CapOut();
  }

  /** Phase-2 attempt from the current phase-1 prefix of length d1. */
  private tryPhase2(cperm: number, d1: number, totalLimit: number): boolean {
    const limit2 = totalLimit - d1;
    if (limit2 < 0) return false;
    const off = d1 * 12;
    const ep = this.epStack;
    // edgePerm = rank of ep[off..off+7]; slicePerm = rank of ep[off+8..]-8.
    let cnt = 0;
    let epRank = 0;
    for (let i = 0; i < 8; i++) {
      cnt = 0;
      const v = ep[off + i];
      for (let j = i + 1; j < 8; j++) if (ep[off + j] < v) cnt++;
      epRank = epRank * (8 - i) + cnt;
    }
    let spRank = 0;
    for (let i = 0; i < 4; i++) {
      cnt = 0;
      const v = ep[off + 8 + i];
      for (let j = i + 1; j < 4; j++) if (ep[off + 8 + j] < v) cnt++;
      spRank = spRank * (4 - i) + cnt;
    }
    const a = cornSlicePruneAt(cperm, spRank);
    const b = edgeSlicePruneAt(epRank, spRank);
    const h2 = a > b ? a : b;
    if (h2 > limit2) return false;
    const prev = d1 > 0 ? this.moves1[d1 - 1] : -1;
    // IDA*: try phase-2 lengths from the lower bound up, so the first
    // completion found for this phase-1 prefix is its shortest.
    for (let l2 = h2; l2 <= limit2; l2++) {
      if (this.dfs2(cperm, epRank, spRank, 0, l2, prev)) {
        this.solution = this.moves1.slice(0, d1).concat(this.moves2.slice(0, this.foundDepth2));
        return true;
      }
    }
    return false;
  }

  private dfs2(cp: number, ep: number, sp: number, depth: number, limit: number, prev: number): boolean {
    this.tick();
    if (cp === 0 && ep === 0 && sp === 0) {
      this.foundDepth2 = depth;
      return true;
    }
    if (depth >= limit) return false;
    const a = cornSlicePruneAt(cp, sp);
    const b = edgeSlicePruneAt(ep, sp);
    if ((a > b ? a : b) > limit - depth) return false;
    const cpRow = cp * 18;
    const epRow = ep * 18;
    const spRow = sp * 18;
    // Generate children with their bounds, then visit most promising first.
    // Scratch is per-depth: recursion must not clobber a parent's list.
    const base = depth * 40;
    const hBase = depth * 10;
    let n = 0;
    for (let i = 0; i < PHASE2_MOVES.length; i++) {
      const m = PHASE2_MOVES[i];
      const face = (m / 3) | 0;
      if (prev >= 0) {
        const pf = (prev / 3) | 0;
        if (AXIS[face] === AXIS[pf] && face <= pf) continue;
      }
      const ncp = cornPermMove[cpRow + m];
      const nep = edgePermMove[epRow + m];
      const nsp = slicePermMove[spRow + m];
      const a = cornSlicePruneAt(ncp, nsp);
      const b = edgeSlicePruneAt(nep, nsp);
      const h = a > b ? a : b;
      if (h > limit - depth - 1) continue;
      this.kid2[base + n * 4] = m;
      this.kid2[base + n * 4 + 1] = ncp;
      this.kid2[base + n * 4 + 2] = nep;
      this.kid2[base + n * 4 + 3] = nsp;
      this.kidH[hBase + n] = h;
      n++;
    }
    // Counting sort by bound ascending (bounds are small integers).
    const ord = this.orderChildren(this.kidH, hBase, n, depth, true);
    for (let oi = 0; oi < n; oi++) {
      const i = ord[oi];
      const m = this.kid2[base + i * 4];
      this.moves2[depth] = m;
      if (this.dfs2(this.kid2[base + i * 4 + 1], this.kid2[base + i * 4 + 2], this.kid2[base + i * 4 + 3], depth + 1, limit, m)) return true;
    }
    return false;
  }

  /** Indices of the n children sorted by their bound (counting sort). */
  private orderChildren(hArr: Int32Array, hBase: number, n: number, depth: number, phase2: boolean): Int32Array {
    const cnt = phase2 ? this.bucketCnt2 : this.bucketCnt1;
    const ord = phase2 ? this.bucketOrd2 : this.bucketOrd1;
    const cntBase = depth * 32;
    for (let i = 0; i < 32; i++) cnt[cntBase + i] = 0;
    for (let i = 0; i < n; i++) cnt[cntBase + hArr[hBase + i]]++;
    let sum = 0;
    for (let i = 0; i < 32; i++) {
      const c = cnt[cntBase + i];
      cnt[cntBase + i] = sum;
      sum += c;
    }
    const oBase = depth * 18;
    for (let i = 0; i < n; i++) ord[oBase + cnt[cntBase + hArr[hBase + i]]++] = i;
    return ord.subarray(oBase, oBase + n);
  }

  private dfs1(
    twist: number, flip: number, slice: number, cperm: number,
    depth: number, maxD1: number, totalLimit: number,
  ): boolean {
    this.tick();
    if (twist === 0 && flip === 0 && slice === SLICE_SOLVED) {
      if (this.tryPhase2(cperm, depth, totalLimit)) return true;
      if (depth >= maxD1) return false;
    }
    if (depth >= maxD1) return false;
    const a = twistSlicePruneAt(twist, slice);
    const b = flipSlicePruneAt(flip, slice);
    if ((a > b ? a : b) > maxD1 - depth) return false;
    const prev = depth > 0 ? this.moves1[depth - 1] : -1;
    const tRow = twist * 18;
    const fRow = flip * 18;
    const sRow = slice * 18;
    const cRow = cperm * 18;
    const ep = this.epStack;
    const curOff = depth * 12;
    const nxtOff = curOff + 12;
    // Children with bounds, most promising first (per-depth scratch).
    const base = depth * 18 * 5;
    const hBase = depth * 18;
    let n = 0;
    for (let m = 0; m < 18; m++) {
      const face = (m / 3) | 0;
      if (prev >= 0) {
        const pf = (prev / 3) | 0;
        if (AXIS[face] === AXIS[pf] && face <= pf) continue;
      }
      const nt = twistMove[tRow + m];
      const nf = flipMove[fRow + m];
      const ns = sliceMove[sRow + m];
      const a = twistSlicePruneAt(nt, ns);
      const b = flipSlicePruneAt(nf, ns);
      const h = a > b ? a : b;
      if (h > maxD1 - depth - 1) continue;
      this.kid1[base + n * 5] = m;
      this.kid1[base + n * 5 + 1] = nt;
      this.kid1[base + n * 5 + 2] = nf;
      this.kid1[base + n * 5 + 3] = ns;
      this.kid1[base + n * 5 + 4] = cornPermMove[cRow + m];
      this.kidH1[hBase + n] = h;
      n++;
    }
    const ord = this.orderChildren(this.kidH1, hBase, n, depth, false);
    for (let oi = 0; oi < n; oi++) {
      const i = ord[oi];
      const m = this.kid1[base + i * 5];
      const mep = MOVES[m].ep;
      for (let k = 0; k < 12; k++) ep[nxtOff + k] = ep[curOff + mep[k]];
      this.moves1[depth] = m;
      if (this.dfs1(
        this.kid1[base + i * 5 + 1], this.kid1[base + i * 5 + 2], this.kid1[base + i * 5 + 3],
        this.kid1[base + i * 5 + 4],
        depth + 1, maxD1, totalLimit,
      )) return true;
    }
    return false;
  }

  /** Prepare per-view search state; returns the root coordinates. */
  private beginView(viewCube: CubieT, cap: number): { twist: number; flip: number; slice: number; cperm: number; h1: number } {
    this.viewStart = this.nodes;
    this.viewCap = cap;
    this.solution = null;
    for (let i = 0; i < 12; i++) this.epStack[i] = viewCube.ep[i];
    const twist = twistOf(viewCube.co);
    const flip = flipOf(viewCube.eo);
    const slice = sliceOf(viewCube.ep);
    const cperm = cornPermOf(viewCube.cp);
    return { twist, flip, slice, cperm, h1: phase1Bound(twist, flip, slice) };
  }

  /** First-solution mode: phase-1 depth ascending, generous phase 2. */
  private solveViewFirst(viewCube: CubieT, totalLimit: number, cap: number): number[] | null {
    const { twist, flip, slice, cperm, h1 } = this.beginView(viewCube, cap);
    const maxD1 = Math.min(12, totalLimit);
    try {
      for (let d1 = h1; d1 <= maxD1; d1++) {
        if (this.dfs1(twist, flip, slice, cperm, 0, d1, totalLimit)) return this.solution;
      }
    } catch (e) {
      if (e instanceof CapOut) return this.solution;
      throw e;
    }
    return null;
  }


  /** Solve one cube (cubie form) to the shortest sequence found in budget. */
  solve(cube: CubieT, opts: SolveOptions): number[] {
    if (isIdentity(cube)) return [];
    const facelets = toFacelets(cube);

    // The six rotations that bring each face to U (first such rotation in
    // the fixed view order), for the quick round; all 24 for later rounds.
    const six: number[] = [];
    for (let f = 0; f < 6; f++) {
      for (let v = 0; v < RV.length; v++) {
        if (((RV[v].perm[9 * f + 4] / 9) | 0) === 0) { six.push(v); break; }
      }
    }

    let best: number[] | null = null;
    const totalStart = this.nodes;

    const viewCubeOf = (viewIdx: number, inv: boolean): CubieT => {
      const view = RV[viewIdx];
      let vc = fromFacelets(permuteFacelets(facelets, view.perm))!;
      if (inv) vc = invert(vc);
      return vc;
    };
    const accept = (viewIdx: number, inv: boolean, sol: number[] | null): void => {
      if (sol === null) return;
      let out = inv ? inverseSequence(sol) : sol;
      out = out.map((m) => RV[viewIdx].moveMap[m]);
      if (best === null || out.length < best.length) best = out;
    };

    // Every view call is capped by both its cycle cap and the cube's
    // remaining node budget, so the budget is a hard bound (plus one
    // in-flight node or two), never overshot by a whole cap.
    const remaining = (): number => totalStart + opts.nodeBudget - this.nodes;

    // Round A: quick pass over 6 orientations x {normal, inverse} to land
    // a first solution (target 22, first-solution mode).
    const roundACap = opts.roundACap ?? 250_000;
    for (const v of six) {
      if (remaining() <= 0 && best !== null) break;
      accept(v, false, this.solveViewFirst(viewCubeOf(v, false), 22, Math.min(roundACap, Math.max(remaining(), 1))));
      if (remaining() <= 0 && best !== null) break;
      accept(v, true, this.solveViewFirst(viewCubeOf(v, true), 22, Math.min(roundACap, Math.max(remaining(), 1))));
      if (best !== null && best.length <= 18) break;
    }
    // Rounds B/C: cycle rotations x {normal, inverse} — the 12 quick
    // orientations first, then all 48 — each call hunting (first-solution
    // mode) for a solution strictly shorter than the current best, so
    // `best` ratchets down until the budget is spent or it reaches 14.
    for (const cap of opts.improveCaps ?? [1_500_000, 4_000_000]) {
      if (best !== null && best.length <= 14) break;
      if (remaining() <= 0 && best !== null) break;
      const order: number[] = [];
      for (const v of six) order.push(v);
      for (let v = 0; v < RV.length; v++) if (!six.includes(v)) order.push(v);
      for (const v of order) {
        for (const inv of [false, true]) {
          if (best !== null && best.length <= 14) break;
          if (remaining() <= 0 && best !== null) break;
          accept(v, inv, this.solveViewFirst(viewCubeOf(v, inv), best === null ? 22 : best.length - 1, Math.min(cap, Math.max(remaining(), 1))));
        }
        if (best !== null && best.length <= 14) break;
        if (remaining() <= 0 && best !== null) break;
      }
    }

    if (best === null) {
      // Correctness safety net: a plain deep search on the identity view.
      // Not expected to run — round A finds a solution for any real cube —
      // but a solved answer at any length beats an unanswered instance.
      const sol = this.solveViewFirst(cube, 24, Number.MAX_SAFE_INTEGER);
      if (sol === null) throw new Error('no solution found');
      best = sol;
    }
    return best;
  }
}

// Local aliases for the pruning tables (imported lazily through tables.ts's
// exported getters would cost a call per node; instead the tables module
// exposes the arrays and we bind them here at search time).
import {
  twistSlicePrune, flipSlicePrune, cornSlicePrune, edgeSlicePrune,
} from './tables.ts';

function twistSlicePruneAt(twist: number, slice: number): number {
  return twistSlicePrune[twist * N_SLICE + slice];
}
function flipSlicePruneAt(flip: number, slice: number): number {
  return flipSlicePrune[flip * N_SLICE + slice];
}
function cornSlicePruneAt(cperm: number, sperm: number): number {
  return cornSlicePrune[cperm * N_SPERM + sperm];
}
function edgeSlicePruneAt(eperm: number, sperm: number): number {
  return edgeSlicePrune[eperm * N_SPERM + sperm];
}
