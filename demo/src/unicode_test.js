/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * unicode_test.js: Unit tests for src/unicode.js UCD character names, script
 * inference, NFC composition tables, and CCC classification.
 */

import assert from 'node:assert/strict';

import {
  UCD_FORMAL_ALIASES_BLOB,
} from './data/ucd_names.js';
import {
  canParseAsUnicodeCharNames,
  detectRulesetScript,
  findScriptMetaByCode,
  formatShortCharNames,
  formatShortCharTokens,
  getNfcCompTables,
  getUcdNameMap,
  inferIsoScriptFromCp,
  inferIsoScriptFromHint,
  isGenericUnicodeModifierToken,
  isShortUnicodeNameToken,
  isSupportedIsoScript,
  isTrueNonZeroCcc,
  listScriptCharTokens,
  resolveUnicodeCharName,
  resolveUnicodePropertyExpr,
  shortCharName,
  shortCharToken,
  toUpperSnakeCharToken,
  unicodeCharName,
} from './unicode.js';

function test(name, fn) {
  fn();
  console.log(`✓ ${name}`);
}

console.log('--- unicode.js unit tests ---');

test('getUcdNameMap and resolveUnicodeCharName resolve full, short, and format tokens', () => {
  const map = getUcdNameMap();
  assert.equal(map.get(0x0915), 'DEVANAGARI LETTER KA');
  assert.equal(resolveUnicodeCharName('KA', 'Deva'), 0x0915);
  assert.equal(resolveUnicodeCharName('DEVANAGARI_LETTER_KA', null), 0x0915);
  assert.equal(resolveUnicodeCharName('VIRAMA', 'Deva'), 0x094D);
  assert.equal(resolveUnicodeCharName('ZWJ', null), 0x200D);
  assert.equal(resolveUnicodeCharName('ZWNJ', null), 0x200C);
  assert.equal(resolveUnicodeCharName('ZWSP', null), 0x200B);
  assert.equal(resolveUnicodeCharName('CGJ', null), 0x034F);
  assert.equal(resolveUnicodeCharName('SP', null), 0x0020);
  assert.throws(() => resolveUnicodeCharName('ZWS', null), /unknown/);
});

test('unicodeCharName, shortCharName, shortCharToken, and formatters round-trip cleanly', () => {
  assert.equal(unicodeCharName(0x0915), 'DEVANAGARI LETTER KA');
  assert.equal(shortCharName(0x0915), 'KA');
  assert.equal(shortCharToken(0x0915, 'Deva'), 'KA');
  assert.equal(shortCharToken(0x200D, 'Deva'), 'ZWJ');
  assert.equal(formatShortCharNames('क्‍ष'), 'KA VIRAMA ZWJ SSA');
  assert.equal(formatShortCharTokens('क्‍ष', 'Deva'), 'KA VIRAMA ZWJ SSA');
  assert.equal(toUpperSnakeCharToken('DEVANAGARI LETTER KA'), 'DEVANAGARI_LETTER_KA');
  assert.equal(canParseAsUnicodeCharNames(['KA', 'VIRAMA', 'ZWJ']), true);
  assert.equal(canParseAsUnicodeCharNames(['notatoken']), false);
  assert.equal(isShortUnicodeNameToken('KA'), true);
  assert.equal(isGenericUnicodeModifierToken('DEVANAGARI'), true);
  assert.equal(isGenericUnicodeModifierToken('KA'), false);
});

test('inferIsoScriptFromCp, inferIsoScriptFromHint, and findScriptMetaByCode', () => {
  assert.equal(inferIsoScriptFromCp(0x0915), 'Deva');
  assert.equal(inferIsoScriptFromCp(0x0D15), 'Mlym');
  assert.equal(inferIsoScriptFromHint('hi_Deva'), 'Deva');
  assert.equal(inferIsoScriptFromHint('hi-u-co-search'), 'Deva');
  assert.equal(inferIsoScriptFromHint('en_US'), 'Latn');
  assert.equal(findScriptMetaByCode('Deva').name, 'Devanagari');
  assert.ok(listScriptCharTokens('Deva').some(entry => entry.token === 'KA'));
});

test('getNfcCompTables and isTrueNonZeroCcc reflect Unicode NFC data', () => {
  const tables = getNfcCompTables();
  // U+0928 (NA) + U+093C (NUKTA) -> U+0929 (NNNA) is composed in NFC
  assert.equal(tables.starters.has(0x0928), true);
  assert.equal(tables.seconds.has(0x093C), true);
  assert.equal(tables.startersBySecond.get(0x093C).has(0x0928), true);
  // Virama has CCC = 9 != 0; KA has CCC = 0
  assert.equal(isTrueNonZeroCcc(0x094D), true);
  assert.equal(isTrueNonZeroCcc(0x0915), false);
});

test('detectRulesetScript determines script from metadata or classes', () => {
  assert.equal(detectRulesetScript({script: 'Deva'}, null).code, 'Deva');
  assert.equal(detectRulesetScript({classes: new Map()}, 'hi_Deva').code, 'Deva');
});

test('resolveUnicodeCharName restricts to UnicodeData.txt, normative NameAliases.txt, and deterministic script-prefix stripping', () => {
  // Sinhala ඣ [U+0DA3]: official script-stripped names work;
  // informative NamesList.txt aliases (JHA, KA, VIRAMA, A) are rejected (bind via <char>).
  assert.equal(resolveUnicodeCharName('MAHAAPRAANA_JAYANNA', 'Sinh'), 0x0DA3);
  assert.equal(resolveUnicodeCharName('ALPAPRAANA_KAYANNA', 'Sinh'), 0x0D9A);
  assert.equal(resolveUnicodeCharName('AL_LAKUNA', 'Sinh'), 0x0DCA);
  assert.equal(resolveUnicodeCharName('AYANNA', 'Sinh'), 0x0D85);
  assert.throws(() => resolveUnicodeCharName('JHA', 'Sinh'), /unknown/);
  assert.throws(() => resolveUnicodeCharName('KA', 'Sinh'), /unknown/);
  assert.throws(() => resolveUnicodeCharName('SINHALA_LETTER_JHA', null), /unknown/);
  // Informative NamesList.txt aliases & non-contiguous subsequences are rejected.
  assert.throws(() => resolveUnicodeCharName('BINDU', 'Deva'), /unknown/);
  assert.throws(() => resolveUnicodeCharName('KASHIDA', 'Arab'), /unknown/);
  assert.throws(() => resolveUnicodeCharName('TSEK', 'Tibt'), /unknown/);
  assert.throws(() => resolveUnicodeCharName('A_CHUNG', 'Tibt'), /unknown/);
  assert.throws(() => resolveUnicodeCharName('WASSALLAM', 'Arab'), /unknown/);
  // Tibetan SUBJOINED_LETTER_A [U+0FB8] vs SUBJOINED_LETTER__A [U+0FB0] (-A).
  assert.equal(resolveUnicodeCharName('SUBJOINED_LETTER_A', 'Tibt'), 0x0FB8);
  assert.equal(resolveUnicodeCharName('SUBJOINED_LETTER__A', 'Tibt'), 0x0FB0);
  assert.equal(resolveUnicodeCharName('LETTER__A', 'Tibt'), 0x0F60);
  assert.equal(resolveUnicodeCharName('A', 'Tibt'), 0x0F68);
  // Normative NameAliases.txt corrections & abbreviations
  assert.equal(resolveUnicodeCharName('WEIERSTRASS_ELLIPTIC_FUNCTION', null), 0x2118);
  assert.equal(resolveUnicodeCharName('LLLA', 'Knda'), 0x0CDE);
  // Malayalam TA is U+0D24 (MALAYALAM LETTER TA).
  assert.equal(resolveUnicodeCharName('TA', 'Mlym'), 0x0D24);
  // Common vs script punctuation conflict rejects cleanly (no silent shadowing).
  assert.throws(() => resolveUnicodeCharName('QUESTION_MARK', 'Arab'), /ambiguous/);
  assert.equal(resolveUnicodeCharName('QUESTION_MARK', 'Deva'), 0x003F);
  assert.equal(resolveUnicodeCharName('ARABIC_QUESTION_MARK', 'Arab'), 0x061F);
  // Root ISO 15924 script helper
  assert.equal(isSupportedIsoScript('Deva'), true);
  assert.equal(isSupportedIsoScript('Sinh'), true);
  assert.equal(isSupportedIsoScript('und_Deva'), false);
  assert.equal(isSupportedIsoScript('hi'), false);
});

test('all UCD_FORMAL_ALIASES_BLOB entries exist in UCD map', () => {
  const nameMap = getUcdNameMap();
  const parseEntries = blob => blob.split(';').filter(Boolean).map(e => {
    const c = e.indexOf(':');
    return {cp: parseInt(e.slice(0, c), 16), raw: e};
  });

  const formalEntries = parseEntries(UCD_FORMAL_ALIASES_BLOB);
  assert.ok(formalEntries.length > 0);
  for (const {cp, raw} of formalEntries) {
    assert.ok(nameMap.has(cp), `Formal alias entry missing from getUcdNameMap(): ${raw}`);
  }
});

test('resolveUnicodePropertyExpr resolves UCD 17.0 sc, gc, and jt predicates accurately', () => {
  const cyrlLl = resolveUnicodePropertyExpr('sc=Cyrl,gc=Ll', {unicodeVersion: '17.0'});
  assert.equal(cyrlLl.deferred, false);
  // Cyrillic lower includes а [0430] and extended Cyrillic lower ғ [0493], қ [049B], ә [04D9], ӏ [04CF]
  const hasCp = (ranges, cp) => ranges.some(([lo, hi]) => cp >= lo && cp <= hi);
  assert.equal(hasCp(cyrlLl.set, 0x0430), true);
  assert.equal(hasCp(cyrlLl.set, 0x0493), true);
  assert.equal(hasCp(cyrlLl.set, 0x049B), true);
  assert.equal(hasCp(cyrlLl.set, 0x04D9), true);
  assert.equal(hasCp(cyrlLl.set, 0x04CF), true);
  assert.equal(hasCp(cyrlLl.set, 0x0410), false);
  assert.equal(hasCp(cyrlLl.set, 0x04C0), false);

  // Joining Type T includes U+0650 (kasra), U+034F (CGJ), U+0897 (Pepet) and excludes U+08E2
  const jtT = resolveUnicodePropertyExpr('jt=T', {unicodeVersion: '17.0'});
  assert.equal(hasCp(jtT.set, 0x0650), true);
  assert.equal(hasCp(jtT.set, 0x034F), true);
  assert.equal(hasCp(jtT.set, 0x0897), true);
  assert.equal(hasCp(jtT.set, 0x08E2), false);

  // Joining Type U (Non_Joining complement) excludes Arabic Dual/Right/Transparent chars
  const jtU = resolveUnicodePropertyExpr('jt=U', {unicodeVersion: '17.0'});
  assert.equal(hasCp(jtU.set, 0x0621), true);
  assert.equal(hasCp(jtU.set, 0x0628), false);

  // Unknown property / version mismatch errors
  assert.throws(() => resolveUnicodePropertyExpr('scx=Deva', {unicodeVersion: '17.0'}), /only sc, gc, and jt/);
  assert.throws(() => resolveUnicodePropertyExpr('sc=Cyrillic', {unicodeVersion: '17.0'}), /write 4-letter ISO 15924 code 'Cyrl'/);
  assert.throws(() => resolveUnicodePropertyExpr('sc=Cyrl', {unicodeVersion: '16.0'}), /unicodeVersion="16\.0"/);
});
