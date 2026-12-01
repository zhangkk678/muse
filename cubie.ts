// cubie.ts — cubie model of the 3x3x3 cube, written for this entry.
//
// A cube state is the result of applying moves to the solved cube.  States are
// stored as four arrays: corner permutation/orientation (cp[8], co[8]) and edge
// permutation/orientation (ep[12], eo[12]).  Corner order: URF, UFL, ULB, UBR,
// DFR, DLF, DBL, DRB.  Edge order: UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL,
// BR.  Faces are numbered U=0, R=1, F=2, D=3, L=4, B=5, and a move number is
// face*3 + power with power 0 = clockwise quarter, 1 = half, 2 = counter-
// clockwise quarter (the half-turn metric: every move number is one move).
//
// Composition convention: compose(a, b) is "a first, then b", i.e.
// compose(a, b).cp[i] = a.cp[b.cp[i]].  This matches how a move sequence
// builds a state: state = m1 ∘ m2 ∘ ... ∘ mk, and a sequence T solves a
// scramble S exactly when S ∘ T is the identity.

export const FACES = 'URFDLB';
export const N_MOVES = 18;

export interface Cubie {
  cp: number[];
  co: number[];
  ep: number[];
  eo: number[];
}

export function identityCube(): Cubie {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

export function cloneCube(c: Cubie): Cubie {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}

export function isIdentity(c: Cubie): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

// The six clockwise quarter turns as cubie permutations/orientation deltas.
// These arrays are the definition of the puzzle (the same face-turn action the
// kit's checker replays); everything else in this entry is built on them.
const QUARTER: Cubie[] = [
  // U
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // R
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // F
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  // D
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // L
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // B
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

/** compose(a, b): the state reached by doing a, then b. */
export function compose(a: Cubie, b: Cubie): Cubie {
  const cp = new Array<number>(8);
  const co = new Array<number>(8);
  const ep = new Array<number>(12);
  const eo = new Array<number>(12);
  for (let i = 0; i < 8; i++) {
    const j = b.cp[i];
    cp[i] = a.cp[j];
    co[i] = (a.co[j] + b.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    const j = b.ep[i];
    ep[i] = a.ep[j];
    eo[i] = (a.eo[j] + b.eo[i]) % 2;
  }
  return { cp, co, ep, eo };
}

/** The inverse state: compose(c, invert(c)) is the identity. */
export function invert(c: Cubie): Cubie {
  const cp = new Array<number>(8);
  const co = new Array<number>(8);
  const ep = new Array<number>(12);
  const eo = new Array<number>(12);
  for (let i = 0; i < 8; i++) cp[c.cp[i]] = i;
  for (let i = 0; i < 8; i++) co[i] = (3 - c.co[cp[i]]) % 3;
  for (let i = 0; i < 12; i++) ep[c.ep[i]] = i;
  for (let i = 0; i < 12; i++) eo[i] = c.eo[ep[i]] % 2;
  return { cp, co, ep, eo };
}

/** The 18 moves as cubie states: MOVES[face*3 + power]. */
export const MOVES: Cubie[] = (() => {
  const out: Cubie[] = [];
  for (let f = 0; f < 6; f++) {
    const q = QUARTER[f];
    const h = compose(q, q);
    const c = compose(h, q);
    out.push(q, h, c);
  }
  return out;
})();

/** Apply one move number to a state, returning a new state. */
export function applyMove(c: Cubie, m: number): Cubie {
  return compose(c, MOVES[m]);
}

/** Apply a move sequence to a state, returning a new state. */
export function applyMoves(c: Cubie, ms: number[]): Cubie {
  let r = c;
  for (const m of ms) r = compose(r, MOVES[m]);
  return r;
}

/** The move number that undoes move m (quarter <-> counter-quarter, half fixed). */
export function inverseMove(m: number): number {
  const p = m % 3;
  return p === 1 ? m : m + (2 - 2 * p); // 0 -> +2, 2 -> -2, 1 -> same
}

/** A sequence that undoes the given sequence (reverse order, invert each). */
export function inverseSequence(ms: number[]): number[] {
  const out = new Array<number>(ms.length);
  for (let i = 0; i < ms.length; i++) out[i] = inverseMove(ms[ms.length - 1 - i]);
  return out;
}

export function moveName(m: number): string {
  return FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
}

export function parseMoveToken(tok: string): number {
  const f = FACES.indexOf(tok[0]);
  if (f < 0 || tok.length > 2) return -1;
  if (tok.length === 1) return f * 3;
  if (tok[1] === '2') return f * 3 + 1;
  if (tok[1] === "'") return f * 3 + 2;
  return -1;
}

// ---- Facelet conversion -------------------------------------------------
// Facelet order is Kociemba's: faces U, R, F, D, L, B, nine facelets each,
// row by row as the face is seen from outside (the kit's net).  The tables
// below say, for each cubie position, which facelet indices show its colours.

const cf = (face: string, n: number) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET: number[][] = [
  [cf('U', 9), cf('R', 1), cf('F', 3)], [cf('U', 7), cf('F', 1), cf('L', 3)],
  [cf('U', 1), cf('L', 1), cf('B', 3)], [cf('U', 3), cf('B', 1), cf('R', 3)],
  [cf('D', 3), cf('F', 9), cf('R', 7)], [cf('D', 1), cf('L', 9), cf('F', 7)],
  [cf('D', 7), cf('B', 9), cf('L', 7)], [cf('D', 9), cf('R', 9), cf('B', 7)],
];
const EDGE_FACELET: number[][] = [
  [cf('U', 6), cf('R', 2)], [cf('U', 8), cf('F', 2)], [cf('U', 4), cf('L', 2)], [cf('U', 2), cf('B', 2)],
  [cf('D', 6), cf('R', 8)], [cf('D', 2), cf('F', 8)], [cf('D', 4), cf('L', 8)], [cf('D', 8), cf('B', 8)],
  [cf('F', 6), cf('R', 4)], [cf('F', 4), cf('L', 6)], [cf('B', 6), cf('L', 4)], [cf('B', 4), cf('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

export const SOLVED_FACELETS =
  'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';

/** The facelet string of a cubie state (centres stay in standard places). */
export function toFacelets(c: Cubie): string {
  const out = new Array<string>(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) {
    for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  }
  for (let i = 0; i < 12; i++) {
    for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  }
  return out.join('');
}

/**
 * Parse a facelet string whose centres are in the standard places (true of
 * every scrambled cube: face turns never move centres relative to the frame).
 * Returns null when the string names no reachable cube.
 */
export function fromFacelets(s: string): Cubie | null {
  if (!/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = identityCube();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const a = s[CORNER_FACELET[i][ori]];
    const b = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const d = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === a && cc[1] === b && cc[2] === d);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  if (toFacelets(c) !== s) return null;
  // Reachability: twist sum 0 mod 3, flip sum 0 mod 2, matching parities.
  let ts = 0, fs = 0;
  for (const x of c.co) ts += x;
  for (const x of c.eo) fs += x;
  if (ts % 3 !== 0 || fs % 2 !== 0) return null;
  const parity = (p: number[]) => {
    let inv = 0;
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) inv++;
    return inv % 2;
  };
  if (parity(c.cp) !== parity(c.ep)) return null;
  return c;
}

// ---- Whole-cube rotations, via 3D facelet geometry -----------------------
// Each facelet gets a 3D position and outward normal.  A spatial rotation
// (a 3x3 signed permutation matrix with determinant +1) permutes facelets;
// applying it to a facelet string gives the same physical cube re-gripped.
// The rotated string's centres are permuted, so colours are renamed by the
// centre colours to bring centres back to standard places; the result parses
// with fromFacelets and is the cube "seen from" the rotated frame.

interface FaceletGeom { pos: [number, number, number]; nrm: [number, number, number] }

const FACELET_GEOM: FaceletGeom[] = (() => {
  // normal, "right" (increasing column), "down" (increasing row) per face,
  // under the net's viewing conventions.
  const defs: Record<string, { n: [number, number, number]; r: [number, number, number]; d: [number, number, number] }> = {
    U: { n: [0, 1, 0], r: [1, 0, 0], d: [0, 0, 1] },
    D: { n: [0, -1, 0], r: [1, 0, 0], d: [0, 0, -1] },
    F: { n: [0, 0, 1], r: [1, 0, 0], d: [0, -1, 0] },
    B: { n: [0, 0, -1], r: [-1, 0, 0], d: [0, -1, 0] },
    R: { n: [1, 0, 0], r: [0, 0, -1], d: [0, -1, 0] },
    L: { n: [-1, 0, 0], r: [0, 0, 1], d: [0, -1, 0] },
  };
  const out: FaceletGeom[] = new Array(54);
  for (let f = 0; f < 6; f++) {
    const { n, r, d } = defs[FACES[f]];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const pos: [number, number, number] = [
          n[0] + r[0] * (col - 1) + d[0] * (row - 1),
          n[1] + r[1] * (col - 1) + d[1] * (row - 1),
          n[2] + r[2] * (col - 1) + d[2] * (row - 1),
        ];
        out[f * 9 + row * 3 + col] = { pos, nrm: n };
      }
    }
  }
  return out;
})();

type Mat3 = [number, number, number, number, number, number, number, number, number];

function applyMat(m: Mat3, v: [number, number, number]): [number, number, number] {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

/** Facelet permutation for a spatial rotation: rotated[perm[i]] = original[i]. */
function rotationPerm(m: Mat3): number[] {
  const key = (p: [number, number, number], n: [number, number, number]) =>
    p.join(',') + '|' + n.join(',');
  const index = new Map<string, number>();
  FACELET_GEOM.forEach((g, i) => index.set(key(g.pos, g.nrm), i));
  const perm = new Array<number>(54);
  for (let i = 0; i < 54; i++) {
    const g = FACELET_GEOM[i];
    const j = index.get(key(applyMat(m, g.pos), applyMat(m, g.nrm)));
    if (j === undefined) throw new Error('rotation does not map facelets to facelets');
    perm[i] = j;
  }
  return perm;
}

/** Apply a facelet permutation and rename colours so centres are standard. */
export function permuteFacelets(s: string, perm: number[]): string {
  const moved = new Array<string>(54);
  for (let i = 0; i < 54; i++) moved[perm[i]] = s[i];
  // The colour now sitting at face F's centre belongs to face rename[that colour].
  const rename = new Map<string, string>();
  for (let f = 0; f < 6; f++) rename.set(moved[9 * f + 4], FACES[f]);
  return moved.map((ch) => rename.get(ch)!).join('');
}

export interface RotationView {
  /** Facelet permutation of this spatial rotation. */
  perm: number[];
  /** moveMap[m'] = the move in the original frame equal to doing m' in the rotated frame. */
  moveMap: number[];
}

const ROT_X: Mat3 = [1, 0, 0, 0, 0, -1, 0, 1, 0]; // (x,y,z) -> (x,-z,y)
const ROT_Y: Mat3 = [0, 0, 1, 0, 1, 0, -1, 0, 0]; // (x,y,z) -> (z,y,-x)

/** All 24 spatial rotations as views, in a fixed deterministic order. */
export const ROTATION_VIEWS: RotationView[] = (() => {
  const mul = (a: Mat3, b: Mat3): Mat3 => {
    const o = new Array<number>(9) as Mat3;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
    }
    return o;
  };
  const ID: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const seen = new Set<string>();
  const mats: Mat3[] = [];
  const queue: Mat3[] = [ID];
  seen.add(ID.join(','));
  while (queue.length > 0) {
    const m = queue.shift()!;
    mats.push(m);
    for (const g of [ROT_X, ROT_Y]) {
      const n = mul(g, m);
      const k = n.join(',');
      if (!seen.has(k)) { seen.add(k); queue.push(n); }
    }
  }
  if (mats.length !== 24) throw new Error(`expected 24 rotations, got ${mats.length}`);

  // A fixed asymmetric probe scramble used to identify, for each rotation,
  // which original-frame move equals each rotated-frame move: rotating the
  // probed cube after move m must equal the rotated probed cube after m'.
  const probe = fromFacelets(SOLVED_FACELETS)!;
  const probeMoves = [0, 4, 8, 13, 2, 15, 10, 6, 17, 1, 12]; // fixed scramble
  const probeState = applyMoves(probe, probeMoves);
  const probeFacelets = toFacelets(probeState);

  return mats.map((m) => {
    const perm = rotationPerm(m);
    const rotatedProbe = permuteFacelets(probeFacelets, perm);
    const moveMap = new Array<number>(N_MOVES);
    for (let mp = 0; mp < N_MOVES; mp++) {
      const target = toFacelets(applyMove(fromFacelets(rotatedProbe)!, mp));
      let found = -1;
      for (let mo = 0; mo < N_MOVES; mo++) {
        const cand = permuteFacelets(toFacelets(applyMove(probeState, mo)), perm);
        if (cand === target) { found = mo; break; }
      }
      if (found < 0) throw new Error('rotation move map incomplete');
      moveMap[mp] = found;
    }
    return { perm, moveMap };
  });
})();
