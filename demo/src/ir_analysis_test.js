/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * ir_analysis_test.js: Unit tests for src/ir_analysis.js keep-protection,
 * ambiguity witness search, ICU greedy-quantifier checks, variant unrolling,
 * and post-block DoNotEmit.txt elision.
 */

import assert from 'node:assert/strict';

import {parseSeqPattern} from './ast.js';
import {compile, parseOrthography} from './compiler.js';
import {PatternError, toCps} from './core.js';
import {
  analyzeRewritePasses,
  blockProtectableSet,
  canElidePostBlockDoNotEmit,
  checkIcuNormPattern,
  computeBlockOverlap,
  expandAltsForIcu,
  findAmbiguousReplaceWitness,
  keptPositions,
  unrollOptionalsForIcu,
} from './ir_analysis.js';
import {buildNfa} from './nfa.js';

function test(name, fn) {
  fn();
  console.log(`✓ ${name}`);
}

const seq = (pat, where = 'match=') =>
    parseSeqPattern(pat, () => null, where, 'Deva', false, false);

console.log('--- ir_analysis.js unit tests ---');

test('checkIcuNormPattern detects greedy overlap hazards for ICU Transliterator', () => {
  const safe = seq('KA VIRAMA');
  checkIcuNormPattern(safe, 'visual <replace> match');

  const greedySlash = seq('KA+ KA');
  assert.throws(
      () => checkIcuNormPattern(greedySlash, 'visual <replace> match'),
      PatternError);
});

test('findAmbiguousReplaceWitness detects left-to-right longest-match ambiguity', () => {
  const ambMatch = seq('VIRAMA+');
  const ambNfa = buildNfa(ambMatch, false);
  const w = findAmbiguousReplaceWitness(ambMatch, ambNfa, null, null, false);
  assert.ok(w !== null);
  assert.ok(w.longMatch.length > w.shortMatch.length);

  const fixed = seq('VIRAMA KA');
  const fixedNfa = buildNfa(fixed, false);
  assert.equal(findAmbiguousReplaceWitness(fixed, fixedNfa, null, null, false), null);

  // Deleting <replace>: the residual `v` that stays behind when only the short
  // match is deleted must be examined at any length. Residuals longer than 5
  // scalars used to be skipped, so this rule compiled although `कखगघङचछ` can
  // end after `क` or after all seven scalars (leaving `खगघङचछ` or nothing).
  const longAmbDel = seq('KA KHA GA GHA NGA CA CHA | KA');
  const delWitness = findAmbiguousReplaceWitness(
      longAmbDel, buildNfa(longAmbDel, false), null, null, true);
  assert.ok(delWitness !== null, 'Expected witness for long ambiguous deletion');
  assert.equal(delWitness.shortMatch, 'क');
  assert.equal(delWitness.longMatch, 'कखगघङचछ');

  // Deletable repeated run (`ZWJ+`) stays unambiguous for deletions
  const zwjPlus = seq('ZWJ+');
  assert.equal(
      findAmbiguousReplaceWitness(zwjPlus, buildNfa(zwjPlus, false), null, null, true),
      null);

  // With a lookahead that holds after both ends (`ख` follows `क`, `ज` follows
  // `कखगघङच`) the same kind of rule is ambiguous on `कखगघङचज`; this used to be
  // skipped once the residual was longer than 4 scalars.
  const laAmbDel = seq('KA KHA GA GHA NGA CA | KA');
  const laAmbNfa = buildNfa(laAmbDel, false);
  const laWitness = findAmbiguousReplaceWitness(
      laAmbDel, laAmbNfa, seq('[KHA JA]', 'lookahead='), null, true);
  assert.ok(laWitness !== null, 'Expected witness for long ambiguous deletion with lookahead');
  assert.equal(laWitness.shortMatch, 'क');
  assert.equal(laWitness.longMatch, 'कखगघङच');

  // A lookahead that cannot follow the short match settles the end: `क` must
  // be followed by `ज`, which rules out the long alternative `कखगघङच`.
  assert.equal(
      findAmbiguousReplaceWitness(
          laAmbDel, laAmbNfa, seq('JA', 'lookahead='), null, true),
      null);
});

test('keptPositions marks exact protected offsets for <keep> rules', () => {
  const xml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <visual>',
    '    <keep lookbehind="KA VIRAMA" match="ZWJ" lookahead="RA"/>',
    '    <replace match="ZWJ"/>',
    '  </visual>',
    '</orthography>',
  ].join('\n');
  const {ruleset} = compile([parseOrthography(xml, {script: 'Deva'})], {script: 'Deva'});
  const keeps = ruleset.vn.filter(r => r.tag === 'keep');
  const protectedZwj = keptPositions(keeps, toCps('क्‍र'));  // KA VIRAMA ZWJ RA
  assert.deepEqual(Array.from(protectedZwj), [0, 0, 1, 0]);
  const unprotectedZwj = keptPositions(keeps, toCps('क्‍ष'));  // KA VIRAMA ZWJ SSA
  assert.deepEqual(Array.from(unprotectedZwj), [0, 0, 0, 0]);

  const ov = computeBlockOverlap(ruleset, 'vn');
  assert.equal(ov.wrappedMap.get(ruleset.vn[1]), true);
  assert.equal(blockProtectableSet(ruleset, 'vn').length > 0, true);
});

test('expandAltsForIcu, unrollOptionalsForIcu, and analyzeRewritePasses lower rewrite passes', () => {
  const vars = expandAltsForIcu(seq('KA | KHA VIRAMA'));
  assert.equal(vars.length, 2);
  const optDisjoint = expandAltsForIcu(seq('KA VIRAMA?'));
  assert.equal(unrollOptionalsForIcu(optDisjoint[0], []).length, 1);
  const optOverlap = expandAltsForIcu(seq('KA? KA'));
  assert.equal(unrollOptionalsForIcu(optOverlap[0], []).length, 2);

  const xml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <visual>',
    '    <replace match="KA ZWSP" to="KA"/>',
    '    <replace match="KHA ZWSP" to="KHA"/>',
    '  </visual>',
    '</orthography>',
  ].join('\n');
  const {ruleset} = compile([parseOrthography(xml, {script: 'Deva'})], {script: 'Deva'});
  const ov = computeBlockOverlap(ruleset, 'vn');
  const passes = analyzeRewritePasses(
      ruleset.vn.filter(r => r.tag === 'replace'), ov.wrappedMap, 'icu', []);
  assert.ok(Array.isArray(passes) && passes.length >= 1);
});

test('canElidePostBlockDoNotEmit keeps the post-block pass whenever a rule could complete a sequence', () => {
  // Compiles a ruleset with one normalization block and asks whether the
  // DoNotEmit.txt pass after that block can be left out.
  const canElide = (rootAttrs, blockTag, rules, includeDoNotEmit = true) => {
    const xml = `<orthography ${rootAttrs} unicodeVersion="17.0"><${blockTag}>${
        rules}</${blockTag}></orthography>`;
    const {ok, ruleset} = compile([xml], {includeDoNotEmit});
    assert.ok(ok, `Expected ${xml} to compile`);
    const bKey = blockTag === 'visual' ? 'vn' : 'rn';
    const rewrites = ruleset[bKey].filter(r => r.tag === 'replace');
    const passes = analyzeRewritePasses(
        rewrites, computeBlockOverlap(ruleset, bKey).wrappedMap, 'icu', []);
    return canElidePostBlockDoNotEmit(ruleset.doNotEmit, rewrites, passes);
  };
  const deva = 'id="Deva"';
  const beng = 'id="Beng"';

  // ANUSVARA [U+0902] occurs in no Devanagari DoNotEmit.txt sequence.
  assert.equal(
      canElide(deva, 'reading', '<replace lookbehind="KA" match="NGA VIRAMA" lookahead="GA" to="ANUSVARA"/>'),
      true);
  // A deletion joins its neighbours: अ ZWNJ ा -> अा, which the pass turns into आ.
  assert.equal(canElide(deva, 'visual', '<replace match="ZWNJ"/>'), false);
  // SIGN_AA [U+093E] ends the sequence अ ा [U+0905 U+093E].
  assert.equal(canElide(deva, 'visual', '<replace match="OM" to="SIGN_AA"/>'), false);
  // In Bengali under NFC, writing SIGN_AA [U+09BE] is not NFC-preserving (composes
  // with preceding SIGN_E [U+09C7] -> SIGN_O [U+09CB]), whereas writing KA [U+0995]
  // is NFC-preserving and absent from Bengali DoNotEmit.txt.
  assert.equal(canElide(beng, 'visual', '<replace match="U+0996" to="U+09BE"/>'), false);
  assert.equal(canElide(beng, 'visual', '<replace match="U+0996" to="U+0995"/>'), true);
  // Nothing to re-run when the ruleset was compiled without DoNotEmit.txt.
  assert.equal(canElide(deva, 'visual', '<replace match="ZWNJ"/>', false), true);
});
