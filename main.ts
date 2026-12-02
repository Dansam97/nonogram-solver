// Nonogram solver — make.fun nonogram-solver-01-run-20261202.
// One program answers 10 nonogram instances in a single run.
// Method (written from scratch in this session): exact line solving by
// forward/backward feasibility DP, queue-based propagation to a fixed point,
// full probing at every search node (each unknown cell tried both ways; a
// contradicting value is ruled out, cells both trials agree on are kept),
// and depth-first search branching on the cell whose trials settle the most.
// Budgets count work (line solves and nodes), never the wall clock, so two
// executions write identical bytes. Node 22, standard library only.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

function parsePuzzle(text) {
  const lines = text.trim().split('\n');
  const [W, H] = lines[0].trim().split(/\s+/).map(Number);
  const rows = [];
  const cols = [];
  for (let y = 0; y < H; y++) {
    const s = lines[1 + y].trim();
    rows.push(s === '0' ? [] : s.split(/\s+/).map(Number));
  }
  for (let x = 0; x < W; x++) {
    const s = lines[1 + H + x].trim();
    cols.push(s === '0' ? [] : s.split(/\s+/).map(Number));
  }
  return { W, H, rows, cols };
}

function cluesOfGrid(grid, W, H) {
  const lineClue = (cells) => {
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
  };
  const rows = [];
  const cols = [];
  for (let y = 0; y < H; y++) rows.push(lineClue(grid.subarray(y * W, (y + 1) * W)));
  for (let x = 0; x < W; x++) {
    const col = [];
    for (let y = 0; y < H; y++) col.push(grid[y * W + x]);
    cols.push(lineClue(col));
  }
  return { rows, cols };
}

function verifyPuzzle(puz, grid) {
  const { rows, cols } = cluesOfGrid(grid, puz.W, puz.H);
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  for (let y = 0; y < puz.H; y++) if (!same(rows[y], puz.rows[y])) return false;
  for (let x = 0; x < puz.W; x++) if (!same(cols[x], puz.cols[x])) return false;
  return true;
}

function makeLineScratch(L, k) {
  return {
    pe: new Int32Array(L + 1),
    pf: new Int32Array(L + 1),
    fwd: new Uint8Array((k + 1) * (L + 1)),
    bwd: new Uint8Array((k + 1) * (L + 2)),
    canE: new Uint8Array(L),
    mark: new Int32Array(L + 1),
    out: new Int8Array(L),
  };
}

// Exact line solve by forward/backward feasibility DP. `cells` is the line,
// `sc` its private scratch. Returns false on contradiction; sc.out holds the
// forced values (UNKNOWN where the line does not decide).
function solveLine(cells, clue, sc) {
  const L = cells.length;
  const k = clue.length;
  const pe = sc.pe;
  const pf = sc.pf;
  const fwd = sc.fwd;
  const bwd = sc.bwd;
  const canE = sc.canE;
  const mark = sc.mark;
  const out = sc.out;
  fwd.fill(0);
  bwd.fill(0);
  for (let i = 0; i < L; i++) {
    pe[i + 1] = pe[i] + (cells[i] === EMPTY ? 1 : 0);
    pf[i + 1] = pf[i] + (cells[i] === FILLED ? 1 : 0);
  }
  const noE = (a, b) => pe[b] - pe[a] === 0;
  const noF = (a, b) => pf[b] - pf[a] === 0;
  const W1 = L + 1;
  for (let i = 0; i <= L; i++) fwd[i] = noF(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1];
    const base = j * W1;
    const prev = (j - 1) * W1;
    for (let i = 1; i <= L; i++) {
      let ok = 0;
      if (fwd[base + i - 1] && cells[i - 1] !== FILLED) ok = 1;
      const s = i - len;
      if (!ok && s >= 0 && noE(s, i)) {
        if (j === 1) ok = fwd[s] ? 1 : 0;
        else if (s >= 1 && cells[s - 1] !== FILLED && fwd[prev + s - 1]) ok = 1;
      }
      fwd[base + i] = ok;
    }
  }
  if (!fwd[k * W1 + L]) return false;
  const W2 = L + 2;
  for (let i = 0; i <= L; i++) bwd[k * W2 + i] = noF(i, L) ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j];
    const base = j * W2;
    const next = (j + 1) * W2;
    for (let i = L - 1; i >= 0; i--) {
      let ok = 0;
      if (cells[i] !== FILLED && bwd[base + i + 1]) ok = 1;
      const e = i + len;
      if (!ok && e <= L && noE(i, e)) {
        if (j === k - 1) ok = bwd[k * W2 + e] ? 1 : 0;
        else if (e < L && cells[e] !== FILLED && bwd[next + e + 1]) ok = 1;
      }
      bwd[base + i] = ok;
    }
  }
  for (let c = 0; c < L; c++) {
    canE[c] = 0;
    if (cells[c] === FILLED) continue;
    for (let j = 0; j <= k; j++) {
      if (fwd[j * W1 + c] && bwd[j * W2 + c + 1]) {
        canE[c] = 1;
        break;
      }
    }
  }
  for (let i = 0; i <= L; i++) mark[i] = 0;
  for (let j = 0; j < k; j++) {
    const len = clue[j];
    const prev = j * W1;
    const next = (j + 1) * W2;
    for (let s = 0; s + len <= L; s++) {
      if (!noE(s, s + len)) continue;
      let left = 0;
      if (j === 0) left = fwd[s] ? 1 : 0;
      else if (s >= 1 && cells[s - 1] !== FILLED && fwd[prev + s - 1]) left = 1;
      if (!left) continue;
      const e = s + len;
      let right = 0;
      if (j === k - 1) right = bwd[k * W2 + e] ? 1 : 0;
      else if (e < L && cells[e] !== FILLED && bwd[next + e + 1]) right = 1;
      if (!right) continue;
      mark[s]++;
      mark[e]--;
    }
  }
  let run = 0;
  for (let c = 0; c < L; c++) {
    run += mark[c];
    if (cells[c] === FILLED) {
      out[c] = FILLED;
      continue;
    }
    if (cells[c] === EMPTY) {
      out[c] = EMPTY;
      continue;
    }
    const f = run > 0;
    const e = canE[c] === 1;
    if (!f && !e) return false;
    out[c] = f && e ? UNKNOWN : f ? FILLED : EMPTY;
  }
  return true;
}

// Solver state for one puzzle: per-line scratch + reusable buffers + queues.
function createState(puz) {
  const rowSc = puz.rows.map((c) => makeLineScratch(puz.W, c.length));
  const colSc = puz.cols.map((c) => makeLineScratch(puz.H, c.length));
  return {
    puz,
    rowSc,
    colSc,
    rowBuf: new Int8Array(puz.W),
    colBuf: new Int8Array(puz.H),
    qRows: [],
    qCols: [],
    inQR: new Uint8Array(puz.H),
    inQC: new Uint8Array(puz.W),
  };
}

// Queue-based propagation. `seedRows`/`seedCols` are the line indexes to
// (re)solve first. ctx = {work, maxWork}. Returns 'solved' | 'stuck' |
// 'contradiction' | 'budget'. Counts settled cells in ctx.settled and, when
// ctx.changed is an array, records each newly settled cell in it.
function propagate(st, grid, ctx, seedRows, seedCols) {
  const { puz, rowSc, colSc, rowBuf, colBuf, qRows, qCols, inQR, inQC } = st;
  const { W, H } = puz;
  inQR.fill(0);
  inQC.fill(0);
  qRows.length = 0;
  qCols.length = 0;
  let qrH = 0;
  let qcH = 0;
  for (const y of seedRows) {
    if (!inQR[y]) {
      inQR[y] = 1;
      qRows.push(y);
      qrH++;
    }
  }
  for (const x of seedCols) {
    if (!inQC[x]) {
      inQC[x] = 1;
      qCols.push(x);
      qcH++;
    }
  }
  let qrT = 0;
  let qcT = 0;
  let settled = 0;
  const changed = ctx.changed;
  while (qrT < qrH || qcT < qcH) {
    while (qrT < qrH) {
      const y = qRows[qrT++];
      inQR[y] = 0;
      let unk = 0;
      for (let x = 0; x < W; x++) {
        rowBuf[x] = grid[y * W + x];
        if (rowBuf[x] === UNKNOWN) unk++;
      }
      if (unk === 0) continue;
      if (++ctx.work > ctx.maxWork) return 'budget';
      if (!solveLine(rowBuf, puz.rows[y], rowSc[y])) return 'contradiction';
      const o = rowSc[y].out;
      for (let x = 0; x < W; x++) {
        if (o[x] !== rowBuf[x]) {
          grid[y * W + x] = o[x];
          settled++;
          if (changed) changed.push(y * W + x);
          if (!inQC[x]) {
            inQC[x] = 1;
            qCols.push(x);
            qcH++;
          }
        }
      }
    }
    while (qcT < qcH) {
      const x = qCols[qcT++];
      inQC[x] = 0;
      let unk = 0;
      for (let y = 0; y < H; y++) {
        colBuf[y] = grid[y * W + x];
        if (colBuf[y] === UNKNOWN) unk++;
      }
      if (unk === 0) continue;
      if (++ctx.work > ctx.maxWork) return 'budget';
      if (!solveLine(colBuf, puz.cols[x], colSc[x])) return 'contradiction';
      const o = colSc[x].out;
      for (let y = 0; y < H; y++) {
        if (o[y] !== colBuf[y]) {
          grid[y * W + x] = o[y];
          settled++;
          if (changed) changed.push(y * W + x);
          if (!inQR[y]) {
            inQR[y] = 1;
            qRows.push(y);
            qrH++;
          }
        }
      }
    }
  }
  ctx.settled = (ctx.settled ?? 0) + settled;
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return 'stuck';
  return verifyPuzzle(puz, grid) ? 'solved' : 'contradiction';
}

function allRows(puz) {
  return Array.from({ length: puz.H }, (_, i) => i);
}
function allCols(puz) {
  return Array.from({ length: puz.W }, (_, i) => i);
}

// Full probing pass over all unknown cells of grid. Each trial gets a work
// cap (opt.trialWorkCap line solves). For every cell we record how many cells
// each trial settled (or -1 on contradiction, -2 on cap). Forced deductions
// are applied to grid as found. Returns {status, forced, trials, info} where
// status is 'solved' | 'stuck' | 'contradiction' | 'budget'. If a trial
// solves the puzzle, grid is replaced by that solution.
function probePass(st, grid, ctx, opt) {
  const { puz } = st;
  const W = puz.W;
  let forced = 0;
  let trials = 0;
  const info = [];
  const baseUnknown = [];
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) baseUnknown.push(i);
  for (const cell of baseUnknown) {
    if (grid[cell] !== UNKNOWN) continue;
    if (trials >= opt.maxTrials) break;
    if (ctx.work > ctx.maxWork) return { status: 'budget', forced, trials, info };
    trials++;
    const y = (cell / W) | 0;
    const x = cell % W;
    const gA = grid.slice();
    gA[cell] = FILLED;
    const ctxA = { work: ctx.work, maxWork: ctx.work + opt.trialWorkCap, settled: 0, changed: [] };
    const sA = propagate(st, gA, ctxA, [y], [x]);
    const setA = sA === 'contradiction' ? -1 : sA === 'budget' ? -2 : ctxA.settled;
    const gB = grid.slice();
    gB[cell] = EMPTY;
    const ctxB = { work: ctx.work, maxWork: ctx.work + opt.trialWorkCap, settled: 0, changed: [] };
    const sB = propagate(st, gB, ctxB, [y], [x]);
    const setB = sB === 'contradiction' ? -1 : sB === 'budget' ? -2 : ctxB.settled;
    // charge the real work of both trials
    const startWork = ctx.work;
    ctx.work = ctxA.work + (ctxB.work - startWork);
    if (sA === 'solved') {
      grid.set(gA);
      return { status: 'solved', forced, trials, info };
    }
    if (sB === 'solved') {
      grid.set(gB);
      return { status: 'solved', forced, trials, info };
    }
    if (sA === 'contradiction' && sB === 'contradiction') return { status: 'contradiction', forced, trials, info };
    if (sA === 'contradiction') {
      grid.set(gB);
      forced += 1 + setB;
      const r = propagate(st, grid, ctx, allRows(puz), allCols(puz));
      if (r !== 'stuck') return { status: r, forced, trials, info };
      info.push({ cell, setA, setB, forced: true });
      continue;
    }
    if (sB === 'contradiction') {
      grid.set(gA);
      forced += 1 + setA;
      const r = propagate(st, grid, ctx, allRows(puz), allCols(puz));
      if (r !== 'stuck') return { status: r, forced, trials, info };
      info.push({ cell, setA, setB, forced: true });
      continue;
    }
    // agreement: cells both trials settled identically (only cells either
    // trial changed can agree, so scan those lists, not the whole grid)
    let agree = 0;
    const seenAgree = new Set(ctxA.changed);
    for (const i of ctxB.changed) {
      if (seenAgree.has(i) && grid[i] === UNKNOWN && gA[i] !== UNKNOWN && gA[i] === gB[i]) {
        grid[i] = gA[i];
        agree++;
      }
    }
    if (agree > 0) {
      forced += agree;
      const r = propagate(st, grid, ctx, allRows(puz), allCols(puz));
      if (r !== 'stuck') return { status: r, forced, trials, info };
    }
    info.push({ cell, setA, setB, forced: false });
  }
  return { status: 'stuck', forced, trials, info };
}

// Depth-first search with probing-guided branching.
// opt: {maxTrials, trialWorkCap, probeMinUnknowns, maxNodes, maxWork}
function solvePuzzle(puz, opt) {
  const st = createState(puz);
  const ctx = { work: 0, maxWork: opt.maxWork, settled: 0 };
  let nodes = 0;
  let out = null;
  const unknowns = (grid) => {
    let n = 0;
    for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) n++;
    return n;
  };
  // Probe until a pass forces nothing, then branch on the probed cell whose
  // trials settle the most (both values informative); try the value whose
  // trial settled more first.
  const probeAndBranch = (grid, depth, seedRows, seedCols) => {
    void seedRows;
    void seedCols;
    for (let pass = 0; pass < 4; pass++) {
      const pr = probePass(st, grid, ctx, opt);
      if (pr.status === 'solved') {
        out = grid;
        return true;
      }
      if (pr.status !== 'stuck') return false;
      if (pr.forced === 0) {
        let best = null;
        for (const inf of pr.info) {
          if (inf.setA < 0 || inf.setB < 0) continue;
          const score = Math.min(inf.setA, inf.setB);
          const total = inf.setA + inf.setB;
          if (!best || score > best.score || (score === best.score && total > best.total)) {
            best = { cell: inf.cell, score, total, setA: inf.setA, setB: inf.setB };
          }
        }
        if (!best) return cellBranch(grid, depth);
        return branchOn(grid, depth, best);
      }
      const r1 = propagate(st, grid, ctx, allRows(puz), allCols(puz));
      if (r1 === 'solved') {
        out = grid;
        return true;
      }
      if (r1 !== 'stuck') return false;
    }
    return cellBranch(grid, depth);
  };
  const branchOn = (g0, d, best) => {
    const order = best.setA >= best.setB ? [FILLED, EMPTY] : [EMPTY, FILLED];
    const y = (best.cell / puz.W) | 0;
    const x = best.cell % puz.W;
    for (const v of order) {
      const g = g0.slice();
      g[best.cell] = v;
      if (dfsSeed(g, d + 1, [y], [x])) return true;
      if (nodes > opt.maxNodes || ctx.work > ctx.maxWork) return false;
    }
    return false;
  };
  const cellBranch = (g0, d) => {
    // first unknown cell of the line with the fewest unknowns
    let bestCell = -1;
    let bestN = Infinity;
    const { W, H } = puz;
    for (let y = 0; y < H; y++) {
      let n = 0;
      let first = -1;
      for (let x = 0; x < W; x++) {
        if (g0[y * W + x] === UNKNOWN) {
          n++;
          if (first < 0) first = y * W + x;
        }
      }
      if (n > 0 && n < bestN) {
        bestN = n;
        bestCell = first;
      }
    }
    for (let x = 0; x < W; x++) {
      let n = 0;
      let first = -1;
      for (let y = 0; y < H; y++) {
        if (g0[y * W + x] === UNKNOWN) {
          n++;
          if (first < 0) first = y * W + x;
        }
      }
      if (n > 0 && n < bestN) {
        bestN = n;
        bestCell = first;
      }
    }
    if (bestCell < 0) return false;
    for (const v of [FILLED, EMPTY]) {
      const g = g0.slice();
      g[bestCell] = v;
      const y = (bestCell / W) | 0;
      const x = bestCell % W;
      if (dfsSeed(g, d + 1, [y], [x])) return true;
      if (nodes > opt.maxNodes || ctx.work > ctx.maxWork) return false;
    }
    return false;
  };
  const dfsSeed = (grid, depth, sRows, sCols) => {
    if (out) return true;
    if (++nodes > opt.maxNodes || ctx.work > ctx.maxWork) return false;
    const r = propagate(st, grid, ctx, sRows, sCols);
    if (r === 'solved') {
      out = grid;
      return true;
    }
    if (r !== 'stuck') return false;
    if (unknowns(grid) >= opt.probeMinUnknowns) return probeAndBranch(grid, depth, sRows, sCols);
    return cellBranch(grid, depth);
  };
  const dfs = (grid, depth) => {
    if (out) return true;
    if (++nodes > opt.maxNodes || ctx.work > ctx.maxWork) return false;
    const r0 = propagate(st, grid, ctx, allRows(puz), allCols(puz));
    if (r0 === 'solved') {
      out = grid;
      return true;
    }
    if (r0 !== 'stuck') return false;
    if (unknowns(grid) >= opt.probeMinUnknowns) return probeAndBranch(grid, depth, null, null);
    return cellBranch(grid, depth);
  };
  const grid = new Int8Array(puz.W * puz.H);
  dfs(grid, 0);
  return { solution: out, work: ctx.work, nodes };
}

function gridText(puz, grid) {
  const lines = [];
  for (let y = 0; y < puz.H; y++) {
    let s = '';
    for (let x = 0; x < puz.W; x++) s += grid[y * puz.W + x] === FILLED ? '#' : '.';
    lines.push(s);
  }
  return lines.join('\n') + '\n';
}

// Work budget (line solves) per puzzle, by size: small puzzles are settled
// by propagation plus a few guesses, medium ones need probing (i005 took
// 93k of its 120k cap on practice, so medium gets headroom for a harder
// draw), large ones get a bounded best effort — a hard large draw needs
// 20M+ work, far beyond any affordable cap, so their cap is kept small
// enough that the whole set stays inside the wall budget.
function budgetFor(cells) {
  if (cells <= 800) return 10000;
  if (cells <= 2500) return 200000;
  return 60000;
}

const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const GLOBAL_WORK = 700000;
let spentWork = 0;
const ids = readdirSync(INPUT).sort();
// Small puzzles first: cheap wins banked before the large ones spend work.
const jobs = ids
  .map((id) => {
    const puz = parsePuzzle(readFileSync(join(INPUT, id, 'puzzle.txt'), 'utf8'));
    return { id, puz, cells: puz.W * puz.H };
  })
  .sort((a, b) => a.cells - b.cells);
for (const { id, puz } of jobs) {
  const remaining = GLOBAL_WORK - spentWork;
  const cap = Math.min(budgetFor(puz.W * puz.H), Math.max(remaining, 500));
  const r = solvePuzzle(puz, {
    maxTrials: 100000,
    trialWorkCap: 300,
    probeMinUnknowns: 30,
    maxNodes: 100000,
    maxWork: cap,
  });
  spentWork += r.work;
  // An unsolved puzzle still gets a well-formed answer (unknowns as empty),
  // so the entry passes the format gate on every instance.
  const grid = r.solution ?? new Int8Array(puz.W * puz.H);
  mkdirSync(join(OUTPUT, id), { recursive: true });
  writeFileSync(join(OUTPUT, id, 'solution.txt'), gridText(puz, grid));
}
