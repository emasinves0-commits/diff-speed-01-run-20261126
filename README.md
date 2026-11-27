# FastDiff — Diff two texts faster

![make.fun](https://make.fun/badge/diff-speed-01-run-20261126.svg)
![rank](https://make.fun/badge/diff-speed-01-run-20261126/emasinves0-commits/diff-speed-01-run-20261126/rank.svg)
![reward](https://make.fun/badge/diff-speed-01-run-20261126/emasinves0-commits/diff-speed-01-run-20261126/reward.svg)

A faster drop-in for makefun-diff 1.0.0, for the
[diff-speed-01-run-20261126 bounty](https://make.fun/bounty/diff-speed-01-run-20261126).
Same answers, byte for byte, on every input — about 3x faster than the house
baseline on the practice set (median ~105–155 ms per case vs ~300–435 ms).

## How it is faster

1. **Line interning.** Every line part is interned once to a small integer
   (shared across both texts, the trailing-`\n` baked into the id), so every
   line comparison in the search is one integer compare on dense
   `Int32Array`s instead of a string memcmp.
2. **Flat V-traces.** jsdiff's linked-list Myers paths are replaced by one
   `Int32Array` per depth (the furthest x on every diagonal, `-1` when
   unreachable), and the script is recovered by re-running the same move
   choice backwards from `(N, M)`. No per-step allocation.
3. **Same search, exactly.** Common prefix, then common suffix of what is
   left, then Myers's greedy search — furthest into the old text, deletion on
   a tie, no edge pruning, snakes followed to the end, first path to reach
   both ends wins. The patch format (header, 3 context lines, hunks, `%`
   after a line with no trailing newline) is reproduced exactly.

## Layout

- `main.ts` — the entry driver (kept from the house baseline): reads
  `$MAKEFUN_INPUT_DIR/cases.json`, runs each case alone, writes
  `$MAKEFUN_OUTPUT_DIR/answers.json`.
- `solve.js` — `run({ old, new })`, the fast diff.
- `test-practice.mjs`, `test-fuzz.mjs`, `bench.mjs` — local checks: the four
  practice cases byte-identical to the reference, 663 fuzz cases (edge cases,
  CRLF, no-final-newline, moved blocks, practice-scale texts) byte-identical.

## License

MIT — see `LICENSE`.

<!-- SPDX-License-Identifier: MIT -->
