# Nonogram Solver — make.fun

[![make.fun](https://make.fun/badge.svg)](https://make.fun/c/nonogram-solver-01-run-20261202)

A nonogram solver built for the [make.fun bounty **"Build the best nonogram
solver, 2 December 2026"**](https://make.fun/c/nonogram-solver-01-run-20261202)
(pool $150, free entry). One program answers 10 nonogram instances in a
single run, inside a 60-second wall budget, deterministically.

## How it works

- **Exact line solving** — each row and column is solved exactly by a
  forward/backward feasibility DP over its clue blocks, writing every cell
  all placements agree on.
- **Propagation** — line solving runs to a fixed point over a dirty-line
  queue, so a settled cell immediately re-solves its row and column.
- **Probing** — at every search node, each unknown cell is tried both ways;
  a value that contradicts is ruled out, and cells both trials agree on are
  kept.
- **Guided backtracking** — the search branches on the probed cell whose
  trials settle the most, trying the more informative value first.
- **Work budgets, not the clock** — every puzzle gets a work budget (line
  solves) scaled to its size, under one global budget, so two executions
  write byte-identical answers.

## Practice-set result

| instance | size | solved |
|----------|------|--------|
| i001–i004 | 22×17 – 30×24 | ✅ |
| i005 | 44×43 | ✅ |
| i006 | 49×40 | ✅ |
| i007–i010 | 60×67 – 65×69 | best effort (budget-capped) |

Practice score **600,000 / 1,000,000** (6 of 10), against the house baseline
line-guess 1.0.0 at 200,000 (2 of 10). Two runs over the practice set are
byte-identical; total runtime ≈ 10 s of the 60 s budget.

## Run it

```sh
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Node 22, standard library only — no dependencies, no network.

## License

MIT — see [LICENSE](LICENSE).
