/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * ast_test.js: Unit tests for src/ast.js character sets, sequence AST parsers,
 * declaration ordering, inheritance helpers, and unused-declaration checks.
 */

import assert from 'node:assert/strict';

import {PatternError, setHas, setSize} from './core.js';
import {
  astChars,
  astContainsEdge,
  astDepth,
  astFirstChars,
  astFixedLength,
  astSize,
  astUsesBoundary,
  canMatchEmpty,
  canMatchUnanchoredEmpty,
  fixedLiteralCps,
  isInlineVisibleSingletonSet,
  parseBracketLiteral,
  parseCharSetAst,
  parseCharSetExpr,
  parseCharValue,
  parseLowSymbolic,
  parseOrthographyAst,
  parseReplaceTo,
  parseSeqPattern,
  strOverlapsNonEmpty,
  tokenizePattern,
} from './ast.js';

function test(name, fn) {
  fn();
  console.log(`✓ ${name}`);
}

console.log('--- ast.js unit tests ---');

test('parseBracketLiteral and parseCharSetExpr support ranges, names, intersections, and diffs', () => {
  const br = parseBracketLiteral([... '[KA - GA]'].map(c => c.codePointAt(0)), 0, 'Deva', false);
  assert.equal(setSize(br.set), 3);
  assert.equal(setHas(br.set, 0x0916), true);

  const classes = new Map([['c', [[0x0915, 0x0917]]]]);
  const resolve = n =>
      classes.has(n) ? {known: true, set: classes.get(n)} : {known: false, set: null};
  const diffed = parseCharSetExpr('c - [KHA]', resolve, 'Deva', false);
  assert.equal(diffed.known, true);
  assert.equal(setHas(diffed.set, 0x0915), true);
  assert.equal(setHas(diffed.set, 0x0916), false);
  assert.equal(setHas(diffed.set, 0x0917), true);
});

test('tokenizePattern and parseSeqPattern parse quantifiers, alternations, and enforce no parens', () => {
  const toks = tokenizePattern('[KA KHA]+ VIRAMA?');
  assert.ok(toks.length >= 3);
  const ast = parseSeqPattern(
      '[KA KHA]+ VIRAMA?', () => null, '<accept>', 'Deva', false, false);
  assert.equal(ast.k, 'cat');
  assert.equal(astSize(ast) >= 3, true);
  assert.equal(astDepth(ast) >= 2, true);
  assert.equal(canMatchEmpty(ast), false);
  assert.equal(astFixedLength(ast), null);
  assert.equal(setHas(astFirstChars(ast), 0x0915), true);
  assert.equal(setHas(astChars(ast), 0x094D), true);

  assert.throws(
      () => parseSeqPattern('(KA | KHA)+', () => null, '<accept>', 'Deva', false, false),
      PatternError);

  const opt = parseSeqPattern('KA?', () => null, '<accept>', 'Deva', false, false);
  assert.equal(canMatchEmpty(opt), true);

  const fixed = parseSeqPattern('KA VIRAMA', () => null, '<replace>', 'Deva', false, false);
  assert.equal(astFixedLength(fixed), 2);
  assert.deepEqual(fixedLiteralCps(fixed), [0x0915, 0x094D]);
});

test('parseReplaceTo and parseLowSymbolic handle empty deletion, characters, and deferred refs', () => {
  const delTo = parseReplaceTo('', 'Deva', false, 'to=');
  assert.deepEqual(delTo.cps, []);
  const kaTo = parseReplaceTo('KA VIRAMA', 'Deva', false, 'to=');
  assert.deepEqual(kaTo.cps, [0x0915, 0x094D]);
  const lowAst = parseLowSymbolic('START c+', 'match=', 'Deva');
  assert.deepEqual(astUsesBoundary(lowAst, new Map()), {start: true, end: false});
  assert.equal(isInlineVisibleSingletonSet([[0x0915, 0x0915]]), true);
  assert.equal(isInlineVisibleSingletonSet([[0x200D, 0x200D]]), false);
  assert.equal(strOverlapsNonEmpty('abc', 'bcd'), true);
  assert.equal(strOverlapsNonEmpty('abc', 'xyz'), false);
});

test('parseCharSetAst preserves symbolic set algebra', () => {
  const setAst = parseCharSetAst('[KA KHA] - KHA', 'Deva');
  assert.equal(setAst.k, 'op');
  assert.equal(setAst.op, '-');
});

test('parseOrthographyImpl enforces definition-before-use and accepts valid modules', () => {
  const goodXml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <definitions>',
    '    <set id="c" value="[KA KHA]"/>',
    '    <pattern id="syl" match="c VIRAMA?"/>',
    '  </definitions>',
    '  <validation><accept match="syl+"/></validation>',
    '</orthography>',
  ].join('\n');
  const parsed = parseOrthographyAst(goodXml, {script: 'Deva'});
  assert.equal(parsed.ok, true);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.orth.names.length, 2);

  const fwdRefXml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <definitions>',
    '    <pattern id="a" match="b KA"/>',
    '    <pattern id="b" match="KHA"/>',
    '  </definitions>',
    '</orthography>',
  ].join('\n');
  const badParsed = parseOrthographyAst(fwdRefXml, {script: 'Deva'});
  assert.equal(badParsed.ok, false);
  assert.ok(badParsed.errors.length > 0);
  const dupDefs = parseOrthographyAst(
      '<orthography id="Deva" unicodeVersion="17.0"><definitions/><definitions/></orthography>',
      {script: 'Deva'});
  assert.ok(
      dupDefs.errors.some(e => e.message.includes('duplicate <definitions>')));
  const lateDefs = parseOrthographyAst(
      '<orthography id="Deva" unicodeVersion="17.0"><validation/><definitions/></orthography>',
      {script: 'Deva'});
  assert.ok(lateDefs.errors.some(
      e => e.message.includes('<definitions> must appear before')));
  assert.throws(() => {
    const t = parseSeqPattern('', () => null, 'match=', 'Deva', false, false);
    return t;
  }, PatternError);
});

test('parseOrthographyAst validates root script id, parent, root-only unicodeVersion, and <char> aliases', () => {
  const rootOk = parseOrthographyAst(
      '<orthography id="Tibt" unicodeVersion="17.0">' +
      '<definitions>' +
      '<char id="AA_CHUNG" value="U+0F60"/>' +
      '<char id="SUB_AA_CHUNG" value="U+0FB0"/>' +
      '<set id="a_forms" value="[AA_CHUNG SUB_AA_CHUNG]"/>' +
      '</definitions>' +
      '<validation><accept match="a_forms+"/></validation>' +
      '</orthography>');
  assert.equal(rootOk.ok, true, JSON.stringify(rootOk.errors));
  assert.equal(rootOk.orth.id, 'Tibt');
  assert.equal(rootOk.orth.unicodeVersion, '17.0');
  assert.equal(rootOk.orth.script, 'Tibt');

  // Mandatory id everywhere and mandatory unicodeVersion on root rulesets.
  const bareRoot = parseOrthographyAst('<orthography/>');
  assert.equal(bareRoot.ok, false);
  assert.ok(bareRoot.errors.some(
      e => e.message.includes('missing required attribute "id"')));
  assert.ok(bareRoot.errors.some(
      e => e.message.includes('missing required attribute "unicodeVersion"')));

  const rootMissingVer = parseOrthographyAst('<orthography id="Deva"/>');
  assert.equal(rootMissingVer.ok, false);
  assert.ok(rootMissingVer.errors.some(
      e => e.message.includes('missing required attribute "unicodeVersion"')));

  const childMissingId = parseOrthographyAst('<orthography parent="Deva"/>');
  assert.equal(childMissingId.ok, false);
  assert.ok(childMissingId.errors.some(
      e => e.message.includes('missing required attribute "id"')));
  assert.ok(!childMissingId.errors.some(
      e => e.message.includes('unicodeVersion')));

  const childValid = parseOrthographyAst('<orthography id="hi" parent="Deva"/>');
  assert.equal(childValid.ok, true, JSON.stringify(childValid.errors));

  // Root <orthography id="..."> without parent= must use a 4-letter ISO 15924 script id.
  const nonScriptRoot = parseOrthographyAst(
      '<orthography id="hi" unicodeVersion="17.0"/>');
  assert.equal(nonScriptRoot.ok, false);
  assert.ok(nonScriptRoot.errors.some(e => e.message.includes('ISO 15924 script id')));

  const compoundRoot = parseOrthographyAst(
      '<orthography id="und_Tibt" unicodeVersion="17.0"/>');
  assert.equal(compoundRoot.ok, false);
  assert.ok(compoundRoot.errors.some(e => e.message.includes('ISO 15924 script id')));

  const childWithVer = parseOrthographyAst(
      '<orthography id="bo" parent="Tibt" unicodeVersion="17.0"/>');
  assert.equal(childWithVer.ok, false);
  assert.ok(childWithVer.errors.some(e => e.message.includes('unicodeVersion')));

  // applyNfc attribute has been removed (all profiles always run on Unicode NFC).
  for (const val of ['false', 'true']) {
    const badNfc = parseOrthographyAst(
        `<orthography id="Deva" unicodeVersion="17.0" applyNfc="${val}"/>`);
    assert.equal(badNfc.ok, false);
    assert.ok(badNfc.errors.some(e => e.message.includes('applyNfc')));
  }

  // <char> accepts U+XXXX and stability-guaranteed UCD names, while keeping
  // bare character literals prohibited.
  const sinhCharOk = parseOrthographyAst(
      '<orthography id="Sinh" unicodeVersion="17.0"><definitions>' +
      '<char id="JHA_HEX" value="U+0DA3"/>' +
      '<char id="JHA" value="MAHAAPRAANA_JAYANNA"/>' +
      '<set id="s" value="[JHA_HEX JHA]"/>' +
      '</definitions></orthography>');
  assert.equal(sinhCharOk.ok, true, JSON.stringify(sinhCharOk.errors));

  const sinhBareChar = parseOrthographyAst(
      '<orthography id="Sinh" unicodeVersion="17.0"><definitions>' +
      '<char id="MY_JHA" value="\u0DA3"/>' +
      '</definitions></orthography>');
  assert.equal(sinhBareChar.ok, false);
  assert.ok(sinhBareChar.errors.some(e => e.message.includes('bare character')));

  const badCharCase = parseOrthographyAst(
      '<orthography id="Tibt" unicodeVersion="17.0"><definitions>' +
      '<char id="aa_chung" value="U+0F60"/>' +
      '</definitions></orthography>');
  assert.equal(badCharCase.ok, false);
  assert.ok(badCharCase.errors.some(e => e.message.includes('UPPER_SNAKE_CASE')));

  const badCharMulti = parseOrthographyAst(
      '<orthography id="Tibt" unicodeVersion="17.0"><definitions>' +
      '<char id="PAIR" value="U+0F60 U+0FB0"/>' +
      '</definitions></orthography>');
  assert.equal(badCharMulti.ok, false);

  const fwdChar = parseOrthographyAst(
      '<orthography id="Tibt" unicodeVersion="17.0"><definitions>' +
      '<set id="s" value="[AA_CHUNG]"/>' +
      '<char id="AA_CHUNG" value="U+0F60"/>' +
      '</definitions></orthography>');
  assert.equal(fwdChar.ok, false);
  assert.ok(fwdChar.errors.some(e => e.message.includes('before its definition')));
});

test('parseOrthographyAst supports flexible orthography ids and uniform child overrides', () => {
  const shortRoot = parseOrthographyAst(
      '<orthography id="Deva" unicodeVersion="17.0"><definitions>' +
      '<set id="c" value="[KA KHA GA]"/>' +
      '</definitions></orthography>');
  assert.equal(shortRoot.ok, true, JSON.stringify(shortRoot.errors));
  assert.equal(shortRoot.orth.id, 'Deva');
  assert.equal(shortRoot.orth.script, 'Deva');

  // Child id="sd" (default script Arab) inherits Deva from parent="Deva".
  const shortChild = parseOrthographyAst(
      '<orthography id="sd" parent="Deva"><definitions>' +
      '<set id="c" value="c - [GA]"/>' +
      '<pattern id="p" match="p | KA"/>' +
      '</definitions></orthography>');
  assert.equal(shortChild.ok, true, JSON.stringify(shortChild.errors));
  assert.equal(shortChild.orth.id, 'sd');
  assert.equal(shortChild.orth.parent, 'Deva');
  assert.equal(shortChild.orth.script, 'Deva');

  // Standalone file cannot self-reference without an inherited parent definition.
  const standaloneSelf = parseOrthographyAst(
      '<orthography id="Deva" unicodeVersion="17.0"><definitions>' +
      '<set id="c" value="c - [GA]"/>' +
      '</definitions></orthography>',
      {standalone: true});
  assert.equal(standaloneSelf.ok, false);
  assert.ok(standaloneSelf.errors.some(
      e => e.message.includes('without an inherited definition')));
});

test('parseCharValue error paths, <char> built-in shadowing, stacked quantifiers, and self-parent', () => {
  // parseCharValue error branches
  assert.throws(() => parseCharValue('', 'Deva', false), /empty <char>/);
  assert.throws(() => parseCharValue('\\u0915', 'Deva', false), /backslash/);
  assert.throws(() => parseCharValue('u+0915', 'Deva', false), /uppercase 'U\+'/);
  assert.throws(() => parseCharValue('[KA]', 'Deva', false), /not a '\[\.\.\.\]' set/);
  assert.throws(() => parseCharValue('ANY', 'Deva', false), /'ANY' is not allowed/);
  assert.throws(() => parseCharValue('START', 'Deva', false), /no longer part of the schema/);
  assert.throws(() => parseCharValue('ka', 'Deva', false), /UPPER_SNAKE_CASE/);

  // Self-referencing <char> and valid chained <char>
  const selfChar = parseOrthographyAst(
      '<orthography id="Tibt" unicodeVersion="17.0"><definitions>' +
      '<char id="AA_CHUNG" value="AA_CHUNG"/>' +
      '</definitions></orthography>');
  assert.equal(selfChar.ok, false);
  assert.ok(selfChar.errors.some(e => e.message.includes('cannot reference itself')));

  const chainedChar = parseOrthographyAst(
      '<orthography id="Tibt" unicodeVersion="17.0"><definitions>' +
      '<char id="AA_CHUNG" value="U+0F60"/>' +
      '<char id="AA_ALIAS" value="AA_CHUNG"/>' +
      '</definitions></orthography>');
  assert.equal(chainedChar.ok, true, JSON.stringify(chainedChar.errors));

  // Built-in Unicode character shadowing rejected; ambiguous UCD NamesList alias allowed
  const shadowLocal = parseOrthographyAst(
      '<orthography id="Deva" unicodeVersion="17.0"><definitions>' +
      '<char id="KA" value="U+0916"/>' +
      '</definitions></orthography>');
  assert.equal(shadowLocal.ok, false);
  assert.ok(shadowLocal.errors.some(e => e.message.includes('cannot shadow built-in')));

  const shadowGlobal = parseOrthographyAst(
      '<orthography id="Deva" unicodeVersion="17.0"><definitions>' +
      '<char id="SPACE" value="U+00A0"/>' +
      '</definitions></orthography>');
  assert.equal(shadowGlobal.ok, false);
  assert.ok(shadowGlobal.errors.some(e => e.message.includes('cannot shadow built-in')));

  const disambigAllowed = parseOrthographyAst(
      '<orthography id="Tibt" unicodeVersion="17.0"><definitions>' +
      '<char id="A_CHUNG" value="U+0F60"/>' +
      '</definitions></orthography>');
  assert.equal(disambigAllowed.ok, true, JSON.stringify(disambigAllowed.errors));

  // Stacked quantifiers statically rejected
  for (const badQuant of ['KA+?', 'KA*?', 'KA++', 'KA??']) {
    assert.throws(
        () => parseSeqPattern(badQuant, () => null, 'match=', 'Deva', false, false),
        /stacked quantifier/);
  }

  // Self-parenting <orthography id="Deva" parent="Deva"/> rejected
  const selfParent = parseOrthographyAst('<orthography id="Deva" parent="Deva"/>');
  assert.equal(selfParent.ok, false);
  assert.ok(selfParent.errors.some(e => e.message.includes('cannot name itself as parent')));
});

test('Unicode property expressions [sc=..., gc=..., jt=...] parse in <set> and fail outside <set>', () => {
  const propSet = parseCharSetExpr(
      '[sc=Cyrl, gc=Ll] - SMALL_LETTER_PALOCHKA', () => ({known: false, set: null}),
      'Cyrl', false, null, {unicodeVersion: '17.0'});
  assert.equal(propSet.known, true);
  assert.equal(setHas(propSet.set, 0x0493), true);
  assert.equal(setHas(propSet.set, 0x04CF), false);

  // Comma is required for property intersections; space-separated predicates and
  // mixed char/property brackets are rejected cleanly.
  assert.throws(
      () => parseCharSetExpr('[sc=Cyrl gc=Ll]', () => ({known: false, set: null}), 'Cyrl', false, null, {unicodeVersion: '17.0'}),
      /with ','/);
  assert.throws(
      () => parseCharSetExpr('[jt=D jt=R]', () => ({known: false, set: null}), 'Arab', false, null, {unicodeVersion: '17.0'}),
      /with ','/);
  assert.throws(
      () => parseCharSetExpr('[sc=Cyrl, KA]', () => ({known: false, set: null}), 'Cyrl', false, null, {unicodeVersion: '17.0'}),
      /cannot mix property predicates/);
  assert.throws(
      () => parseCharSetExpr('[KA sc=Cyrl]', () => ({known: false, set: null}), 'Cyrl', false, null, {unicodeVersion: '17.0'}),
      /cannot mix property predicates/);

  // Legacy curly braces and \p{...} are rejected with actionable square-bracket hints.
  assert.throws(
      () => parseCharSetExpr('{sc=Cyrl,gc=Ll}', () => ({known: false, set: null}), 'Cyrl', false),
      /curly braces/);
  assert.throws(
      () => parseCharSetExpr('\\p{sc=Cyrl}', () => ({known: false, set: null}), 'Cyrl', false),
      /\[sc=\.\.\., gc=\.\.\., jt=\.\.\.\]/);
  assert.throws(
      () => parseCharSetExpr('[{sc=Cyrl}]', () => ({known: false, set: null}), 'Cyrl', false),
      /curly brace/);
  assert.throws(
      () => parseCharSetExpr('[gc=Cs]', () => ({known: false, set: null}), 'Cyrl', false, null, {unicodeVersion: '17.0'}),
      /empty set/);
  assert.throws(
      () => parseSeqPattern('[sc=Cyrl]', () => null, 'match=', 'Cyrl', false, false),
      /only allowed inside <set/);
  assert.throws(
      () => parseSeqPattern('{sc=Cyrl}', () => null, 'match=', 'Cyrl', false, false),
      /curly braces/);
  assert.throws(
      () => parseCharValue('[sc=Cyrl]', 'Cyrl', false),
      /not a '\[\.\.\.\]' set/);
  assert.throws(
      () => parseCharValue('{sc=Cyrl}', 'Cyrl', false),
      /curly braces/);
  assert.throws(
      () => parseReplaceTo('[sc=Cyrl]', 'Cyrl', false, 'to='),
      /not allowed in to=/);
  assert.throws(
      () => parseReplaceTo('{sc=Cyrl}', 'Cyrl', false, 'to='),
      /not allowed in to=/);

  const childProp = parseOrthographyAst(
      '<orthography id="ce" parent="Cyrl"><definitions>' +
      '<set id="cyrillic_lower" value="[sc=Cyrl, gc=Ll] - SMALL_LETTER_PALOCHKA"/>' +
      '</definitions></orthography>');
  assert.equal(childProp.ok, true, JSON.stringify(childProp.errors));

  const badVerProp = parseOrthographyAst(
      '<orthography id="Cyrl" unicodeVersion="16.0"><definitions>' +
      '<set id="c" value="[sc=Cyrl, gc=Ll]"/></definitions></orthography>');
  assert.equal(badVerProp.ok, false);
  assert.ok(badVerProp.errors.some(e => e.message.includes('unicodeVersion="16.0"')));
});

test('Single EDGE anchor (Option B) parsing, quantifiers, and static validation in ast.js', () => {
  const edgeAst = parseSeqPattern('KA | EDGE', () => null, 'pattern', 'Deva', false, false);
  assert.equal(astContainsEdge(edgeAst), true);
  assert.equal(canMatchEmpty(edgeAst), true);
  assert.equal(canMatchUnanchoredEmpty(edgeAst), false);
  assert.deepEqual(astUsesBoundary(edgeAst), {start: true, end: true});

  // Quantifiers on EDGE rejected
  for (const q of ['EDGE?', 'EDGE*', 'EDGE+']) {
    assert.throws(
        () => parseSeqPattern(q, () => null, 'lookahead=', 'Deva', false, false),
        /cannot carry quantifier/);
  }
  // Retired START/END hint EDGE; EDGE disallowed in scalar/set/to contexts
  assert.throws(() => parseSeqPattern('START KA', () => null, 'match=', 'Deva', false, false), /write EDGE instead/);
  assert.throws(() => parseSeqPattern('KA END', () => null, 'match=', 'Deva', false, false), /write EDGE instead/);
  assert.throws(() => parseCharValue('EDGE', 'Deva', false), /string-boundary anchor/);
  assert.throws(() => parseCharSetExpr('[EDGE]', () => ({known: false, set: null}), 'Deva', false), /string-boundary anchor/);
  assert.throws(() => parseCharSetExpr('KA | EDGE', () => ({known: false, set: null}), 'Deva', false), /string-boundary anchor/);
  assert.throws(() => parseReplaceTo('EDGE', 'Deva', false, 'to='), /reserved 'EDGE'/);

  // Valid <pattern> with EDGE; invalid unanchored-empty, interior, duplicate, and quantified EDGE patterns
  const goodPat = parseOrthographyAst(
      '<orthography id="Deva" unicodeVersion="17.0"><definitions>' +
      '<set id="sep" value="[SPACE DANDA]"/>' +
      '<pattern id="boundary" match="sep | EDGE"/>' +
      '<pattern id="lead_ka" match="EDGE KA"/>' +
      '</definitions><visual>' +
      '<replace lookbehind="lead_ka" match="VIRAMA" lookahead="boundary"/>' +
      '</visual></orthography>');
  assert.equal(goodPat.ok, true, JSON.stringify(goodPat.errors));

  const badEmptyEdgePat = parseOrthographyAst(
      '<orthography id="Deva" unicodeVersion="17.0"><definitions>' +
      '<pattern id="bad" match="KA? | EDGE"/></definitions></orthography>');
  assert.equal(badEmptyEdgePat.ok, false);
  assert.ok(badEmptyEdgePat.errors.some(e => e.message.includes('can match the empty string')));

  const badMidPat = parseOrthographyAst(
      '<orthography id="Deva" unicodeVersion="17.0"><definitions>' +
      '<pattern id="mid" match="KA EDGE KHA"/></definitions></orthography>');
  assert.equal(badMidPat.ok, false);
  assert.ok(badMidPat.errors.some(e => e.message.includes('not between characters')));

  const badDupPat = parseOrthographyAst(
      '<orthography id="Deva" unicodeVersion="17.0"><definitions>' +
      '<pattern id="dup" match="EDGE EDGE"/></definitions></orthography>');
  assert.equal(badDupPat.ok, false);
  assert.ok(badDupPat.errors.some(e => e.message.includes('duplicate adjacent EDGE')));

  const badQuantPat = parseOrthographyAst(
      '<orthography id="Deva" unicodeVersion="17.0"><definitions>' +
      '<pattern id="boundary" match="SPACE | EDGE"/>' +
      '<pattern id="badq" match="boundary+"/></definitions></orthography>');
  assert.equal(badQuantPat.ok, false);
  assert.ok(badQuantPat.errors.some(e => e.message.includes('cannot wrap')));

  const badCharIdEdge = parseOrthographyAst(
      '<orthography id="Deva" unicodeVersion="17.0"><definitions>' +
      '<char id="EDGE" value="U+0020"/></definitions></orthography>');
  assert.equal(badCharIdEdge.ok, false);
  assert.ok(badCharIdEdge.errors.some(e => e.message.includes('reserved')));
});
