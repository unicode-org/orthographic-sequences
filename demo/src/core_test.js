/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * core_test.js: Unit tests for src/core.js interval set algebra, Unicode helpers,
 * deterministic PRNG, errors, and formatting primitives.
 */

import assert from 'node:assert/strict';

import {
  ANY_SET,
  NONCHARACTER_SET,
  PRIMITIVE_TAG_NAMES,
  PatternError,
  XmlError,
  canonicalProfile,
  chr,
  createPrng,
  editDistance,
  elemErr,
  formatCodePoints,
  formatOrthTagHeader,
  fromCps,
  hasUnpairedSurrogate,
  hex4,
  isMark,
  isVisibleStandalone,
  nfc,
  profileApplies,
  rangesNormalize,
  readBracketSetAtom,
  retiredAnchorMessage,
  setCps,
  setDiff,
  setEq,
  setHas,
  setIntersect,
  setSize,
  setUnion,
  toCps,
  uPlus,
  wrapCommentWords,
} from './core.js';

function test(name, fn) {
  fn();
  console.log(`✓ ${name}`);
}

console.log('--- core.js unit tests ---');

test('rangesNormalize merges adjacent, overlapping, and out-of-order ranges', () => {
  assert.deepEqual(
      rangesNormalize([[10, 12], [5, 7], [8, 9], [1, 2], [2, 3]]),
      [[1, 3], [5, 12]]);
  assert.deepEqual(rangesNormalize([]), []);
});

test('interval set union, intersection, difference, equality, and enumeration', () => {
  const a = [[0x0915, 0x0918], [0x0920, 0x0922]];
  const b = [[0x0917, 0x0920]];
  assert.deepEqual(setUnion(a, b), [[0x0915, 0x0922]]);
  assert.deepEqual(setIntersect(a, b), [[0x0917, 0x0918], [0x0920, 0x0920]]);
  assert.deepEqual(setDiff(a, b), [[0x0915, 0x0916], [0x0921, 0x0922]]);
  assert.equal(setHas(a, 0x0916), true);
  assert.equal(setHas(a, 0x0919), false);
  assert.equal(setSize(a), 7);
  assert.deepEqual(setCps(a, 10), [0x0915, 0x0916, 0x0917, 0x0918, 0x0920, 0x0921, 0x0922]);
  assert.equal(setCps(a, 5), null);
  assert.equal(setEq(setUnion(a, b), [[0x0915, 0x0922]]), true);
  assert.equal(setHas(NONCHARACTER_SET, 0xFDD0), true);
  assert.equal(setHas(NONCHARACTER_SET, 0xFFFF), true);
  assert.equal(setHas(ANY_SET, 0x20), true);
  assert.equal(setHas(ANY_SET, 0x10FFFF), true);
  assert.match(retiredAnchorMessage('START'), /write EDGE instead/);
  assert.match(retiredAnchorMessage('END'), /write EDGE instead/);
  assert.match(retiredAnchorMessage('EDGE'), /string-boundary anchor/);
});

test('codepoint conversions, standalone visibility, marks, and surrogate checks', () => {
  const s = 'क\u094D\u{11005}';
  const cps = toCps(s);
  assert.deepEqual(cps, [0x0915, 0x094D, 0x11005]);
  assert.equal(fromCps(cps), s);
  assert.equal(fromCps(cps, 1, 2), '\u094D');
  assert.equal(chr(0x11005), '\u{11005}');
  assert.equal(hex4(0x915), '0915');
  assert.equal(uPlus(0x0915), 'U+0915');
  assert.equal(formatCodePoints('क\u094D'), '[U+0915 U+094D]');
  assert.equal(isMark(0x094D), true);
  assert.equal(isVisibleStandalone(0x0915), true);
  assert.equal(isVisibleStandalone(0x200D), false);
  assert.equal(hasUnpairedSurrogate('ok'), false);
  assert.equal(hasUnpairedSurrogate('\uD800'), true);
  assert.equal(nfc('\u0915\u093C'), '\u0958'.normalize('NFC'));
});

test('createPrng produces identical sequences per seed and varies across seeds', () => {
  const r1 = createPrng(42);
  const r2 = createPrng(42);
  const r3 = createPrng(99);
  const seq1 = Array.from({length: 8}, () => r1());
  const seq2 = Array.from({length: 8}, () => r2());
  const seq3 = Array.from({length: 8}, () => r3());
  assert.deepEqual(seq1, seq2);
  assert.notDeepEqual(seq1, seq3);
  for (const v of seq1) assert.ok(v >= 0 && v < 1);
});

test('canonicalProfile, profileApplies, errors, editDistance, wrapCommentWords, readBracketSetAtom', () => {
  assert.equal(canonicalProfile('validation'), 'validation');
  assert.equal(canonicalProfile('visual'), 'visual');
  assert.equal(canonicalProfile('skeleton'), 'skeleton');
  const rs = {wf: [], vn: [], rn: [], in: [], sk: [], declaredBlocks: {wf: false, vn: true, rn: false, in: false, sk: false}};
  assert.equal(profileApplies(rs, 'visual'), true);
  assert.equal(profileApplies(rs, 'reading'), true);
  assert.equal(profileApplies(rs, 'skeleton'), true);
  const skOnly = {wf: [], vn: [], rn: [], in: [], sk: [{}], declaredBlocks: {wf: false, vn: false, rn: false, in: false, sk: true}};
  assert.equal(profileApplies(skOnly, 'skeleton'), true);
  assert.equal(profileApplies(skOnly, 'reading'), false);

  const pe = new PatternError('bad token', 3);
  assert.equal(pe.idx, 3);
  const xe = new XmlError('bad xml', 10);
  assert.equal(xe.off, 10);
  const ee = elemErr(
      {src: {pos: o => ({line: 4, col: o})}, at: {match: {map: [12, 13, 14]}}, off: 5},
      'match', 2, 'oops');
  assert.equal(ee.message, 'oops');
  assert.equal(ee.line, 4);
  assert.equal(ee.col, 14);

  assert.equal(editDistance('abc', 'axc'), 1);
  assert.ok(PRIMITIVE_TAG_NAMES.includes('replace'));
  assert.equal(readBracketSetAtom('U+0915 KA', 0), 6);
  assert.equal(readBracketSetAtom('\\u0915', 0), 6);
  assert.equal(readBracketSetAtom('KA KHA', 0), 2);
  const wrapped = wrapCommentWords('  ', '# ', 'alpha beta gamma delta epsilon', 20);
  assert.ok(wrapped.includes('\n  '));

  // formatOrthTagHeader root & child formatting. A compiled child carries the
  // unicodeVersion inherited from its root.
  assert.equal(
      formatOrthTagHeader({id: 'Deva', unicodeVersion: '17.0'}),
      '<orthography id="Deva" unicodeVersion="17.0">');
  assert.equal(
      formatOrthTagHeader({id: 'hi', parent: 'Deva', unicodeVersion: '17.0'}),
      '<orthography id="hi" parent="Deva" unicodeVersion="17.0">');
  assert.equal(
      formatOrthTagHeader({id: 'sd', parent: 'Deva'}),
      '<orthography id="sd" parent="Deva">');
});
