/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * provers_test.js: Unit tests for src/provers.js DFA alphabet/compiler,
 * subset prover, visual-stability prover, idempotence fuzzer, dead-rule
 * analysis, and sample/edge-case synthesizers.
 */

import assert from 'node:assert/strict';

import {compile, parseOrthography} from './compiler.js';
import {toCps} from './core.js';
import {
  analyzeDeadRules,
  buildProverAlphabet,
  checkSubset,
  checkVisualStability,
  collectWfItemNfas,
  compileContextualRejectDfa,
  compileWfDfa,
  fuzzIdempotence,
  generatePatternSamples,
  synthesizeEdgeCaseStrings,
} from './provers.js';

function test(name, fn) {
  fn();
  console.log(`✓ ${name}`);
}

console.log('--- provers.js unit tests ---');

const parentXml = [
  '<orthography id="Deva" unicodeVersion="17.0">',
  '  <definitions>',
  '    <set id="c" value="[KA KHA GA]"/>',
  '    <set id="ok_ch" value="c | VIRAMA | ZWJ"/>',
  '  </definitions>',
  '  <validation>',
  '    <reject match="VIRAMA VIRAMA"/>',
  '    <accept match="ok_ch+"/>',
  '  </validation>',
  '  <visual>',
  '    <keep lookbehind="KA VIRAMA" match="ZWJ" lookahead="GA"/>',
  '    <replace match="ZWJ"/>',
  '  </visual>',
  '</orthography>',
].join('\n');

const subsetChildXml = [
  '<orthography id="hi" parent="Deva">',
  '  <definitions>',
  '    <set id="c" value="[KA GA]"/>',
  '  </definitions>',
  '</orthography>',
].join('\n');

const nonSubsetChildXml = [
  '<orthography id="hi" parent="Deva">',
  '  <definitions>',
  '    <set id="c" value="[KA KHA GA CA]"/>',
  '  </definitions>',
  '</orthography>',
].join('\n');

const parentOrth = parseOrthography(parentXml, {origin: 'parent', script: 'Deva'});
const subChildOrth = parseOrthography(subsetChildXml, {origin: 'sub', script: 'Deva'});
const supChildOrth = parseOrthography(nonSubsetChildXml, {origin: 'sup', script: 'Deva'});

const {ruleset: parentRs} = compile([parentOrth], {script: 'Deva', includeDoNotEmit: false});
const {ruleset: subRs} = compile([parentOrth, subChildOrth], {script: 'Deva', includeDoNotEmit: false});
const {ruleset: supRs} = compile([parentOrth, supChildOrth], {script: 'Deva', includeDoNotEmit: false});

test('buildProverAlphabet and compileWfDfa construct executable validation DFAs', () => {
  const alpha = buildProverAlphabet(parentRs.wf.map(x => x.matchNfa), [], null, true);
  assert.ok(alpha.length > 0);
  const dfa = compileWfDfa(parentRs.wf, alpha);
  assert.ok(dfa.startIdx >= 0);
  assert.ok(dfa.states.length >= 2);
});

test('compileContextualRejectDfa lets an earlier <keep> shield a <reject>', () => {
  const xml = [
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
  const {ruleset} = compile(
      [parseOrthography(xml, {script: 'Deva'})], {script: 'Deva', includeDoNotEmit: false});
  const reject = ruleset.wf.find(x => x.tag === 'reject');
  assert.equal(reject.shields.length, 1);
  // <keep>: lookbehind, match, lookahead; <reject>: match.
  assert.equal(collectWfItemNfas(reject.shields.concat([reject])).length, 4);

  const cols = toCps('\u0915\u094D\u200D\u0930');  // one column each: KA VIRAMA ZWJ RA
  const dfa = compileContextualRejectDfa(reject, cols);
  const refuses = text => {
    let state = dfa.start;
    for (const cp of toCps(text)) {
      if (state < 0) return true;
      state = dfa.states[state].next[cols.indexOf(cp)];
    }
    return state < 0 || dfa.states[state].endAcc;
  };
  assert.equal(refuses('\u0915\u094D\u200D\u0930'), false);  // KA VIRAMA ZWJ RA: kept
  assert.equal(refuses('\u0915\u094D\u200D'), true);          // no RA after ZWJ
  assert.equal(refuses('\u0915\u200D\u0930'), true);          // no VIRAMA before ZWJ
  assert.equal(refuses('\u0915\u094D\u0930'), false);         // no ZWJ at all
  const plainParent = compile(
      [parseOrthography(
          '<orthography id="Deva" unicodeVersion="17.0"><definitions><set id="ch" value="[KA RA VIRAMA ZWJ]"/></definitions>' +
              '<validation><reject match="ZWJ"/><accept match="ch+"/></validation></orthography>',
          {script: 'Deva'})],
      {script: 'Deva', includeDoNotEmit: false}).ruleset;
  assert.equal(checkSubset(plainParent, ruleset, 'validation').isSubset, false);
  const twoAcc = compile(
      [
        parseOrthography(
            '<orthography id="Deva" unicodeVersion="17.0"><definitions><set id="ch" value="[KA KHA]"/></definitions>' +
                '<validation><accept match="ch+"/></validation></orthography>',
            {script: 'Deva'}),
        parseOrthography(
            '<orthography id="hi" parent="Deva"><validation><accept match="KA KHA"/></validation></orthography>',
            {script: 'Deva'}),
      ],
      {script: 'Deva', includeDoNotEmit: false}).ruleset;
  const twoAccAlpha =
      buildProverAlphabet(collectWfItemNfas(twoAcc.wf), [], null, true);
  const twoAccDfa = compileWfDfa(twoAcc.wf, twoAccAlpha);
  const kaSym = twoAccAlpha.findIndex(x => x.cp === 0x0915);
  const afterKa = twoAccDfa.states[twoAccDfa.startIdx].next[kaSym];
  assert.equal(afterKa >= 0 && twoAccDfa.states[afterKa].valid, false);
});

test('checkSubset proves child <= parent when narrowed and finds counterexample when widened', () => {
  const good = checkSubset(parentRs, subRs, 'validation');
  assert.equal(good.isSubset, true);
  assert.equal(good.proven, true);
  assert.equal(good.counterexample, null);

  const bad = checkSubset(parentRs, supRs, 'validation');
  assert.equal(bad.isSubset, false);
  assert.ok(typeof bad.counterexample === 'string' && bad.counterexample.length > 0);
});

test('checkVisualStability detects visually stable vs collapsing normalization rulesets', () => {
  const stableXml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <validation><accept match="[KA KHA]+"/></validation>',
    '  <visual><replace match="KA NUKTA" to="QA"/></visual>',
    '</orthography>',
  ].join('\n');
  const {ruleset: stableRs} =
      compile([parseOrthography(stableXml, {script: 'Deva'})], {script: 'Deva', includeDoNotEmit: false});
  const stableRes = checkVisualStability(stableRs);
  assert.equal(stableRes.stable, true);

  const unstableXml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <validation><accept match="[KA KHA]+"/></validation>',
    '  <visual><replace match="KHA" to="KA"/></visual>',
    '</orthography>',
  ].join('\n');
  const {ruleset: unstableRs} =
      compile([parseOrthography(unstableXml, {script: 'Deva'})], {script: 'Deva'});
  const badStab = checkVisualStability(unstableRs);
  assert.equal(badStab.stable, false);
});

test('fuzzIdempotence, analyzeDeadRules, generatePatternSamples, and synthesizeEdgeCaseStrings', () => {
  const fz = fuzzIdempotence(parentRs, 'visual', 60);
  assert.equal(fz.idempotent, true);
  assert.ok(fz.tested >= 60);

  const deadXml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <definitions>',
    '    <set id="c" value="[KA KHA]"/>',
    '  </definitions>',
    '  <visual>',
    '    <replace match="KHA" to="KA"/>',
    '    <replace match="KHA" to="GA"/>',
    '  </visual>',
    '</orthography>',
  ].join('\n');
  const {ruleset: deadRs} =
      compile([parseOrthography(deadXml, {script: 'Deva'})], {script: 'Deva'});
  const dead = analyzeDeadRules(deadRs);
  assert.ok(Array.isArray(dead.warnings));

  const samples = generatePatternSamples(parentRs.wf[0].matchAst, 5);
  assert.ok(Array.isArray(samples) && samples.length > 0);

  const edges = synthesizeEdgeCaseStrings(parentRs, {perRule: 1});
  assert.ok(Array.isArray(edges) && edges.some(e => typeof e.text === 'string' && e.note));

  // analyzeDeadRules with <char> aliases: active rule has 0 warnings, shadowed rule warns
  const charAliasActive = compile(
      [parseOrthography(
          '<orthography id="Tibt" unicodeVersion="17.0"><definitions>' +
              '<char id="AA_CHUNG" value="U+0F60"/>' +
              '<set id="ok" value="[KA AA_CHUNG]"/>' +
              '</definitions><validation><accept match="ok+"/></validation>' +
              '<visual><replace match="AA_CHUNG" to="KA"/></visual></orthography>')],
      {includeDoNotEmit: false}).ruleset;
  assert.equal(analyzeDeadRules(charAliasActive).warnings.length, 0);

  const charAliasDead = compile(
      [parseOrthography(
          '<orthography id="Tibt" unicodeVersion="17.0"><definitions>' +
              '<char id="AA_CHUNG" value="U+0F60"/>' +
              '</definitions><visual>' +
              '<replace match="AA_CHUNG" to="KA"/>' +
              '<replace match="AA_CHUNG" to="KHA"/>' +
              '</visual></orthography>')],
      {includeDoNotEmit: false}).ruleset;
  assert.ok(analyzeDeadRules(charAliasDead).warnings.length >= 1);

  // checkSubset enforces NFC on <validation> (non-NFC singleton QA [U+0958]
  // cannot occur in NFC input, so child accepting `[KA NUKTA QA]+` is still a
  // subset of parent accepting `[KA NUKTA]+`).
  const nfcParent = compile(
      [parseOrthography(
          '<orthography id="Deva" unicodeVersion="17.0">' +
              '<validation><accept match="[KA NUKTA]+"/></validation></orthography>')],
      {includeDoNotEmit: false}).ruleset;
  const nfcChild = compile(
      [parseOrthography(
          '<orthography id="Deva" unicodeVersion="17.0">' +
              '<validation><accept match="[KA NUKTA U+0958]+"/></validation></orthography>')],
      {includeDoNotEmit: false}).ruleset;
  const subNfc = checkSubset(nfcParent, nfcChild, 'validation');
  assert.equal(subNfc.isSubset, true);
  assert.equal(subNfc.proven, true);
});
