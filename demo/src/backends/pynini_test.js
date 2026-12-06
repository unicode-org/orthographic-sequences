/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * pynini_test.js: Unit tests for src/backends/pynini.js OpenFst/Pynini code
 * generation, NFC transducer synthesis, and line wrapping.
 */

import assert from 'node:assert/strict';

import {compile, parseOrthography} from '../compiler.js';
import {buildPyniniNfcLines, toPynini, wrapPyniniText} from './pynini.js';

function test(name, fn) {
  fn();
  console.log(`✓ ${name}`);
}

console.log('--- backends/pynini.js unit tests ---');

test('toPynini generates Python pynini FST acceptors, cdrewrite passes, and DoNotEmit pipeline', () => {
  const xml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <definitions>',
    '    <set id="c" value="[KA KHA]"/>',
    '    <set id="ok_ch" value="c | VIRAMA | ZWJ"/>',
    '  </definitions>',
    '  <validation>',
    '    <reject match="VIRAMA VIRAMA"/>',
    '    <accept match="ok_ch+"/>',
    '  </validation>',
    '  <visual>',
    '    <keep lookbehind="KA VIRAMA" match="ZWJ" lookahead="KHA"/>',
    '    <replace match="ZWJ"/>',
    '  </visual>',
    '  <matching>',
    '    <replace match="ZWJ"/>',
    '  </matching>',
    '  <skeleton>',
    '    <replace match="RA VIRAMA ZWJ" lookahead="c" to="RRA VIRAMA"/>',
    '  </skeleton>',
    '</orthography>',
  ].join('\n');
  const {errors, ruleset} =
      compile([parseOrthography(xml, {script: 'Deva'})], {script: 'Deva', includeDoNotEmit: true});
  assert.equal(errors.length, 0);

  const py = toPynini(ruleset);
  assert.ok(py.includes('import pynini'));
  assert.ok(py.includes('pynini.cdrewrite('));
  assert.ok(py.includes('visual_norm ='));
  assert.ok(py.includes('matching ='));
  assert.ok(py.includes('skeleton_norm ='));
  const skelMatch = /skeleton = \[[\s\S]*?\]/.exec(py);
  assert.ok(skelMatch && skelMatch[0].includes('visual_norm') && skelMatch[0].includes('skeleton_norm'));
  assert.ok(!skelMatch[0].includes('matching_norm'), 'skeleton must branch off visual without matching_norm');
  assert.equal(toPynini(null), '');
});

test('buildPyniniNfcLines synthesizes script-scoped NFC lines cleanly', () => {
  const xml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <definitions>',
    '    <set id="c" value="[KA KHA NUKTA]"/>',
    '  </definitions>',
    '  <validation><accept match="c+"/></validation>',
    '</orthography>',
  ].join('\n');
  const {ruleset} = compile([parseOrthography(xml, {script: 'Deva'})], {script: 'Deva'});
  const nfcInfo = buildPyniniNfcLines(ruleset);
  assert.ok(Array.isArray(nfcInfo.lines) && nfcInfo.lines.length > 0);
  assert.equal(typeof nfcInfo.isStaged, 'boolean');
});

test('toPynini lowers <validation> <keep> span subtraction and file-order <visual> <keep> passes', () => {
  const xml = [
    '<orthography id="Latn" unicodeVersion="17.0">',
    '  <definitions>',
    '    <set id="l" value="[SMALL_LETTER_A - SMALL_LETTER_Z]"/>',
    '  </definitions>',
    '  <validation>',
    '    <keep lookbehind="SMALL_LETTER_P" match="SMALL_LETTER_X"/>',
    '    <reject match="SMALL_LETTER_X"/>',
    '    <accept match="l+"/>',
    '  </validation>',
    '  <visual>',
    '    <replace match="SMALL_LETTER_A SMALL_LETTER_B" to="SMALL_LETTER_C"/>',
    '    <keep lookbehind="SMALL_LETTER_K" match="SMALL_LETTER_B"/>',
    '    <replace match="SMALL_LETTER_B" to="SMALL_LETTER_D"/>',
    '  </visual>',
    '</orthography>',
  ].join('\n');
  const {errors, ruleset} =
      compile([parseOrthography(xml, {script: 'Latn'})], {script: 'Latn', includeDoNotEmit: false});
  assert.equal(errors.length, 0);
  const py = toPynini(ruleset, {maxCols: 0});
  assert.ok(py.includes('keep_span =') && py.includes('pynini.difference(') && py.includes('@ erase_span'));
  assert.ok(py.includes('pynini.cross("ab", "c"), "", "", byte_star)'));
  assert.ok(py.includes('visual_norm = [vn_group_1, *nfc_stages, (byte_star @ protect_keep @ replace_3 @ restore_vn @ byte_star).optimize(), *nfc_stages]'));
});

test('wrapPyniniText wraps Python source safely below column limit', () => {
  const longPy = 'RULE = pynini.union(' + Array.from({length: 10}, (_, i) => `k_${i}`).join(', ') + ')';
  const wrapped = wrapPyniniText(longPy, 60);
  assert.ok(wrapped.includes('\n'));
});

test('toPynini emits char_range / pynini.difference for J4 property sets', () => {
  const xml = [
    '<orthography id="Cyrl" unicodeVersion="17.0">',
    '  <definitions>',
    '    <set id="cyrillic_lower" value="[sc=Cyrl, gc=Ll] - SMALL_LETTER_PALOCHKA"/>',
    '  </definitions>',
    '  <visual>',
    '    <replace lookbehind="cyrillic_lower" match="LATIN_CAPITAL_LETTER_I" to="SMALL_LETTER_PALOCHKA"/>',
    '  </visual>',
    '</orthography>',
  ].join('\n');
  const {errors, ruleset} = compile([parseOrthography(xml)], {includeDoNotEmit: false});
  assert.equal(errors.length, 0);
  const py = toPynini(ruleset, {maxCols: 0});
  assert.ok(py.includes('cyrillic_lower = pynini.difference('));
  assert.ok(!py.includes('[sc='));
});
