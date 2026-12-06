/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * icu_test.js: Unit tests for src/backends/icu.js ICU 78 regex and
 * Transliterator lowering.
 */

import assert from 'node:assert/strict';

import {compile, parseOrthography} from '../compiler.js';
import {toICU, wrapIcuText} from './icu.js';

function test(name, fn) {
  fn();
  console.log(`✓ ${name}`);
}

console.log('--- backends/icu.js unit tests ---');

test('toICU generates validation patterns and protected Transliterator stages', () => {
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
    '  <reading>',
    '    <replace match="KHA" to="KA"/>',
    '  </reading>',
    '  <skeleton>',
    '    <replace match="RA VIRAMA ZWJ" lookahead="c" to="RRA VIRAMA"/>',
    '  </skeleton>',
    '</orthography>',
  ].join('\n');
  const {errors, ruleset} =
      compile([parseOrthography(xml, {script: 'Deva'})], {script: 'Deva', includeDoNotEmit: true});
  assert.equal(errors.length, 0);

  const icu = toICU(ruleset);
  assert.ok(icu.includes('UCD DoNotEmit.txt'));
  assert.ok(icu.includes('<validation>'));
  assert.ok(icu.includes('REJECT reject_1'));
  assert.ok(icu.includes('<visual>'));
  assert.ok(icu.includes('<reading>'));
  assert.ok(icu.includes('<skeleton>'));
  assert.ok(icu.includes('\\u094D') && icu.includes('{ ख } > क'));
  assert.equal(toICU(null), '');
});

test('toICU lowers <validation> <keep> shields (fixed and variable length) and file-order <visual> <keep>', () => {
  const xml = [
    '<orthography id="Latn" unicodeVersion="17.0">',
    '  <definitions>',
    '    <set id="l" value="[SMALL_LETTER_A - SMALL_LETTER_Z]"/>',
    '  </definitions>',
    '  <validation>',
    '    <keep lookbehind="SMALL_LETTER_P" match="SMALL_LETTER_X"/>',
    '    <reject match="SMALL_LETTER_X"/>',
    '    <keep lookbehind="SMALL_LETTER_P" match="SMALL_LETTER_Y+"/>',
    '    <reject match="SMALL_LETTER_Y"/>',
    '    <accept match="l+"/>',
    '  </validation>',
    '  <visual>',
    '    <replace match="SMALL_LETTER_A SMALL_LETTER_B" to="SMALL_LETTER_C"/>',
    '    <keep lookbehind="SMALL_LETTER_K" match="SMALL_LETTER_B"/>',
    '    <replace match="SMALL_LETTER_B" to="SMALL_LETTER_D"/>',
    '  </visual>',
    '</orthography>',
  ].join('\n');
  const {errors, ruleset} = compile(
      [parseOrthography(xml, {script: 'Latn'})],
      {script: 'Latn', includeDoNotEmit: false});
  assert.equal(errors.length, 0);
  const icu = toICU(ruleset, {maxCols: 0});
  const r1 = /^REJECT reject_1 = (.+)$/m.exec(icu);
  const r2 = /^REJECT reject_2 = (.+)$/m.exec(icu);
  assert.ok(r1 && r2);
  const toJsRe = pat => new RegExp(
      pat.replace(/\\A/g, '^')
          .replace(/\\z/g, '$')
          .replace(
              /\\U([0-9A-Fa-f]{8})/g,
              (_, h) => `\\u{${parseInt(h, 16).toString(16)}}`),
      'u');
  // Fixed-length shield uses negative lookbehind/lookahead; variable-length shield uses DFA regex.
  const re1 = toJsRe(r1[1]);
  const re2 = toJsRe(r2[1]);
  assert.equal(re1.test('px'), false);
  assert.equal(re1.test('kx'), true);
  assert.equal(re2.test('pyyy'), false);
  assert.equal(re2.test('ky'), true);
  // File-order <visual>: first <replace> runs before sentinel protection; second runs inside it.
  const abIdx = icu.indexOf('{ \\u0061 \\u0062 } > \\u0063');
  const protIdx = icu.indexOf('\\u006B { \\u0062 } > \\uFDD0');
  const bIdx = icu.indexOf('{ \\u0062 } > \\u0064');
  const restIdx = icu.indexOf('\\uFDD0 > \\u0062');
  assert.ok(abIdx > 0 && protIdx > abIdx && bIdx > protIdx && restIdx > bIdx);
});

test('wrapIcuText wraps long lines without breaking backslash escapes', () => {
  const longRule = '::NFD; ' + Array.from({length: 12}, () => '[\\u0915-\\u0939]').join(' ') + ';';
  const wrapped = wrapIcuText(longRule, 60);
  assert.ok(wrapped.includes('\n'));
  for (const ln of wrapped.split('\n')) {
    assert.ok(!ln.endsWith('\\'));
  }
});

test('toICU emits valid UnicodeSet intervals for J4 property sets', () => {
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
  const icu = toICU(ruleset, {maxCols: 0});
  assert.ok(icu.includes('$cyrillic_lower = '));
  assert.ok(!icu.includes('[sc='));
});
