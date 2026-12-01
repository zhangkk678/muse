// main.ts — entry point for the make.fun "Build the best Rubik's Cube
// solver" bounty (run as `node /bot/main.ts`, Node 22, standard library
// only).  Everything except solveOne() is the I/O adapter; the solver core
// (cubie.ts, tables.ts, search.ts) knows nothing about files.
//
// ==========================================================================
// I/O ADAPTER — the confirmed contract from the official kit
// (kit/rubiks-cube-solver-01-run-20261129-kit: starter/main.ts, RULES.txt,
// program/scorer/score.ts).  To rewire the contract, change only this file:
//
//   Input : env MAKEFUN_INPUT_DIR (default '/input') holds one subdirectory
//           per instance (ids i001..i010, sorted).  Each subdirectory has
//           cube.txt with the instance's 54-char facelet string in
//           Kociemba's order (faces U, R, F, D, L, B); it may end with a
//           newline, so it is trimmed.
//   Output: env MAKEFUN_OUTPUT_DIR (default '/output').  For each instance
//           id, create <OUTPUT>/<id>/ and write solution.txt holding the
//           solution as space-separated move names (face letter, with '
//           for counter-clockwise or 2 for a half turn) followed by a
//           single trailing newline.  At most 1024 bytes (a <= 24-move
//           answer is far below that).
//   Limits: 1 CPU, 512 MB RAM, 60 s wall for the whole set of 10, and the
//           output must be deterministic — the solver therefore spends
//           node budgets, never wall-clock budgets (see search.ts).
// ==========================================================================

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromFacelets, moveName } from './cubie.ts';
import { buildTables } from './tables.ts';
import { Solver } from './search.ts';

// Node budget per cube (see search.ts).  Deterministic by construction:
// the same input always spends the same nodes and writes the same bytes.
// Tuned so a set of 10 finishes far inside the 60 s wall on 1 CPU while
// still hunting well past the first solution (see RESULTS.md).  4M was
// chosen over the original 6M as a safety margin for a possibly slower
// sandbox core: on the practice set it produces byte-identical solutions
// (the last 2M nodes bought nothing there) at ~2/3 of the wall time, so
// the run now tolerates a >2x slower core before nearing the limit.
const NODE_BUDGET_PER_CUBE = 4_000_000;

function solveOne(facelets: string, solver: Solver): string {
  const cube = fromFacelets(facelets);
  if (cube === null) throw new Error('cube.txt names no cube');
  const moves = solver.solve(cube, { nodeBudget: NODE_BUDGET_PER_CUBE });
  return moves.map(moveName).join(' ') + '\n';
}

function main(): void {
  const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  buildTables();
  const solver = new Solver();
  for (const id of readdirSync(inputDir).sort()) {
    const facelets = readFileSync(join(inputDir, id, 'cube.txt'), 'utf8').trim();
    const answer = solveOne(facelets, solver);
    mkdirSync(join(outputDir, id), { recursive: true });
    writeFileSync(join(outputDir, id, 'solution.txt'), answer);
  }
}

main();
