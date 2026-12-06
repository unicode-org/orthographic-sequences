/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * lgr_test.js: Unit tests for src/backends/lgr.js RFC 7940 LGR emitter and
 * DoNotEmit.txt table formatter.
 */

import assert from 'node:assert/strict';

import {compile, parseOrthography} from '../compiler.js';
import {toDoNotEmit, toLGR} from './lgr.js';

function test(name, fn) {
  fn();
  console.log(`✓ ${name}`);
}

console.log('--- backends/lgr.js unit tests ---');

test('toDoNotEmit formats script-filtered UCD DoNotEmit entries with and without comments', () => {
  const xml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <validation><accept match="[KA KHA]+"/></validation>',
    '</orthography>',
  ].join('\n');
  const {ruleset} = compile([parseOrthography(xml, {script: 'Deva'})], {script: 'Deva'});

  const full = toDoNotEmit(ruleset, {locale: 'hi_Deva'});
  assert.equal(full.scriptCode, 'Deva');
  assert.ok(full.entryCount > 0);
  assert.ok(full.text.includes('UCD DoNotEmit.txt'));
  assert.ok(full.text.includes('→'));

  const bare = toDoNotEmit(ruleset, {locale: 'hi_Deva', hideComments: true});
  assert.equal(bare.entryCount, full.entryCount);
  assert.ok(!bare.text.includes('UCD DoNotEmit.txt (Unicode'));

  // Version-mismatch banner when ruleset pins an older Unicode version
  const oldVerRs = compile(
      [parseOrthography(
          '<orthography id="Deva" unicodeVersion="16.0"><validation><accept match="KA+"/></validation></orthography>',
          {script: 'Deva'})],
      {script: 'Deva'}).ruleset;
  const mismatchDne = toDoNotEmit(oldVerRs, {locale: 'hi_Deva'});
  assert.ok(mismatchDne.text.includes('ruleset pins 16.0'));
});

test('toLGR emits well-formed RFC 7940 LGR XML with classes, variants, rules, and actions', () => {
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
    '    <replace match="KHA" to="KA"/>',
    '  </visual>',
    '</orthography>',
  ].join('\n');
  const {errors, ruleset} = compile([parseOrthography(xml, {script: 'Deva'})], {script: 'Deva'});
  assert.equal(errors.length, 0);

  const lgr = toLGR(ruleset);
  assert.ok(lgr.includes('<lgr xmlns="urn:ietf:params:xml:ns:lgr-1.0">'));
  assert.ok(lgr.includes('<data>'));
  assert.ok(lgr.includes('<char cp="0915"'));
  assert.ok(lgr.includes('<class name="c"'));
  assert.ok(lgr.includes('<rule name="reject-1"'));
  assert.ok(lgr.includes('<action '));
  assert.ok(!lgr.includes('0xFFFF'));

  const shieldedXml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <definitions>',
    '    <set id="ch" value="[KA RA VIRAMA ZWJ]"/>',
    '  </definitions>',
    '  <validation>',
    '    <keep lookbehind="KA VIRAMA" match="ZWJ" lookahead="RA"/>',
    '    <reject match="ZWJ"/>',
    '    <accept match="ch+"/>',
    '  </validation>',
    '</orthography>',
  ].join('\n');
  const {ruleset: shRs} = compile(
      [parseOrthography(shieldedXml, {script: 'Deva'})],
      {script: 'Deva', includeDoNotEmit: false});
  const shLgr = toLGR(shRs);
  assert.ok(shLgr.includes('<rule name="reject-1">'));
  assert.ok(shLgr.includes('<action disp="invalid" match="reject-1"/>'));
  assert.equal(parseOrthography(
      '<orthography id="Deva" unicodeVersion="17.0"><definitions><set id="c" value="[KA]"/></definitions><validation><accept match="c+"/></validation></orthography>',
      {script: 'Deva'}).ok, true);

  // 2-part unicodeVersion expands to 3-part; 3-part unicodeVersion is preserved verbatim
  assert.ok(lgr.includes('<unicode-version>17.0.0</unicode-version>'));
  const rs3 = compile(
      [parseOrthography(
          '<orthography id="Deva" unicodeVersion="17.0.1"><validation><accept match="KA+"/></validation></orthography>',
          {script: 'Deva'})],
      {script: 'Deva', includeDoNotEmit: false}).ruleset;
  assert.ok(toLGR(rs3).includes('<unicode-version>17.0.1</unicode-version>'));

  const propXml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <definitions>',
    '    <set id="deva_letters" value="[sc=Deva, gc=L]"/>',
    '  </definitions>',
    '  <validation><accept match="deva_letters+"/></validation>',
    '</orthography>',
  ].join('\n');
  const propRs = compile([parseOrthography(propXml)], {includeDoNotEmit: false}).ruleset;
  const propLgr = toLGR(propRs);
  assert.ok(propLgr.includes('<class name="deva-letters">0904-0939'));
  assert.ok(propLgr.includes('<range first-cp="0904" last-cp="0939"/>'));
});
