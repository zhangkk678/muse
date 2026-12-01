# Rubik's Cube solver — make.fun bounty entry

An original Kociemba two-phase solver in TypeScript (Node standard library
only, no dependencies), strengthened with multi-view search, inverse-cube
solving, bound-ordered move generation and a deterministic node budget.

## Entry layout (what gets submitted)

The entry is exactly these four files at the repo root (~42 KB total,
limit is 1 MiB):

| file | role |
|---|---|
| `main.ts` | **I/O adapter** (see below) + driver |
| `cubie.ts` | cubie model, facelet conversion, moves, 24 rotation views |
| `tables.ts` | coordinates, move tables, pruning tables (all built at startup) |
| `search.ts` | two-phase IDA* search and the multi-view improving driver |

Everything else in this working directory (`kit/`, `test/`, `test-out/`,
`kit*.bin`) is local test material and is **not** part of the entry.

## I/O contract (from the official kit's starter — matched exactly)

- Run as `node /bot/main.ts` (Node 22, type-stripped TypeScript).
- Input: env `MAKEFUN_INPUT_DIR` (default `/input`) holds one subdirectory
  per instance (`i001`…`i010`, sorted); each contains `cube.txt` with the
  54-char facelet string in Kociemba order (U, R, F, D, L, B); trailing
  newline is trimmed.
- Output: env `MAKEFUN_OUTPUT_DIR` (default `/output`); for each instance
  id the adapter creates `<OUTPUT>/<id>/` and writes `solution.txt`:
  space-separated move names (face letter + optional `'` or `2`), one
  trailing newline, ≤ 1024 bytes.

**The adapter is `main.ts` in full** — it is ~60 lines and touches nothing
in the solver core. To rewire the contract, only `main.ts` changes: the
core entry point is `Solver.solve(cubieCube, { nodeBudget }) -> number[]`
(move indices 0..17), with `fromFacelets()` / move names in `cubie.ts`.

## Design

- **Cubie model** (`cubie.ts`): corner/edge permutation + orientation,
  standard Kociemba conventions; move tables derived from the basic moves.
  The 24 whole-cube rotation views are computed from 3D facelet geometry
  (each view is a facelet permutation + its induced move map), so a view's
  solution maps back to the original cube exactly.
- **Coordinates & tables** (`tables.ts`): twist (2187), flip (2048),
  slice (495), corner permutation (40320), edge permutation (40320),
  slice permutation (24). Move tables are built from representative
  states at startup; pruning tables (twist×slice, flip×slice,
  cornerPerm×slicePerm, edgePerm×slicePerm) are built by BFS at startup.
  Startup cost ≈ 1 s, memory a few MB — no data files.
- **Search** (`search.ts`): two-phase IDA*.
  - Phase 1 searches (twist, flip, slice) to the subgroup
    G1 = ⟨U, D, R2, F2, L2, B2⟩ with combined pruning bounds; at each G1
    node the edge permutation is reconstructed allocation-free from a
    preallocated stack and phase 2 (corner/edge/slice permutations) runs
    as its own IDA* from its lower bound up to the remaining length.
  - Children in both phases are generated with their pruning bounds and
    visited best-bound-first (counting sort — bounds are small integers).
    This was the single biggest strength win: it turns most
    "first solution ≤ 22" searches into 16–19-move solutions.
  - **Views**: the cube is solved under all 24 rotations × {normal,
    inverse} = 48 views. Round A takes quick first solutions from 6
    orientations × {normal, inverse}; improvement rounds then hunt for a
    solution strictly shorter than the current best, ratcheting it down.
  - **Determinism**: all limits are node counts, never wall-clock. Every
    view call is capped by both its cycle cap and the cube's remaining
    budget (4,000,000 nodes/cube in `main.ts`), so output bytes are
    identical across runs (verified).
  - Safety net: if no view produced any solution (cannot happen for valid
    scrambles), a plain deep search on the identity view guarantees an
    answer for any solvable cube.

## Sandbox fit (1 CPU, 512 MB, 60 s for 10 cubes)

- Measured locally (Node 24, comparable single core): full practice set in
  **~27 s** including ~1 s of table generation; ~1.5–1.7 M search
  nodes/s. Node budgets cap the work, so wall time scales only with CPU
  speed: the run tolerates a sandbox core >2× slower than this machine
  before nearing the 60 s limit. (The budget was cut from 6M to 4M
  nodes/cube as a safety margin — on the practice set and on fresh
  random sets the solutions, and therefore the score, are unchanged;
  see RESULTS.md, "Safety tuning".)
- Peak memory is a few tens of MB (typed-array tables + search stacks).

## Local testing

- Official practice set + scorer:
  `MAKEFUN_INPUT_DIR=kit/.../practice/input MAKEFUN_OUTPUT_DIR=<out> node main.ts`,
  then the kit's `program/scorer/score.ts` (see RESULTS.md for numbers).
- Random-set harness (mirrors the kit generator: L ∈ 16..18, no cancelling
  neighbours, par = L − 2; verifies solutions, checks determinism):
  `node test/harness.ts [numSets] [seed] [nodeBudgetPerCube]`
