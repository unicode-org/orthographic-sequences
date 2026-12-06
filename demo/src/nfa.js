/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * nfa.js: Thompson NFA compiler, bidirectional anchors, and match/search helpers.
 */

import {isScalar, setHas} from './core.js';

/**
 * Builds an epsilon-free-ready Thompson NFA from an inlined sequence AST.
 * Transitions on state `s`:
 *   - `eps`: number[] (unconditional epsilon transitions)
 *   - `anchor`: null | {kind: 'START' | 'END', to: number}
 *   - `match`: null | {set: Array<[number, number]>, to: number}
 * @param {*} ast
 * @param {*} reverse
 * @return {*}
 */
function buildNfa(ast, reverse) {
  const states = [];
  const newState = () => {
    const id = states.length;
    states.push({eps: [], anchor: null, match: null});
    return id;
  };

  function build(node) {
    switch (node.k) {
      case 'lit': {
        const s = newState();
        const e = newState();
        states[s].match = {set: [[node.cp, node.cp]], to: e};
        return [s, e];
      }
      case 'set': {
        const s = newState();
        const e = newState();
        states[s].match = {set: node.set, to: e};
        return [s, e];
      }
      case 'START':
      case 'END': {
        const s = newState();
        const e = newState();
        states[s].anchor = {kind: node.k, to: e};
        return [s, e];
      }
      case 'cat': {
        const seq = reverse ? node.items.slice().reverse() : node.items;
        const [s0, e0] = build(seq[0]);
        let prevEnd = e0;
        for (let i = 1; i < seq.length; i++) {
          const [si, ei] = build(seq[i]);
          states[prevEnd].eps.push(si);
          prevEnd = ei;
        }
        return [s0, prevEnd];
      }
      case 'alt': {
        const s = newState();
        const e = newState();
        for (const p of node.parts) {
          const [ps, pe] = build(p);
          states[s].eps.push(ps);
          states[pe].eps.push(e);
        }
        return [s, e];
      }
      case 'q': {
        const s = newState();
        const e = newState();
        const [is, ie] = build(node.inner);
        states[s].eps.push(is);
        states[ie].eps.push(e);
        if (node.op === '?' || node.op === '*') states[s].eps.push(e);
        if (node.op === '*' || node.op === '+') states[ie].eps.push(is);
        return [s, e];
      }
      default:
        throw new Error('Unexpected AST node: ' + node.k);
    }
  }

  const [start, accept] = build(ast);
  return {
    states,
    start,
    accept,
    n: states.length,
    stamp: new Int32Array(states.length),
    clock: 1
  };
}

/**
 * Computes epsilon and anchor-transition closure of `seeds` at boundary flags
 * `(atStart, atEnd)`.
 * @param {*} nfa
 * @param {!Array<number>} seeds
 * @param {boolean} atStart
 * @param {boolean} atEnd
 * @return {!Array<number>}
 */
function epsClosure(nfa, seeds, atStart, atEnd) {
  let c = nfa.clock + 1;
  if (c >= 0x7FFFFFF0) {
    nfa.stamp.fill(0);
    c = 1;
  }
  nfa.clock = c;
  const stamp = nfa.stamp;
  const out = [];
  const stack = [];
  for (let i = 0; i < seeds.length; i++) {
    const s = seeds[i];
    if (stamp[s] !== c) {
      stamp[s] = c;
      out.push(s);
      stack.push(s);
    }
  }
  while (stack.length > 0) {
    const u = stack.pop();
    const st = nfa.states[u];
    for (let i = 0; i < st.eps.length; i++) {
      const v = st.eps[i];
      if (stamp[v] !== c) {
        stamp[v] = c;
        out.push(v);
        stack.push(v);
      }
    }
    if (st.anchor) {
      const ok = (st.anchor.kind === 'START' && atStart) ||
          (st.anchor.kind === 'END' && atEnd);
      if (ok && stamp[st.anchor.to] !== c) {
        stamp[st.anchor.to] = c;
        out.push(st.anchor.to);
        stack.push(st.anchor.to);
      }
    }
  }
  return out;
}

/**
 * Returns whether `active` states reach `nfa.accept`, closing over end anchors
 * when `atEnd` holds.
 * @param {*} nfa
 * @param {!Array<number>} active
 * @param {boolean} atEnd
 * @return {boolean}
 */
function hasAcceptWithEnd(nfa, active, atEnd) {
  if (!active.length) return false;
  if (!atEnd) {
    for (let i = 0; i < active.length; i++)
      if (active[i] === nfa.accept) return true;
    return false;
  }
  const closed = epsClosure(nfa, active, false, true);
  for (let i = 0; i < closed.length; i++)
    if (closed[i] === nfa.accept) return true;
  return false;
}

/**
 * Advances `active` NFA states across scalar `cp` (plus optional `extraSeed`)
 * and closes over epsilon transitions at `(nextAtStart, nextAtEnd)`.
 * @param {*} nfa
 * @param {!Array<number>} active
 * @param {number} cp
 * @param {boolean} nextAtStart
 * @param {boolean} nextAtEnd
 * @param {number=} extraSeed
 * @return {!Array<number>}
 */
function stepNfa(nfa, active, cp, nextAtStart, nextAtEnd, extraSeed) {
  const nextSeeds = [];
  for (let i = 0; i < active.length; i++) {
    const m = nfa.states[active[i]].match;
    if (m && setHas(m.set, cp)) nextSeeds.push(m.to);
  }
  if (extraSeed !== undefined) nextSeeds.push(extraSeed);
  if (!nextSeeds.length) return [];
  return epsClosure(nfa, nextSeeds, nextAtStart, nextAtEnd);
}

/**
 * Full-string match `[0, cps.length)` in O(|NFA| * n) time.
 * @param {*} nfa
 * @param {*} cps
 * @return {*}
 */
function nfaFullMatch(nfa, cps) {
  const n = cps.length;
  let active = epsClosure(nfa, [nfa.start], true, n === 0);
  for (let i = 0; i < n && active.length > 0; i++) {
    active = stepNfa(nfa, active, cps[i], false, i + 1 === n);
  }
  for (let i = 0; i < active.length; i++)
    if (active[i] === nfa.accept) return true;
  return false;
}

/**
 * Substring search anywhere in `cps` in O(|NFA| * n) time.
 * @param {*} nfa
 * @param {*} cps
 * @return {*}
 */
function nfaSearch(nfa, cps) {
  const n = cps.length;
  let active = epsClosure(nfa, [nfa.start], true, n === 0);
  for (let k = 0; k < active.length; k++)
    if (active[k] === nfa.accept) return true;
  for (let i = 0; i < n; i++) {
    active = stepNfa(nfa, active, cps[i], false, i + 1 === n, nfa.start);
    for (let k = 0; k < active.length; k++)
      if (active[k] === nfa.accept) return true;
  }
  return false;
}

/**
 * Computes `leftOk[i]` for all `0 <= i <= cps.length`: true iff some suffix
 * `cps[s..i)` matches `lNfa` (with `START` satisfied at `s === 0`, and `END` at
 * `i === cps.length`).
 * @param {*} lNfa
 * @param {*} cps
 * @return {*}
 */
function computeLeftOk(lNfa, cps) {
  const n = cps.length;
  const ok = new Uint8Array(n + 1);
  let active = epsClosure(lNfa, [lNfa.start], true, n === 0);
  if (hasAcceptWithEnd(lNfa, active, n === 0)) ok[0] = 1;
  for (let i = 0; i < n; i++) {
    active = stepNfa(lNfa, active, cps[i], false, false, lNfa.start);
    if (hasAcceptWithEnd(lNfa, active, i + 1 === n)) ok[i + 1] = 1;
  }
  return ok;
}

/**
 * Computes `rightOk[e]` for all `0 <= e <= cps.length`: true iff some prefix
 * `cps[e..end)` matches `lookahead` (via reversed NFA `rRevNfa` run from `n`
 * down to `0`).
 * @param {*} rRevNfa
 * @param {*} cps
 * @return {*}
 */
function computeRightOk(rRevNfa, cps) {
  const n = cps.length;
  const ok = new Uint8Array(n + 1);
  let active = epsClosure(rRevNfa, [rRevNfa.start], false, true);
  for (let k = 0; k < active.length; k++)
    if (active[k] === rRevNfa.accept) ok[n] = 1;
  for (let i = n - 1; i >= 0; i--) {
    active = stepNfa(rRevNfa, active, cps[i], i === 0, false, rRevNfa.start);
    for (let k = 0; k < active.length; k++)
      if (active[k] === rRevNfa.accept) ok[i] = 1;
  }
  return ok;
}

// ===========================================================================
// 8. Compilation (`compile`), runtime evaluation (`checkWellFormed`,
// `normalize`).

/**
 * Partitions scalar code points by all character-class intervals in `nfas`
 * (plus `extraCps`) and returns one representative scalar per equivalence class.
 * @param {!Array<*>} nfas
 * @param {!Iterable<number>=} extraCps
 * @return {!Array<number>}
 */
function partitionRepresentativeCps(nfas, extraCps) {
  const bounds = new Set([0, 0x110000]);
  for (const nfa of nfas) {
    if (!nfa) continue;
    for (const st of nfa.states) {
      if (!st.match) continue;
      for (const [lo, hi] of st.match.set) {
        bounds.add(lo);
        bounds.add(hi + 1);
      }
    }
  }
  if (extraCps) {
    for (const cp of extraCps) {
      if (isScalar(cp)) {
        bounds.add(cp);
        bounds.add(cp + 1);
      }
    }
  }
  const pts = Array.from(bounds).sort((a, b) => a - b);
  const reps = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    let cp = pts[i];
    if (cp >= 0xD800 && cp <= 0xDFFF) cp = 0xE000;
    if (cp < pts[i + 1] && cp <= 0x10FFFF) reps.push(cp);
  }
  return reps;
}

/**
 * epsClosure() for threads that remember where they started: seeds[k] started
 * at starts[k] (ascending), and from[s] receives the leftmost start reaching s.
 * @param {*} nfa
 * @param {*} seeds
 * @param {*} starts
 * @param {*} atStart
 * @param {*} atEnd
 * @param {*} from
 * @return {!Array<number>}
 */
function epsClosureFrom(nfa, seeds, starts, atStart, atEnd, from) {
  let c = nfa.clock + 1;
  if (c >= 0x7FFFFFF0) {
    nfa.stamp.fill(0);
    c = 1;
  }
  nfa.clock = c;
  const stamp = nfa.stamp;
  const out = [];
  const stack = [];
  const visit = (s, start) => {
    if (stamp[s] === c) return;  // already reached from an earlier start
    stamp[s] = c;
    from[s] = start;
    out.push(s);
    stack.push(s);
  };
  for (let k = 0; k < seeds.length; k++) {
    visit(seeds[k], starts[k]);
    while (stack.length > 0) {
      const st = nfa.states[stack.pop()];
      for (let i = 0; i < st.eps.length; i++) visit(st.eps[i], starts[k]);
      if (st.anchor &&
          ((st.anchor.kind === 'START' && atStart) ||
           (st.anchor.kind === 'END' && atEnd))) {
        visit(st.anchor.to, starts[k]);
      }
    }
  }
  return out;
}

/**
 * Leftmost valid start offset `minStart[e] < e` for each end offset `e` in
 * `1..n` of `item` (`lookbehind`, `match`, `lookahead`) in `O(|NFA| * n)` time.
 * By monotonicity of `maxKeepEndFrom`, checking `minStart[e]` suffices for both
 * `<keep>` span union and `<reject>` containment `[c, d] ⊆ [a, b]`.
 * @param {*} item
 * @param {!Array<number>} cps
 * @return {!Int32Array}
 */
function minStartsPerEnd(item, cps) {
  const n = cps.length;
  const leftOk = item.beforeNfa ? computeLeftOk(item.beforeNfa, cps) : null;
  const rightOk =
      item.afterRevNfa ? computeRightOk(item.afterRevNfa, cps) : null;
  const mNfa = item.matchNfa;
  const from = new Int32Array(mNfa.n);
  const minStart = new Int32Array(n + 1).fill(n + 1);
  let active = [];
  for (let e = 0; e <= n; e++) {
    const threads = [];
    for (let k = 0; k < active.length; k++) {
      const m = mNfa.states[active[k]].match;
      if (m && setHas(m.set, cps[e - 1]))
        threads.push([m.to, from[active[k]]]);
    }
    if (e < n && (!leftOk || leftOk[e])) threads.push([mNfa.start, e]);
    active = epsClosureFrom(
        mNfa, threads.map(t => t[0]), threads.map(t => t[1]), e === 0, e === n,
        from);
    if (e > 0 && (!rightOk || rightOk[e]) && active.includes(mNfa.accept) &&
        from[mNfa.accept] < e) {
      minStart[e] = from[mNfa.accept];
    }
  }
  return minStart;
}

export {
  buildNfa,
  computeLeftOk,
  computeRightOk,
  epsClosure,
  epsClosureFrom,
  hasAcceptWithEnd,
  minStartsPerEnd,
  nfaFullMatch,
  nfaSearch,
  partitionRepresentativeCps,
  stepNfa,
};
