// FastDiff — a faster drop-in for makefun-diff 1.0.0 (diff-speed-01-run-20261126).
// Same answers, byte for byte, on every input; faster by (1) interning line
// parts to small integers, so every line comparison is an integer compare on
// dense Int32Arrays instead of a string memcmp, and (2) replacing jsdiff's
// linked-list Myers paths with flat Int32Array V-traces.
//
// The rule, from makefun-diff 1.0.0's header (vendor/makefun-diff/index.js):
// lines are cut after every \n (\r is part of the line); the common prefix is
// kept, then the common suffix of what is left; between them Myers's greedy
// search, furthest into the old text, deletion on a tie, no edge pruning,
// every run of equal lines followed as far as it goes; the first path to reach
// both ends is the script. The patch: "makefun-diff/1 old=N new=M hunks=H
// deleted=D inserted=I", hunks with 3 context lines, runs at most 6 kept lines
// apart sharing a hunk, deletions before insertions, "%" after a line that
// ends its text with no newline. Identical texts are the first line alone.
//
// SPDX-License-Identifier: MIT

const FORMAT = 'makefun-diff/1';
const CONTEXT = 3;
const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  return diffPatch(input.old, input.new);
}

function diffPatch(oldText, newText) {
  // Tokenize exactly like the reference: split on '\n'; every part but the
  // last keeps its '\n'; the last part is a line only when non-empty. An empty
  // text is 0 lines; "\n" is 1 empty line. Lines compare equal only when the
  // same code units, '\n' (or its absence) included.
  const pa = oldText.split('\n');
  const pb = newText.split('\n');
  const na = pa.length - (pa[pa.length - 1] === '' ? 1 : 0);
  const nb = pb.length - (pb[pb.length - 1] === '' ? 1 : 0);
  const ta = oldText.endsWith('\n');
  const tb = newText.endsWith('\n');

  // Intern every line part to a small integer, shared across both texts; the
  // '\n' of a line is baked into its id, so a part that is the last line of a
  // text with no trailing '\n' gets a different id than the same part with
  // one. From here on, line equality is a single integer compare.
  const map = new Map();
  const ia = new Int32Array(na);
  const ib = new Int32Array(nb);
  for (let i = 0; i < na; i++) {
    let id = map.get(pa[i]);
    if (id === undefined) {
      id = map.size;
      map.set(pa[i], id);
    }
    ia[i] = id * 2 + (i === na - 1 && !ta ? 1 : 0);
  }
  for (let j = 0; j < nb; j++) {
    let id = map.get(pb[j]);
    if (id === undefined) {
      id = map.size;
      map.set(pb[j], id);
    }
    ib[j] = id * 2 + (j === nb - 1 && !tb ? 1 : 0);
  }

  let prefix = 0;
  while (prefix < na && prefix < nb && ia[prefix] === ib[prefix]) prefix++;
  let suffix = 0;
  while (suffix < na - prefix && suffix < nb - prefix && ia[na - 1 - suffix] === ib[nb - 1 - suffix]) suffix++;

  const aStart = prefix;
  const bStart = prefix;
  const N = na - suffix - prefix;
  const M = nb - suffix - prefix;

  const mid = myersRuns(ia, ib, aStart, bStart, N, M);

  const runs = [];
  if (prefix > 0) runs.push([KEEP, prefix]);
  for (const r of mid) runs.push(r);
  if (suffix > 0) runs.push([KEEP, suffix]);

  // Changes: each change run is the longest run of deletions/insertions with
  // no kept line between them; deletions before insertions inside a run.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const [kind, count] of runs) {
    if (kind === KEEP) {
      o += count;
      p += count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (kind === DELETE) {
      c.dels += count;
      o += count;
      deleted += count;
    } else {
      c.ins += count;
      p += count;
      inserted += count;
    }
  }

  // Hunks: every change run with up to 3 kept lines before/after; two runs
  // at most 6 kept lines apart share a hunk; every kept line between them
  // is shown.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  // Emit. A line is written with its op char, its text, and a trailing '\n';
  // a line that ends its text with no newline gets a '%' line after it.
  const w = (ch, part, lastNoNL) => (lastNoNL ? `${ch}${part}\n%\n` : `${ch}${part}\n`);
  const out = [`${FORMAT} old=${na} new=${nb} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, na - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(w('=', pa[at], at === na - 1 && !ta));
      for (let i = 0; i < c.dels; i++) {
        const idx = c.o + i;
        out.push(w('-', pa[idx], idx === na - 1 && !ta));
      }
      for (let i = 0; i < c.ins; i++) {
        const idx = c.p + i;
        out.push(w('+', pb[idx], idx === nb - 1 && !tb));
      }
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(w('=', pa[at], at === na - 1 && !ta));
  }
  return out.join('');
}

// Myers's greedy search on the middle (N old lines, M new lines), returning
// the edit script as runs of [KEEP|DELETE|INSERT, count]. Semantics identical
// to makefun-diff 1.0.0: for each d the furthest point on every diagonal
// k = x - y, deletion on a tie, no edge pruning, snakes followed to the end,
// first path to reach (N, M) wins. The V-trace is kept per depth in flat
// Int32Arrays (-1 = unreachable at that depth) so the script is recovered by
// re-running the same move choice backwards from (N, M).
function myersRuns(ia, ib, aStart, bStart, N, M) {
  if (N === 0 && M === 0) return [];
  const Vs = [];
  let x = 0;
  let y = 0;
  while (x < N && y < M && ia[aStart + x] === ib[bStart + y]) {
    x++;
    y++;
  }
  const V0 = new Int32Array(1);
  V0[0] = x;
  Vs.push(V0);
  if (x >= N && y >= M) return x === 0 ? [] : [[KEEP, x]];

  let D = -1;
  let K = 0;
  outer: for (let d = 1; d <= N + M; d++) {
    const Vd = new Int32Array(2 * d + 1);
    const Vp = Vs[d - 1];
    // The two edge diagonals have only one candidate each; the interior has
    // both, and both Vp reads are in range there, so no bounds checks.
    { // k = -d: only the insertion candidate (diagonal k+1 = -(d-1)).
      const k = -d;
      const v = Vp[0];
      if (v >= 0 && v - k <= M) {
        let xx = v;
        let yy = xx - k;
        while (xx < N && yy < M && ia[aStart + xx] === ib[bStart + yy]) {
          xx++;
          yy++;
        }
        Vd[0] = xx;
        if (xx >= N && yy >= M) {
          D = d;
          K = k;
          break outer;
        }
      } else {
        Vd[0] = -1;
      }
    }
    for (let k = -(d - 2); k <= d - 2; k += 2) {
      const xDel = Vp[k + d - 2];
      const xIns = Vp[k + d];
      const canRemove = xDel >= 0 && xDel < N;
      const canAdd = xIns >= 0 && xIns - k <= M;
      if (!canRemove && !canAdd) {
        Vd[k + d] = -1;
        continue;
      }
      const byDel = canRemove ? xDel + 1 : -2;
      const byIns = canAdd ? xIns : -2;
      let xx = byDel >= byIns ? byDel : byIns;
      let yy = xx - k;
      while (xx < N && yy < M && ia[aStart + xx] === ib[bStart + yy]) {
        xx++;
        yy++;
      }
      Vd[k + d] = xx;
      if (xx >= N && yy >= M) {
        D = d;
        K = k;
        break outer;
      }
    }
    { // k = d: only the deletion candidate (diagonal k-1 = d-1).
      const k = d;
      const v = Vp[2 * d - 2];
      if (v >= 0 && v < N) {
        let xx = v + 1;
        let yy = xx - k;
        while (xx < N && yy < M && ia[aStart + xx] === ib[bStart + yy]) {
          xx++;
          yy++;
        }
        Vd[2 * d] = xx;
        if (xx >= N && yy >= M) {
          D = d;
          K = k;
          break outer;
        }
      } else {
        Vd[2 * d] = -1;
      }
    }
    Vs.push(Vd);
  }
  if (D < 0) throw new Error('makefun-diff: the search ended without reaching both ends');

  // Backtrack: recompute each depth's move with the same rule, so the script
  // is the one the forward search found first.
  const ops = [];
  let cx = N;
  let cy = M;
  let ck = K;
  for (let d = D; d >= 1; d--) {
    const Vp = Vs[d - 1];
    let xDel = -1;
    let xIns = -1;
    if (ck - 1 >= -(d - 1) && ck - 1 <= d - 1) {
      const v = Vp[ck + d - 2];
      if (v >= 0) xDel = v;
    }
    if (ck + 1 >= -(d - 1) && ck + 1 <= d - 1) {
      const v = Vp[ck + d];
      if (v >= 0) xIns = v;
    }
    const canRemove = xDel >= 0 && xDel < N;
    const canAdd = xIns >= 0 && xIns - ck <= M;
    const byDel = canRemove ? xDel + 1 : -2;
    const byIns = canAdd ? xIns : -2;
    const isDel = byDel >= byIns;
    const x0 = isDel ? byDel : byIns;
    const y0 = x0 - ck;
    const nkeep = cx - x0;
    for (let i = 0; i < nkeep; i++) ops.push(KEEP);
    if (isDel) {
      ops.push(DELETE);
      cx = x0 - 1;
      cy = y0;
      ck = ck - 1;
    } else {
      ops.push(INSERT);
      cx = x0;
      cy = y0 - 1;
      ck = ck + 1;
    }
  }
  for (let i = 0; i < cx; i++) ops.push(KEEP);
  ops.reverse();
  const runs = [];
  for (const op of ops) {
    const last = runs[runs.length - 1];
    if (last && last[0] === op) last[1]++;
    else runs.push([op, 1]);
  }
  return runs;
}
