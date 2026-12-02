# Nonogram solver — make.fun nonogram-solver-01-run-20261202

One program, `main.ts` (Node 22, no dependencies), that answers all 10
puzzles of a set in one run.

## Method

- **Exact line solver (DP):** forward/backward DP over each row/column
  counts the consistent block placements and settles every cell all of them
  agree on. Runs to a fixed point with dirty-line tracking.
- **Probing:** on small/medium puzzles, every unknown cell is tried both
  ways at each search node; a value that contradicts is ruled out, and cells
  both trials agree on are settled.
- **DFS backtracking:** branches on the first unknown cell of the line with
  the fewest unknown cells; filled first, then empty.
- **Budgets in work, not time:** every budget is counted in line solves, so
  two runs write byte-identical outputs (no clock, no randomness). Cheap
  puzzles are solved first from a shared total budget; a puzzle whose budget
  runs out is still answered with its line-solved partial grid (unknowns
  written empty), so every instance stays in format.

## Practice-set result (local grade)

6/10 solved = 600.000 (i001–i006; the four 60–70-side puzzles resist the
exact search — line solving alone settles ~2 of ~4000 cells there, and
probing settles ~1 more). House baseline line-guess 1.0.0 scores 200.000
on the same set.

## Run

```
MAKEFUN_INPUT_DIR=<input> MAKEFUN_OUTPUT_DIR=<output> node main.ts
```
