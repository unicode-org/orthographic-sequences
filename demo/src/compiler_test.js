/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * compiler_test.js: Unit tests for src/compiler.js inheritance merging, EDGE
 * anchor lowering, DoNotEmit spec building, compile(), checkWellFormed(), and normalize().
 */

import assert from 'node:assert/strict';

import {
  buildDoNotEmitSpec,
  checkWellFormed,
  compile,
  inheritPair,
  lowerEdgeSymbolic,
  mergeNamesInPlace,
  normalize,
  parseOrthography,
} from './compiler.js';

function test(name, fn) {
  fn();
  console.log(`✓ ${name}`);
}

console.log('--- compiler.js unit tests ---');

test('Single EDGE anchor (Option B) lowers unambiguously in rules and <pattern>s and rejects invalid placements', () => {
  // Direct lowerEdgeSymbolic checks
  const emptyResolved = new Map();
  const emptyEdgePats = new Set();
  assert.equal(
      lowerEdgeSymbolic('EDGE KA', 'reject', 'match', {match: 'EDGE KA'}, emptyEdgePats, emptyResolved, 'reject match'),
      'START KA');
  assert.equal(
      lowerEdgeSymbolic('KA | EDGE', 'replace', 'lookahead', {lookahead: 'KA | EDGE'}, emptyEdgePats, emptyResolved, 'replace lookahead'),
      'KA | END');
  assert.equal(
      lowerEdgeSymbolic('KA VIRAMA', 'reject', 'match', {match: 'KA VIRAMA'}, emptyEdgePats, emptyResolved, 'reject match'),
      'KA VIRAMA');

  // Reusable <pattern id="boundary" match="sep | EDGE"/> across lookbehind,
  // lookahead, and both ends of <reject>, plus child override of boundary.
  const rootXml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <definitions>',
    '    <set id="c" value="[KA KHA TA]"/>',
    '    <set id="sep" value="[SPACE DANDA]"/>',
    '    <pattern id="boundary" match="sep | EDGE"/>',
    '    <pattern id="lead_ka" match="EDGE KA"/>',
    '  </definitions>',
    '  <validation>',
    '    <reject match="EDGE VIRAMA"/>',
    '    <reject match="boundary NUKTA boundary"/>',
    '  </validation>',
    '  <visual>',
    '    <replace lookbehind="boundary" match="ZWSP"/>',
    '    <replace lookbehind="c" match="VIRAMA" lookahead="boundary"/>',
    '    <replace lookbehind="lead_ka" match="KHA" to="TA"/>',
    '  </visual>',
    '</orthography>',
  ].join('\n');
  const comp = compile([rootXml], {includeDoNotEmit: false});
  assert.equal(comp.ok, true, JSON.stringify(comp.errors));
  assert.equal(comp.ruleset.edgePatterns.has('boundary'), true);
  assert.equal(comp.ruleset.edgePatterns.has('lead_ka'), true);
  // Check symbolic lowering preserves `sep` and specializes `EDGE` -> START/END
  assert.equal(comp.ruleset.wf[0].low.match, 'START VIRAMA');
  assert.equal(
      comp.ruleset.wf[1].low.match,
      'sep NUKTA sep | sep NUKTA END | START NUKTA sep | START NUKTA END');
  assert.equal(comp.ruleset.vn[0].low.lookbehind, 'sep | START');
  assert.equal(comp.ruleset.vn[1].low.lookahead, 'sep | END');
  assert.equal(comp.ruleset.vn[2].low.lookbehind, 'START KA');

  // Runtime validation semantics
  assert.equal(checkWellFormed(comp.ruleset, '\u094D\u0915').valid, false);
  assert.equal(checkWellFormed(comp.ruleset, ' \u094D\u0915').valid, true); // SPACE is NOT EDGE!
  assert.equal(checkWellFormed(comp.ruleset, '\u093C').valid, false);      // START NUKTA END
  assert.equal(checkWellFormed(comp.ruleset, ' \u093C').valid, false);     // sep NUKTA END
  assert.equal(checkWellFormed(comp.ruleset, '\u093C।').valid, false);     // START NUKTA sep
  assert.equal(checkWellFormed(comp.ruleset, '\u0915\u093C').valid, true); // KA NUKTA allowed

  // Runtime normalization semantics
  assert.equal(normalize(comp.ruleset, '\u200Bक', 'visual').output, 'क');
  assert.equal(normalize(comp.ruleset, ' \u200Bक', 'visual').output, ' क');
  assert.equal(normalize(comp.ruleset, 'क\u200Bक', 'visual').output, 'क\u200Bक');
  assert.equal(normalize(comp.ruleset, 'त्', 'visual').output, 'त');
  assert.equal(normalize(comp.ruleset, 'त्।', 'visual').output, 'त।');
  assert.equal(normalize(comp.ruleset, 'त्क', 'visual').output, 'त्क');
  assert.equal(normalize(comp.ruleset, 'कख', 'visual').output, 'कत');
  assert.equal(normalize(comp.ruleset, 'तकख', 'visual').output, 'तकख');

  // SPACE alone does NOT match string edge anymore
  const spaceOnlyXml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <visual><replace lookbehind="KA" match="VIRAMA" lookahead="SPACE"/></visual>',
    '</orthography>',
  ].join('\n');
  const spComp = compile([spaceOnlyXml], {includeDoNotEmit: false});
  assert.equal(spComp.ok, true, JSON.stringify(spComp.errors));
  assert.equal(normalize(spComp.ruleset, 'क्', 'visual').output, 'क्');
  assert.equal(normalize(spComp.ruleset, 'क् ', 'visual').output, 'क ');

  // Child overriding an EDGE <pattern>
  const childOverride = [
    '<orthography id="hi" parent="Deva">',
    '  <definitions><pattern id="boundary" match="boundary | DOUBLE_DANDA"/></definitions>',
    '</orthography>',
  ].join('\n');
  const childComp = compile([rootXml, childOverride], {includeDoNotEmit: false});
  assert.equal(childComp.ok, true, JSON.stringify(childComp.errors));
  assert.equal(normalize(childComp.ruleset, 'त्॥', 'visual').output, 'त॥');

  // Static rejections: wrong side, empty match, disallowed attributes, quantifiers
  const mustFail = [
    ['lookahead="lead_ka" (EDGE KA in lookahead)',
     '<visual><replace match="VIRAMA" lookahead="lead_ka"/></visual>', /lookahead=/],
    ['lookbehind="KA EDGE"',
     '<visual><replace lookbehind="KA EDGE" match="VIRAMA"/></visual>', /lookbehind=/],
    ['lookbehind="KA? EDGE"',
     '<visual><replace lookbehind="KA? EDGE" match="VIRAMA"/></visual>', /lookbehind=/],
    ['lookahead="EDGE KA"',
     '<visual><replace match="VIRAMA" lookahead="EDGE KA"/></visual>', /lookahead=/],
    ['lookahead="EDGE KA?"',
     '<visual><replace match="VIRAMA" lookahead="EDGE KA?"/></visual>', /lookahead=/],
    ['<reject match="EDGE"/>',
     '<validation><reject match="EDGE"/></validation>', /empty string/],
    ['<reject match="boundary"/>',
     '<validation><reject match="boundary"/></validation>', /empty string/],
    ['<reject match="EDGE KA?"/>',
     '<validation><reject match="EDGE KA?"/></validation>', /empty string/],
    ['<reject lookbehind="KA" match="EDGE VIRAMA"/>',
     '<validation><reject lookbehind="KA" match="EDGE VIRAMA"/></validation>', /lookbehind=/],
    ['<reject lookahead="KA" match="VIRAMA EDGE"/>',
     '<validation><reject lookahead="KA" match="VIRAMA EDGE"/></validation>', /lookahead=/],
    ['<replace match="EDGE KA"/>',
     '<visual><replace match="EDGE KA" to="KA"/></visual>', /EDGE is not allowed/],
    ['<keep match="boundary KA"/>',
     '<visual><keep match="boundary KA"/></visual>', /EDGE is not allowed/],
    ['<accept match="EDGE KA"/>',
     '<validation><accept match="EDGE KA"/></validation>', /EDGE is not allowed/],
    ['quantifier on EDGE pattern in rule',
     '<visual><replace match="VIRAMA" lookahead="boundary+"/></visual>', /cannot wrap/],
  ];
  const baseDefs = [
    '<definitions>',
    '  <set id="sep" value="[SPACE DANDA]"/>',
    '  <pattern id="boundary" match="sep | EDGE"/>',
    '  <pattern id="lead_ka" match="EDGE KA"/>',
    '</definitions>',
  ].join('\n');
  for (const [label, body, re] of mustFail) {
    const res = compile(
        [`<orthography id="Deva" unicodeVersion="17.0">${baseDefs}${body}</orthography>`],
        {includeDoNotEmit: false});
    assert.equal(res.ok, false, `Expected failure for ${label}`);
    assert.ok(
        res.errors.some(e => re.test(e.message)),
        `Expected ${re} for ${label}, got: ${JSON.stringify(res.errors)}`);
  }
});

test('mergeNamesInPlace and inheritPair override in-place and reject kind mismatches', () => {
  const parentXml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <definitions>',
    '    <set id="c" value="[KA KHA GA]"/>',
    '    <pattern id="syl" match="c VIRAMA?"/>',
    '  </definitions>',
    '  <validation><accept match="syl+"/></validation>',
    '</orthography>',
  ].join('\n');
  const childXml = [
    '<orthography id="hi" parent="Deva">',
    '  <definitions>',
    '    <set id="c" value="[KA GA]"/>',
    '  </definitions>',
    '</orthography>',
  ].join('\n');
  const parent = parseOrthography(parentXml, {origin: 'parent', script: 'Deva'});
  const child = parseOrthography(childXml, {origin: 'child', script: 'Deva'});

  const merged = inheritPair(parent.orth, child.orth);
  assert.equal(merged.errors.length, 0);
  const cNode = merged.names.find(n => n.a.id === 'c');
  assert.equal(cNode.a.value, '[KA GA]');

  const badChild = parseOrthography(
      '<orthography id="hi" parent="Deva"><definitions><pattern id="c" match="KA"/>' +
          '</definitions></orthography>',
      {origin: 'badChild', script: 'Deva'});
  const errs = [];
  mergeNamesInPlace(parent.orth.names, badChild.orth.names, new Set(['c']), errs);
  assert.ok(errs.length > 0);
});

test('compile, checkWellFormed, normalize, and buildDoNotEmitSpec work end to end', () => {
  const baseXml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <definitions>',
    '    <set id="c" value="[KA - HA]"/>',
    '    <set id="ok_ch" value="c | VIRAMA | ZWJ"/>',
    '  </definitions>',
    '  <validation>',
    '    <reject match="VIRAMA VIRAMA"/>',
    '    <accept match="ok_ch+"/>',
    '  </validation>',
    '  <visual>',
    '    <keep lookbehind="KA VIRAMA" match="ZWJ" lookahead="RA"/>',
    '    <replace match="ZWJ"/>',
    '  </visual>',
    '  <reading>',
    '    <replace match="KHA" to="KA"/>',
    '  </reading>',
    '  <matching>',
    '    <replace match="ZWJ"/>',
    '  </matching>',
    '  <skeleton>',
    '    <replace match="GA" to="GHA"/>',
    '  </skeleton>',
    '</orthography>',
  ].join('\n');
  const p = parseOrthography(baseXml, {script: 'Deva', origin: 'base'});
  const {errors, ruleset} = compile([p], {script: 'Deva', includeDoNotEmit: true});
  assert.equal(errors.length, 0);

  assert.equal(checkWellFormed(ruleset, 'क').valid, true);
  const badWf = checkWellFormed(ruleset, 'क््');
  assert.equal(badWf.valid, false);
  assert.ok(badWf.rejects.some(r => r.match === 'VIRAMA VIRAMA'));
  assert.ok(badWf.reasons.includes('reject@L7'));

  // Contrastive ZWJ before RA is kept under visual & skeleton, stripped under matching;
  // <skeleton> branches off <visual> without running <reading> or <matching>.
  assert.equal(normalize(ruleset, 'क्‍र', 'visual').output, 'क्‍र');
  assert.equal(normalize(ruleset, 'क्‍ष', 'visual').output, 'क्ष');
  assert.equal(normalize(ruleset, 'क्‍र', 'matching').output, 'क्र');
  assert.equal(normalize(ruleset, 'खगक्‍ष', 'skeleton').output, 'खघक्ष');
  assert.equal(normalize(ruleset, 'खगक्‍र', 'skeleton').output, 'खघक्‍र');
  assert.equal(normalize(ruleset, 'ग', 'reading').output, 'ग');
  assert.equal(normalize(ruleset, 'ग', 'matching').output, 'ग');

  const dne = buildDoNotEmitSpec(ruleset, 'hi_Deva');
  assert.ok(dne && dne.entries.length > 0);
});

test('compile supports id, parent, root-only unicodeVersion, and <char> inheritance', () => {
  const parentXml = [
    '<orthography id="Tibt" unicodeVersion="17.0">',
    '  <definitions>',
    '    <char id="AA_CHUNG" value="U+0F60"/>',
    '    <char id="SUB_AA_CHUNG" value="U+0FB0"/>',
    '    <set id="base" value="[KA - AA_CHUNG]"/>',
    '  </definitions>',
    '  <validation><accept match="[base SUB_AA_CHUNG]+"/></validation>',
    '</orthography>',
  ].join('\n');
  // Test valid bracket range using <char> alias + child inheriting <char>.
  const parentClean = parentXml.replace('[base SUB_AA_CHUNG]+', 'base+');
  const childXml = [
    '<orthography id="bo" parent="Tibt">',
    '  <definitions>',
    '    <set id="base" value="base | SUB_AA_CHUNG"/>',
    '  </definitions>',
    '  <visual>',
    '    <replace match="AA_CHUNG SUB_AA_CHUNG" to="AA_CHUNG"/>',
    '  </visual>',
    '</orthography>',
  ].join('\n');
  const compiled = compile([parentClean, childXml]);
  assert.equal(compiled.ok, true, JSON.stringify(compiled.errors));
  assert.equal(compiled.ruleset.id, 'bo');
  assert.equal(compiled.ruleset.parent, 'Tibt');
  assert.equal(compiled.ruleset.unicodeVersion, '17.0');
  assert.equal(compiled.ruleset.charAliases.get('AA_CHUNG'), 0x0F60);
  assert.equal(checkWellFormed(compiled.ruleset, '\u0F60\u0FB0').valid, true);
  assert.equal(
      normalize(compiled.ruleset, '\u0F60\u0FB0', 'visual').output, '\u0F60');

  const wrongParent = compile([
    parentClean,
    '<orthography id="bo" parent="Deva"/>',
  ]);
  assert.equal(wrongParent.ok, false);
  assert.ok(wrongParent.errors.some(e => e.message.includes('does not match')));

  const childVerErr = compile([
    parentClean,
    '<orthography id="bo" parent="Tibt" unicodeVersion="17.0"/>',
  ]);
  assert.equal(childVerErr.ok, false);
  assert.ok(childVerErr.errors.some(e => e.message.includes('unicodeVersion')));

  // Root script id="Sinh" derives stability-guaranteed short names and shares
  // declared <char> aliases (such as KA, JHA, VIRAMA) with children.
  const sinhRoot = [
    '<orthography id="Sinh" unicodeVersion="17.0">',
    '  <definitions>',
    '    <char id="KA" value="ALPAPRAANA_KAYANNA"/>',
    '    <char id="JHA" value="MAHAAPRAANA_JAYANNA"/>',
    '    <char id="JHA_HEX" value="U+0DA3"/>',
    '    <char id="VIRAMA" value="AL_LAKUNA"/>',
    '    <set id="c" value="[KA JHA JHA_HEX]"/>',
    '  </definitions>',
    '  <validation><accept match="c+"/></validation>',
    '</orthography>',
  ].join('\n');
  const sinhChild = [
    '<orthography id="si" parent="Sinh">',
    '  <visual><replace match="JHA VIRAMA" to="KA"/></visual>',
    '</orthography>',
  ].join('\n');
  const sinhComp = compile([sinhRoot, sinhChild], {includeDoNotEmit: false});
  assert.equal(sinhComp.ok, true, JSON.stringify(sinhComp.errors));
  assert.equal(sinhComp.ruleset.charAliases.get('JHA'), 0x0DA3);
  assert.equal(sinhComp.ruleset.charAliases.get('JHA_HEX'), 0x0DA3);
  assert.equal(checkWellFormed(sinhComp.ruleset, '\u0D9A\u0DA3').valid, true);
  assert.equal(
      normalize(sinhComp.ruleset, '\u0DA3\u0DCA', 'visual').output, '\u0D9A');
});

test('compile enforces uniform id overrides and strict parent-slot textual order', () => {
  const parentXml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <definitions>',
    '    <set id="a" value="[KA KHA GA]"/>',
    '    <set id="b" value="a | GHA"/>',
    '    <set id="c" value="[CA CHA]"/>',
    '    <set id="all_ok" value="a | b | c | VIRAMA"/>',
    '    <pattern id="p" match="a VIRAMA"/>',
    '  </definitions>',
    '  <validation><accept match="all_ok+"/></validation>',
    '</orthography>',
  ].join('\n');

  // 1. Valid child overrides using uniform `id` references + spliced helper.
  const goodChild = [
    '<orthography id="hi" parent="Deva">',
    '  <definitions>',
    '    <set id="h_late" value="c | JA"/>',
    '    <set id="a" value="a - [GA]"/>',
    '    <set id="h_early" value="a | NGA"/>',
    '    <pattern id="p" match="p | h_early VIRAMA"/>',
    '  </definitions>',
    '  <visual><replace match="h_late" to="CA"/></visual>',
    '</orthography>',
  ].join('\n');
  const goodComp = compile([parentXml, goodChild], {includeDoNotEmit: false});
  assert.equal(goodComp.ok, true, JSON.stringify(goodComp.errors));
  assert.equal(checkWellFormed(goodComp.ruleset, '\u0915\u0917').valid, false);
  assert.equal(checkWellFormed(goodComp.ruleset, '\u0915\u0916').valid, true);
  assert.equal(normalize(goodComp.ruleset, '\u091C', 'visual').output, '\u091A');

  // 2. Three-level chain refining `a` at each level.
  const grandChild = [
    '<orthography id="mr" parent="hi">',
    '  <definitions>',
    '    <set id="a" value="a - [KHA]"/>',
    '  </definitions>',
    '</orthography>',
  ].join('\n');
  const chainComp = compile([parentXml, goodChild, grandChild], {includeDoNotEmit: false});
  assert.equal(chainComp.ok, true, JSON.stringify(chainComp.errors));
  assert.equal(checkWellFormed(chainComp.ruleset, '\u0916').valid, false);
  assert.equal(checkWellFormed(chainComp.ruleset, '\u0915').valid, true);

  // 3. Reject self-reference in root file or brand-new child declaration.
  const rootSelfRef = compile([
    '<orthography id="Deva" unicodeVersion="17.0"><definitions>' +
        '<set id="a" value="a - [KA]"/>' +
        '</definitions></orthography>',
  ]);
  assert.equal(rootSelfRef.ok, false);
  assert.ok(rootSelfRef.errors.some(
      e => e.message.includes('without an inherited definition')));

  const newChildSelfRef = compile([
    parentXml,
    '<orthography id="hi" parent="Deva"><definitions>' +
        '<set id="brand_new" value="brand_new | KA"/>' +
        '</definitions></orthography>',
  ]);
  assert.equal(newChildSelfRef.ok, false);
  assert.ok(newChildSelfRef.errors.some(
      e => e.message.includes('without an inherited definition')));

  // 4. Strict parent-slot order: override of slot 0 (`a`) cannot reference
  //    later parent slot 1 (`b`, cyclic) OR unrelated later parent slot 2 (`c`).
  const cyclicLaterSlot = compile([
    parentXml,
    '<orthography id="hi" parent="Deva"><definitions>' +
        '<set id="a" value="b | GHA"/>' +
        '</definitions></orthography>',
  ]);
  assert.equal(cyclicLaterSlot.ok, false);
  assert.ok(cyclicLaterSlot.errors.some(
      e => e.message.includes('strict parent-slot order')));

  const unrelatedLaterSlot = compile([
    parentXml,
    '<orthography id="hi" parent="Deva"><definitions>' +
        '<set id="a" value="a | c"/>' +
        '</definitions></orthography>',
  ]);
  assert.equal(unrelatedLaterSlot.ok, false);
  assert.ok(unrelatedLaterSlot.errors.some(
      e => e.message.includes('strict parent-slot order')));

  // 5. Strict parent-slot order: cannot reorder parent slots by writing `c`
  //    above `a` in child, nor smuggle `c` through a spliced helper `h`.
  const reversedChildOverrides = compile([
    parentXml,
    '<orthography id="hi" parent="Deva"><definitions>' +
        '<set id="c" value="c | JA"/>' +
        '<set id="a" value="a | c"/>' +
        '</definitions></orthography>',
  ]);
  assert.equal(reversedChildOverrides.ok, false);
  assert.ok(reversedChildOverrides.errors.some(
      e => e.message.includes('strict parent-slot order')));

  const smuggledViaHelper = compile([
    parentXml,
    '<orthography id="hi" parent="Deva"><definitions>' +
        '<set id="h" value="c | JA"/>' +
        '<set id="a" value="a | h"/>' +
        '</definitions></orthography>',
  ]);
  assert.equal(smuggledViaHelper.ok, false);
  assert.ok(smuggledViaHelper.errors.some(
      e => e.message.includes('strict parent-slot order')));
});

test('compile supports ambiguous-in-UCD <char> inheritance, 3-level script propagation, shared helper hoisting, single child unicodeVersion error, and length-bounded <keep> shields', () => {
  // 1. Child inheriting parent <char id="A_CHUNG" value="U+0F60"/> (ambiguous in UCD NamesList)
  const tibParent = [
    '<orthography id="Tibt" unicodeVersion="17.0">',
    '  <definitions>',
    '    <char id="A_CHUNG" value="U+0F60"/>',
    '    <set id="c" value="[KA A_CHUNG]"/>',
    '  </definitions>',
    '  <validation><accept match="c+"/></validation>',
    '</orthography>',
  ].join('\n');
  const tibChild = [
    '<orthography id="bo" parent="Tibt">',
    '  <visual><replace match="A_CHUNG A_CHUNG" to="A_CHUNG"/></visual>',
    '</orthography>',
  ].join('\n');
  const parsedChild = parseOrthography(tibChild);
  assert.equal(parsedChild.ok, true, JSON.stringify(parsedChild.errors));
  const tibComp = compile([parseOrthography(tibParent), parsedChild], {includeDoNotEmit: false});
  assert.equal(tibComp.ok, true, JSON.stringify(tibComp.errors));
  assert.equal(normalize(tibComp.ruleset, '\u0F60\u0F60', 'visual').output, '\u0F60');

  // 2. 3-level Deva -> sd -> sd_kutch propagates 'Deva' (never guesses 'Arab' from parent="sd")
  const devaRoot = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <definitions><set id="c" value="[KA KHA GA]"/></definitions>',
    '  <validation><accept match="c+"/></validation>',
    '</orthography>',
  ].join('\n');
  const sdMid = '<orthography id="sd" parent="Deva"/>';
  const sdKutch = [
    '<orthography id="sd_kutch" parent="sd">',
    '  <definitions>',
    '    <set id="c" value="c - [KHA]"/>',
    '    <set id="v" value="[E - OE]"/>',
    '  </definitions>',
    '  <visual><replace match="GA" to="KA"/></visual>',
    '</orthography>',
  ].join('\n');
  const pRoot = parseOrthography(devaRoot);
  const pMid = parseOrthography(sdMid);
  const pKutch = parseOrthography(sdKutch);
  assert.equal(pKutch.ok, true, JSON.stringify(pKutch.errors));
  const threeLvl = compile([pRoot, pMid, pKutch], {includeDoNotEmit: false});
  assert.equal(threeLvl.ok, true, JSON.stringify(threeLvl.errors));
  assert.equal(threeLvl.ruleset.script, 'Deva');
  assert.equal(checkWellFormed(threeLvl.ruleset, '\u0916').valid, false);
  assert.equal(normalize(threeLvl.ruleset, '\u0917', 'visual').output, '\u0915');
  const pKutchRev = parseOrthography(
      '<orthography id="sd_kutch" parent="sd"><definitions><set id="v" value="[OE - E]"/></definitions></orthography>');
  assert.equal(compile([pRoot, pMid, pKutchRev], {includeDoNotEmit: false}).ok, false);

  // A `locale` hint that suggests another script (`sd` alone reads as Arabic)
  // does not override the script declared by the root, for 2 or 3 levels.
  const sdChild =
      '<orthography id="sd" parent="Deva"><visual><replace match="GA" to="KA"/></visual></orthography>';
  for (const [chain, locale] of
           [[[devaRoot, sdChild], 'sd'], [[pRoot, pMid, pKutch], 'sd_kutch']]) {
    const hinted = compile(chain, {includeDoNotEmit: false, locale});
    assert.equal(hinted.ok, true, JSON.stringify(hinted.errors));
    assert.equal(hinted.ruleset.script, 'Deva');
    assert.equal(normalize(hinted.ruleset, '\u0917', 'visual').output, '\u0915');
  }

  // Deferred <char> shadowing caught once chain resolves root script 'Deva'
  const kutchShadow = parseOrthography(
      '<orthography id="sd_kutch" parent="sd"><definitions><char id="KA" value="U+0916"/></definitions></orthography>');
  const shadowComp = compile([pRoot, pMid, kutchShadow], {includeDoNotEmit: false});
  assert.equal(shadowComp.ok, false);
  assert.ok(shadowComp.errors.some(e => e.message.includes('cannot shadow built-in')));

  // 3. mergeNamesInPlace shared child helper `h` across out-of-order overrides `b` then `a`
  const abParent = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <definitions>',
    '    <set id="a" value="[KA]"/>',
    '    <set id="b" value="[KHA]"/>',
    '    <set id="c" value="[GA]"/>',
    '    <set id="all" value="a | b | c"/>',
    '  </definitions>',
    '  <validation><accept match="all+"/></validation>',
    '</orthography>',
  ].join('\n');
  const legalShared = [
    '<orthography id="hi" parent="Deva">',
    '  <definitions>',
    '    <set id="h" value="[JA]"/>',
    '    <set id="b" value="b | h"/>',
    '    <set id="a" value="a | h"/>',
    '  </definitions>',
    '</orthography>',
  ].join('\n');
  const legalComp = compile([abParent, legalShared], {includeDoNotEmit: false});
  assert.equal(legalComp.ok, true, JSON.stringify(legalComp.errors));
  assert.equal(checkWellFormed(legalComp.ruleset, '\u091C').valid, true);

  const illegalShared = [
    '<orthography id="hi" parent="Deva">',
    '  <definitions>',
    '    <set id="h" value="b | JA"/>',
    '    <set id="c" value="c | h"/>',
    '    <set id="a" value="a | h"/>',
    '  </definitions>',
    '</orthography>',
  ].join('\n');
  const illegalComp = compile([abParent, illegalShared], {includeDoNotEmit: false});
  assert.equal(illegalComp.ok, false);
  assert.ok(illegalComp.errors.some(e => e.message.includes('strict parent-slot order')));

  // 4. Child with parent="..." unicodeVersion="..." reports exactly 1 error (no duplicate)
  const dupVerComp = compile([
    abParent,
    '<orthography id="hi" parent="Deva" unicodeVersion="17.0"/>',
  ]);
  assert.equal(dupVerComp.ok, false);
  const verErrs = dupVerComp.errors.filter(e => e.message.includes('unicodeVersion'));
  assert.equal(verErrs.length, 1, `Expected 1 unicodeVersion error, got ${verErrs.length}: ${JSON.stringify(verErrs)}`);

  // 5. Length-bounded vacuous <keep> shield pruning on <reject>
  const shieldXml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <definitions><set id="ch" value="[KA VIRAMA ZWJ]"/></definitions>',
    '  <validation>',
    '    <keep lookbehind="KA VIRAMA" match="ZWJ" lookahead="KA"/>',
    '    <reject match="KA VIRAMA ZWJ KA"/>',
    '    <reject match="ZWJ"/>',
    '    <accept match="ch+"/>',
    '  </validation>',
    '</orthography>',
  ].join('\n');
  const shieldComp = compile([shieldXml], {includeDoNotEmit: false});
  assert.equal(shieldComp.ok, true, JSON.stringify(shieldComp.errors));
  const rejects = shieldComp.ruleset.wf.filter(x => x.tag === 'reject');
  assert.equal(rejects[0].shields.length, 0, '1-char <keep> must be pruned from 4-char <reject>');
  assert.equal(rejects[1].shields.length, 1, '1-char <keep> must shield 1-char <reject>');
});

test('J4 property sets compile ce_Cyrl and ur_Arab accurately and J5b tracks full inheritance chain', () => {
  const cyrlRoot = '<orthography id="Cyrl" unicodeVersion="17.0"/>';
  const ceChild = [
    '<orthography id="ce" parent="Cyrl">',
    '  <definitions>',
    '    <set id="cyrillic_letter" value="[sc=Cyrl, gc=L] - [PALOCHKA SMALL_LETTER_PALOCHKA]"/>',
    '    <set id="cyrillic_lower" value="[sc=Cyrl, gc=Ll] - SMALL_LETTER_PALOCHKA"/>',
    '    <set id="cyrillic_upper" value="[sc=Cyrl, gc=Lu] - PALOCHKA"/>',
    '    <set id="cyrillic_accent" value="[COMBINING_GRAVE_ACCENT COMBINING_ACUTE_ACCENT COMBINING_MACRON]"/>',
    '  </definitions>',
    '  <visual>',
    '    <replace lookbehind="cyrillic_lower cyrillic_accent*" match="[LATIN_CAPITAL_LETTER_I LATIN_SMALL_LETTER_L]" to="SMALL_LETTER_PALOCHKA"/>',
    '    <replace lookbehind="cyrillic_upper cyrillic_accent*" match="[LATIN_CAPITAL_LETTER_I LATIN_SMALL_LETTER_L]" to="PALOCHKA"/>',
    '    <replace match="[LATIN_CAPITAL_LETTER_I LATIN_SMALL_LETTER_L]" lookahead="cyrillic_letter" to="PALOCHKA"/>',
    '  </visual>',
    '</orthography>',
  ].join('\n');
  const ceComp = compile([cyrlRoot, ceChild], {includeDoNotEmit: false});
  assert.equal(ceComp.ok, true, JSON.stringify(ceComp.errors));
  assert.equal(ceComp.ruleset.chainKey, 'Cyrl/ce');
  assert.equal(normalize(ceComp.ruleset, 'ғI', 'visual').output, 'ғ\u04CF');
  assert.equal(normalize(ceComp.ruleset, 'қI', 'visual').output, 'қ\u04CF');
  assert.equal(normalize(ceComp.ruleset, 'әI', 'visual').output, 'ә\u04CF');
  assert.equal(normalize(ceComp.ruleset, 'КIАНТ', 'visual').output, 'К\u04C0АНТ');
  assert.equal(normalize(ceComp.ruleset, '1', 'visual').output, '1');

  const arabRoot = '<orthography id="Arab" unicodeVersion="17.0"/>';
  const urChild = [
    '<orthography id="ur" parent="Arab">',
    '  <definitions>',
    '    <set id="joining_transparent" value="[jt=T]"/>',
    '    <set id="right_or_dual_joining" value="[jt=D] | [jt=R] | [jt=C]"/>',
    '    <pattern id="joins_onward" match="joining_transparent* right_or_dual_joining"/>',
    '  </definitions>',
    '  <visual>',
    '    <replace match="NOON_GHUNNA" lookahead="joins_onward" to="NOON"/>',
    '    <replace match="YEH" lookahead="joins_onward" to="FARSI_YEH"/>',
    '    <replace match="KAF" lookahead="joins_onward" to="KEHEH"/>',
    '  </visual>',
    '</orthography>',
  ].join('\n');
  const urComp = compile([arabRoot, urChild], {includeDoNotEmit: false});
  assert.equal(urComp.ok, true, JSON.stringify(urComp.errors));
  // CGJ [U+034F] (ccc=0, jt=T) blocks reordering across it and stays transparent;
  // Arabic Extended-B Pepet [U+0897] is also Joining_Type=T.
  assert.equal(normalize(urComp.ruleset, '\u064A\u0651\u034F\u0650\u0628', 'visual').output, '\u06CC\u0651\u034F\u0650\u0628');
  assert.equal(normalize(urComp.ruleset, '\u064A\u0651\u0650\u034F\u0628', 'visual').output, '\u06CC\u0650\u0651\u034F\u0628');
  assert.equal(normalize(urComp.ruleset, '\u064A\u0897\u0628', 'visual').output, '\u06CC\u0897\u0628');
});
