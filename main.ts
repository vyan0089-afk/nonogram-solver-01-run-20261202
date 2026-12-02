// Nonogram solver for make.fun nonogram-solver-01-run-20261202.
// One program, one run, ten puzzles, one wall budget. Exact line solving (DP)
// to a fixed point, probing, and depth-first search with cell branching.
// Budgets are counted in line solves, never in wall time, so two runs write
// byte-identical outputs. No clock, no randomness, no environment variation.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

// A puzzle: {width, height, rows, cols} — rows/cols are arrays of block lengths.
function readPuzzle(text) {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0].split(' ').map(Number);
  const clue = (l) => (l.trim() === '0' ? [] : l.trim().split(' ').map(Number));
  const rows = lines.slice(1, 1 + height).map(clue);
  const cols = lines.slice(1 + height, 1 + height + width).map(clue);
  return { width, height, rows, cols };
}

// Scratch buffers reused by every line solve (sequential use only).
function makeScratch(maxL, maxK) {
  const W = maxL + 1;
  return {
    W,
    preE: new Int32Array(maxL + 1),
    preF: new Int32Array(maxL + 1),
    fwd: new Uint8Array((maxK + 1) * W),
    cnt: new Int32Array((maxK + 1) * W),
    bwd: new Uint8Array((maxK + 1) * W),
    fillMark: new Int32Array(maxL + 1),
    rowBuf: new Int8Array(maxL),
    colBuf: new Int8Array(maxL),
    rowOut: new Int8Array(maxL),
    colOut: new Int8Array(maxL),
  };
}

const CAP = 1000000000;

// Forward DP over one line: fwd[j][i] says the first j blocks fit in [0, i);
// cnt[j][i] counts those fits, capped at CAP. Returns the placement count.
function forwardDP(line, clue, S) {
  const L = line.length;
  const k = clue.length;
  const W = S.W;
  const { preE, preF, fwd, cnt } = S;
  preE[0] = 0;
  preF[0] = 0;
  for (let i = 0; i < L; i++) {
    preE[i + 1] = preE[i] + (line[i] === EMPTY ? 1 : 0);
    preF[i + 1] = preF[i] + (line[i] === FILLED ? 1 : 0);
  }
  for (let i = 0; i <= L; i++) {
    const v = preF[i] === 0 ? 1 : 0;
    fwd[i] = v;
    cnt[i] = v;
  }
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1];
    const base = j * W;
    const prev = (j - 1) * W;
    for (let i = 1; i <= L; i++) {
      let ok = 0;
      let c = 0;
      if (line[i - 1] !== FILLED && fwd[base + i - 1]) {
        ok = 1;
        c = cnt[base + i - 1];
      }
      const s = i - len;
      if (s >= 0 && preE[i] - preE[s] === 0) {
        let left = 0;
        let lc = 0;
        if (j === 1) {
          left = fwd[s];
          lc = cnt[s];
        } else if (s >= 1 && line[s - 1] !== FILLED && fwd[prev + s - 1]) {
          left = 1;
          lc = cnt[prev + s - 1];
        }
        if (left) {
          ok = 1;
          c += lc;
          if (c > CAP) c = CAP;
        }
      }
      fwd[base + i] = ok;
      cnt[base + i] = c;
    }
  }
  return cnt[k * W + L];
}

// Backward DP: bwd[j][i] says blocks j..k-1 fit in [i, L).
function backwardDP(line, clue, S) {
  const L = line.length;
  const k = clue.length;
  const W = S.W;
  const { preF, preE, bwd } = S;
  // bwd[j][L] (j<k) is never written by the loop below, so reset it: a stale
  // 1 from an earlier call (different k) would propagate leftwards.
  for (let j = 0; j < k; j++) bwd[j * W + L] = 0;
  for (let i = 0; i <= L; i++) bwd[k * W + i] = preF[L] - preF[i] === 0 ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j];
    const base = j * W;
    const next = (j + 1) * W;
    for (let i = L - 1; i >= 0; i--) {
      let ok = 0;
      if (line[i] !== FILLED && bwd[base + i + 1]) ok = 1;
      const e = i + len;
      if (e <= L && preE[e] - preE[i] === 0) {
        if (j === k - 1) {
          if (bwd[k * W + e]) ok = 1;
        } else if (e < L && line[e] !== FILLED && bwd[next + e + 1]) ok = 1;
      }
      bwd[base + i] = ok;
    }
  }
}

// One line solved exactly: writes the cells every consistent placement agrees
// on into `out` (UNKNOWN when not agreed). Returns {ok, count}.
function solveLine(line, clue, out, S) {
  const L = line.length;
  const k = clue.length;
  const W = S.W;
  const count = forwardDP(line, clue, S);
  if (count === 0) return { ok: false, count: 0 };
  backwardDP(line, clue, S);
  const { preE, fwd, bwd, fillMark } = S;
  fillMark.fill(0, 0, L + 1);
  for (let j = 0; j < k; j++) {
    const len = clue[j];
    for (let s = 0; s + len <= L; s++) {
      if (preE[s + len] - preE[s] !== 0) continue;
      let left;
      if (j === 0) left = fwd[s];
      else left = s >= 1 && line[s - 1] !== FILLED && fwd[j * W + s - 1];
      if (!left) continue;
      const e = s + len;
      let right;
      if (j === k - 1) right = bwd[k * W + e];
      else right = e < L && line[e] !== FILLED && bwd[(j + 1) * W + e + 1];
      if (!right) continue;
      fillMark[s]++;
      fillMark[e]--;
    }
  }
  let run = 0;
  for (let c = 0; c < L; c++) {
    run += fillMark[c];
    const canF = run > 0;
    if (line[c] === FILLED) {
      out[c] = FILLED;
      continue;
    }
    let canE = false;
    for (let j = 0; j <= k; j++) {
      if (fwd[j * W + c] && bwd[j * W + c + 1]) {
        canE = true;
        break;
      }
    }
    if (!canF && !canE) return { ok: false, count };
    out[c] = canF ? (canE ? UNKNOWN : FILLED) : EMPTY;
  }
  return { ok: true, count };
}

// Line solving to a fixed point on `grid` (in place). `work` counts line
// solves against `budget`. Dirty rows/cols may be given to start from a
// partial state (trials); otherwise every line starts dirty.
function lineSolve(puzzle, grid, budget, S, work, dirtyRows = null, dirtyCols = null) {
  const { width: W, height: H, rows, cols } = puzzle;
  const rowDirty = dirtyRows ?? new Uint8Array(H).fill(1);
  const colDirty = dirtyCols ?? new Uint8Array(W).fill(1);
  const { rowBuf, rowOut, colBuf, colOut } = S;
  for (let more = true; more; ) {
    more = false;
    for (let y = 0; y < H; y++) {
      if (!rowDirty[y]) continue;
      rowDirty[y] = 0;
      let unknown = 0;
      for (let x = 0; x < W; x++) {
        rowBuf[x] = grid[y * W + x];
        if (rowBuf[x] === UNKNOWN) unknown++;
      }
      if (unknown === 0) continue;
      if (++work.n > budget) return { status: 'stuck', work: work.n };
      // The scratch buffers are sized maxL; pass views of the true length,
      // because line.length drives the DP and stale trailing cells would
      // otherwise be solved as part of the line.
      const r = solveLine(rowBuf.subarray(0, W), rows[y], rowOut.subarray(0, W), S);
      if (!r.ok) return { status: 'contradiction', work: work.n };
      for (let x = 0; x < W; x++) {
        if (rowOut[x] !== rowBuf[x]) {
          grid[y * W + x] = rowOut[x];
          colDirty[x] = 1;
          more = true;
        }
      }
    }
    for (let x = 0; x < W; x++) {
      if (!colDirty[x]) continue;
      colDirty[x] = 0;
      let unknown = 0;
      for (let y = 0; y < H; y++) {
        colBuf[y] = grid[y * W + x];
        if (colBuf[y] === UNKNOWN) unknown++;
      }
      if (unknown === 0) continue;
      if (++work.n > budget) return { status: 'stuck', work: work.n };
      const r = solveLine(colBuf.subarray(0, H), cols[x], colOut.subarray(0, H), S);
      if (!r.ok) return { status: 'contradiction', work: work.n };
      for (let y = 0; y < H; y++) {
        if (colOut[y] !== colBuf[y]) {
          grid[y * W + x] = colOut[y];
          rowDirty[y] = 1;
          more = true;
        }
      }
    }
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return { status: 'stuck', work: work.n };
  return { status: verify(puzzle, grid) ? 'solved' : 'contradiction', work: work.n };
}

// Whether a grid with no unknown cell satisfies every clue.
function lineClue(cells) {
  const out = [];
  let run = 0;
  for (const c of cells) {
    if (c === FILLED) run++;
    else if (run > 0) {
      out.push(run);
      run = 0;
    }
  }
  if (run > 0) out.push(run);
  return out;
}

function verify(puzzle, grid) {
  const { width: W, height: H, rows, cols } = puzzle;
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  for (let y = 0; y < H; y++) if (!same(lineClue(grid.subarray(y * W, (y + 1) * W)), rows[y])) return false;
  for (let x = 0; x < W; x++) {
    const col = new Int8Array(H);
    for (let y = 0; y < H; y++) col[y] = grid[y * W + x];
    if (!same(lineClue(col), cols[x])) return false;
  }
  return true;
}

// Line solving with one cell set, on a copy: the copy and its status.
function trial(puzzle, grid, cell, value, budget, S, work) {
  const g = grid.slice();
  g[cell] = value;
  const { width: W, height: H } = puzzle;
  const dr = new Uint8Array(H);
  const dc = new Uint8Array(W);
  dr[(cell / W) | 0] = 1;
  dc[cell % W] = 1;
  const r = lineSolve(puzzle, g, budget, S, work, dr, dc);
  return { grid: g, status: r.status };
}

// Probing on `grid` (in place): line solving, then each unknown cell tried
// filled and empty; a value that contradicts is ruled out (the other set),
// the cells both trials agree on are set, until a full pass moves nothing.
function probe(puzzle, grid, budget, S, work) {
  let r = lineSolve(puzzle, grid, budget, S, work);
  if (r.status !== 'stuck' || work.n > budget) return { status: r.status };
  for (let moved = true; moved; ) {
    moved = false;
    for (let cell = 0; cell < grid.length; cell++) {
      if (grid[cell] !== UNKNOWN) continue;
      const a = trial(puzzle, grid, cell, FILLED, budget, S, work);
      if (a.status === 'solved') {
        grid.set(a.grid);
        return { status: 'solved' };
      }
      const b = trial(puzzle, grid, cell, EMPTY, budget, S, work);
      if (work.n > budget) return { status: 'stuck' };
      if (b.status === 'solved' && a.status === 'contradiction') {
        grid.set(b.grid);
        return { status: 'solved' };
      }
      if (a.status === 'contradiction' && b.status === 'contradiction') return { status: 'contradiction' };
      let changed = false;
      if (a.status === 'contradiction') {
        grid.set(b.grid);
        changed = true;
      } else if (b.status === 'contradiction') {
        grid.set(a.grid);
        changed = true;
      } else {
        for (let i = 0; i < grid.length; i++) {
          if (grid[i] === UNKNOWN && a.grid[i] !== UNKNOWN && a.grid[i] === b.grid[i]) {
            grid[i] = a.grid[i];
            changed = true;
          }
        }
        if (changed) {
          r = lineSolve(puzzle, grid, budget, S, work);
          if (r.status !== 'stuck') return { status: r.status };
        }
      }
      if (changed) moved = true;
    }
  }
  return { status: 'stuck' };
}

// The unknown cell to branch on: the first unknown cell of the line with the
// fewest unknown cells.
function branchCell(puzzle, grid) {
  const { width: W, height: H } = puzzle;
  let best = -1;
  let bestCount = Infinity;
  for (let y = 0; y < H; y++) {
    let n = 0;
    let first = -1;
    for (let x = 0; x < W; x++) if (grid[y * W + x] === UNKNOWN) {
      n++;
      if (first < 0) first = y * W + x;
    }
    if (n > 0 && n < bestCount) {
      bestCount = n;
      best = first;
    }
  }
  for (let x = 0; x < W; x++) {
    let n = 0;
    let first = -1;
    for (let y = 0; y < H; y++) if (grid[y * W + x] === UNKNOWN) {
      n++;
      if (first < 0) first = y * W + x;
    }
    if (n > 0 && n < bestCount) {
      bestCount = n;
      best = first;
    }
  }
  return best;
}

// Depth-first search for one solution, within `budget` line solves. Probing
// runs at every node on small puzzles (it cracks them); on large puzzles it
// is skipped — there it sets almost nothing and costs the whole budget.
// Returns the solved grid, or null when the budget ran out.
function search(puzzle, budget, S, useProbe, work) {
  let out = false;
  const settle = (grid) => {
    const status = useProbe
      ? probe(puzzle, grid, budget, S, work).status
      : lineSolve(puzzle, grid, budget, S, work).status;
    if (work.n > budget) out = true;
    return status;
  };
  const visit = (grid) => {
    if (out) return null;
    const status = settle(grid);
    if (out || status === 'contradiction') return null;
    if (status === 'solved') return grid;
    const cell = branchCell(puzzle, grid);
    if (cell < 0) return null;
    for (const v of [FILLED, EMPTY]) {
      const g = grid.slice();
      g[cell] = v;
      const sol = visit(g);
      if (sol) return sol;
      if (out) return null;
    }
    return null;
  };
  const sol = visit(new Int8Array(puzzle.width * puzzle.height));
  return { solution: sol, work: work.n };
}

// Solve one puzzle; on failure return the line-solved partial grid so the
// answer is always in format (unknown cells written empty).
function solvePuzzle(puzzle, budget, S) {
  const cells = puzzle.width * puzzle.height;
  const useProbe = cells <= 2500;
  const work = { n: 0 };
  const partial = new Int8Array(cells);
  const ls = lineSolve(puzzle, partial, budget, S, work);
  if (ls.status === 'solved') return { grid: partial, solved: true, work: work.n };
  const { solution } = search(puzzle, budget, S, useProbe, work);
  if (solution) return { grid: solution, solved: true, work: work.n };
  return { grid: partial, solved: false, work: work.n };
}

function gridText(puzzle, grid) {
  const { width: W, height: H } = puzzle;
  const rows = [];
  for (let y = 0; y < H; y++) {
    let s = '';
    for (let x = 0; x < W; x++) s += grid[y * W + x] === FILLED ? '#' : '.';
    rows.push(s);
  }
  return rows.join('\n') + '\n';
}

// --- main ---
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Total work budget for the whole set (line solves), plus a per-puzzle cap:
// small/medium puzzles get a generous cap; large ones get 80k each —
// practice big puzzles do not crack at 30k or at 500k (exact search and
// probing set ~0 cells on random density-0.5 grids), but a final-set big
// puzzle that happens to be easier gets a real chance, and the wall stays
// ~13s in practice (limit 60s). A large puzzle must not eat the wall.
const TOTAL_BUDGET = 500000;
const SMALL_CAP = 300000;
const LARGE_CAP = 80000;

const ids = readdirSync(I).sort();
const puzzles = ids.map((id) => ({
  id,
  puzzle: readPuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8')),
}));
// Cheapest puzzles first, so the certain points are banked before the hard
// ones draw from the shared budget. Ties break by id (deterministic).
puzzles.sort((a, b) =>
  a.puzzle.width * a.puzzle.height - b.puzzle.width * b.puzzle.height ||
  (a.id < b.id ? -1 : 1));

const maxSide = Math.max(...puzzles.map((p) => Math.max(p.puzzle.width, p.puzzle.height)));
const maxBlocks = Math.max(
  ...puzzles.flatMap((p) => [...p.puzzle.rows, ...p.puzzle.cols].map((c) => c.length)),
);
const S = makeScratch(maxSide, maxBlocks);

let remaining = TOTAL_BUDGET;
for (const { id, puzzle } of puzzles) {
  const cells = puzzle.width * puzzle.height;
  const cap = cells <= 2500 ? SMALL_CAP : LARGE_CAP;
  const budget = Math.min(cap, remaining);
  const { grid, work } = solvePuzzle(puzzle, budget, S);
  remaining -= work;
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), gridText(puzzle, grid));
}
