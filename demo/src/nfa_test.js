/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * nfa_test.js: Unit tests for src/nfa.js Thompson NFA builder, matchers,
 * lookaround evaluators, and alphabet partitioner.
 */

import assert from 'node:assert/strict';

import {toCps} from './core.js';
import {
  buildNfa,
  computeLeftOk,
  computeRightOk,
  minStartsPerEnd,
  nfaFullMatch,
  nfaSearch,
  partitionRepresentativeCps,
} from './nfa.js';

function test(name, fn) {
  fn();
  console.log(`✓ ${name}`);
}

const lit = cp => ({k: 'lit', cp});
const cat = (...items) => ({k: 'cat', items});
const alt = (...parts) => ({k: 'alt', parts});
const q = (inner, op) => ({k: 'q', inner, op});

console.log('--- nfa.js unit tests ---');

test('buildNfa + nfaFullMatch handles concatenation, alternation, quantifiers, and anchors', () => {
  // Pattern: ^ KA VIRAMA+ (ZWJ | ZWNJ)? SSA $
  const ast = cat(
      {k: 'START'},
      lit(0x0915),
      q(lit(0x094D), '+'),
      q(alt(lit(0x200D), lit(0x200C)), '?'),
      lit(0x0937),
      {k: 'END'});
  const nfa = buildNfa(ast, false);
  assert.equal(nfaFullMatch(nfa, toCps('\u0915\u094D\u0937')), true);
  assert.equal(nfaFullMatch(nfa, toCps('\u0915\u094D\u094D\u200D\u0937')), true);
  assert.equal(nfaFullMatch(nfa, toCps('\u0915\u0937')), false);
  assert.equal(nfaFullMatch(nfa, toCps('\u0915\u094D\u0937\u0915')), false);
});

test('nfaSearch locates substring matches and respects END anchors', () => {
  const unanchored = buildNfa(cat(lit(0x0915), lit(0x094D)), false);
  assert.equal(nfaSearch(unanchored, toCps('x\u0915\u094Dy')), true);
  assert.equal(nfaSearch(unanchored, toCps('\u0915a\u094D')), false);

  const endAnchored = buildNfa(cat(lit(0x094D), {k: 'END'}), false);
  assert.equal(nfaSearch(endAnchored, toCps('\u0915\u094D')), true);
  assert.equal(nfaSearch(endAnchored, toCps('\u0915\u094D\u0937')), false);
});

test('computeLeftOk and computeRightOk evaluate lookbehind and lookahead at every boundary', () => {
  // lookbehind: ^ KA | VIRAMA
  const lbAst = alt(cat({k: 'START'}, lit(0x0915)), lit(0x094D));
  const leftOk = computeLeftOk(buildNfa(lbAst, false), toCps('\u0915\u094D\u0915'));
  // Boundaries: 0='', 1='क', 2='क्', 3='क्क'
  assert.deepEqual(Array.from(leftOk), [0, 1, 1, 0]);

  // lookahead (reversed NFA): VIRAMA SSA
  const laAst = cat(lit(0x094D), lit(0x0937));
  const rightOk = computeRightOk(buildNfa(laAst, true), toCps('\u0915\u094D\u0937'));
  // Matches starting at index 1 ('्' + 'ष')
  assert.deepEqual(Array.from(rightOk), [0, 1, 0, 0]);
});

test('minStartsPerEnd gives the leftmost in-context match start per end offset', () => {
  // <keep lookbehind="KA VIRAMA" match="ZWJ+" lookahead="RA"/>
  const item = {
    beforeNfa: buildNfa(cat(lit(0x0915), lit(0x094D)), false),
    matchNfa: buildNfa(q(lit(0x200D), '+'), false),
    afterRevNfa: buildNfa(lit(0x0930), true),
  };
  // KA VIRAMA ZWJ ZWJ RA: only offset 4 ends a match (RA follows), and the
  // match reaches back to offset 2, right after KA VIRAMA.
  const none = 6;  // n + 1 marks "no match ends here"
  assert.deepEqual(
      Array.from(minStartsPerEnd(item, toCps('\u0915\u094D\u200D\u200D\u0930'))),
      [none, none, none, none, 2, none]);
  // KA ZWJ ZWJ RA: no VIRAMA before the run, so nothing matches.
  assert.deepEqual(
      Array.from(minStartsPerEnd(item, toCps('\u0915\u200D\u200D\u0930'))),
      [5, 5, 5, 5, 5]);
  // Shorter branch (ZWJ at 1..2) vs. longer branch (KA ZWJ at 0..2): leftmost start 0 wins.
  const altItem = {
    matchNfa: buildNfa(alt(lit(0x200D), cat(lit(0x0915), lit(0x200D))), false),
  };
  assert.deepEqual(
      Array.from(minStartsPerEnd(altItem, toCps('\u0915\u200D'))), [3, 3, 0]);
  // Zero-length matches (from === e) are excluded so <keep>/<reject> spans stay non-empty.
  const nullableItem = {matchNfa: buildNfa(q(lit(0x200D), '*'), false)};
  assert.deepEqual(
      Array.from(minStartsPerEnd(nullableItem, toCps('\u0915\u0916'))),
      [3, 3, 3]);
});

test('partitionRepresentativeCps yields valid scalar representatives for interval boundaries', () => {
  const nfa = buildNfa({k: 'set', set: [[0x0915, 0x0918]]}, false);
  const reps = partitionRepresentativeCps([nfa], [0x094D]);
  assert.ok(reps.includes(0x0915));
  assert.ok(reps.includes(0x094D));
  assert.ok(reps.some(cp => cp < 0x0915));
  assert.ok(reps.some(cp => cp > 0x0918));
  assert.ok(reps.every(cp => cp >= 0 && cp <= 0x10FFFF && !(cp >= 0xD800 && cp <= 0xDFFF)));
});
