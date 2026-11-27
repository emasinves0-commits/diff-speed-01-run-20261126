// FastDiff — the entry driver for diff-speed-01-run-20261126.
// Kept from the house baseline: read /input/cases.json (or $MAKEFUN_INPUT_DIR),
// run each case alone through solve.js, write the answers to
// $MAKEFUN_OUTPUT_DIR/answers.json (falling back to /output). The speed is in
// solve.js: interned lines + flat Int32Array Myers traces, same answers as
// makefun-diff 1.0.0 byte for byte.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { setFlagsFromString } from 'node:v8';
import { run } from './solve.js';

setFlagsFromString('--no-incremental-marking');

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const cases = JSON.parse(readFileSync(`${INPUT_DIR}/cases.json`, 'utf8'));
const answers = [];
for (const c of cases) {
  answers.push(run(c.input));
}
mkdirSync(OUTPUT_DIR, { recursive: true });
writeFileSync(`${OUTPUT_DIR}/answers.json`, JSON.stringify(answers));
