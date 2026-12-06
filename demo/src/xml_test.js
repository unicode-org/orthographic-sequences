/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * xml_test.js: Unit tests for src/xml.js XML parser, formatter, extractors,
 * comment/tag helpers (XmlHelpers), and LGR/DoNotEmit converters.
 */

import assert from 'node:assert/strict';

import {parseOrthographyAst} from './ast.js';
import {XmlError} from './core.js';
import {
  Source,
  XML_COMMENTED_EL_RE,
  cleanXmlCommentText,
  escapeCommentDashes,
  extractOrthographies,
  formatXmlForWidth,
  parseDoNotEmitToOrthography,
  parseLgrToOrthography,
  parseXmlDocument,
  parseXmlTagMetaList,
  stripXmlComments,
  unescapeCommentDashes,
  unwrapXmlTags,
} from './xml.js';

function test(name, fn) {
  fn();
  console.log(`✓ ${name}`);
}

console.log('--- xml.js unit tests ---');

test('Source computes 1-based line and column offsets', () => {
  const src = new Source('ab\ncd\nef');
  assert.deepEqual(src.pos(0), {line: 1, col: 1});
  assert.deepEqual(src.pos(4), {line: 2, col: 2});
  assert.deepEqual(src.pos(6), {line: 3, col: 1});
});

test('parseXmlDocument parses elements, attributes, text, comments, and rejects malformed XML', () => {
  const xml = '<orthography><!-- hello --><set id="c" value="[KA KHA]"/></orthography>';
  const root = parseXmlDocument(xml);
  assert.equal(root.name, 'orthography');
  assert.equal(root.children.length, 1);
  assert.equal(root.children[0].attrs[0].name, 'id');
  assert.equal(root.children[0].attrs[0].value, 'c');

  assert.throws(
      () => parseXmlDocument('<orthography><set id="a"></orthography>'),
      XmlError);
  assert.throws(
      () => parseXmlDocument('<!DOCTYPE foo [<!ENTITY x "y">]><orthography/>'),
      XmlError);
});

test('formatXmlForWidth and unwrapXmlTags normalize and wrap long XML attributes cleanly', () => {
  const xml = '<orthography script="Deva">\n  <definitions>\n    <pattern id="long_id" match="KA VIRAMA KHA | GA VIRAMA GHA | CA VIRAMA CHA | JA VIRAMA JHA"/>\n  </definitions>\n</orthography>\n';
  const wrapped = formatXmlForWidth(xml, 48);
  assert.ok(wrapped.includes('\n'));
  const unwrapped = unwrapXmlTags(wrapped);
  assert.ok(unwrapped.includes('id="long_id"'));
});

test('extractOrthographies finds LDML embedded blocks while skipping comments', () => {
  const ldml = [
    '<ldml>',
    '  <!-- <orthography><validation><reject match="GA"/></validation></orthography> -->',
    '  <orthography script="Deva">',
    '    <validation><accept match="KA+"/></validation>',
    '  </orthography>',
    '</ldml>',
  ].join('\n');
  const blocks = extractOrthographies(ldml);
  assert.equal(blocks.length, 1);
  assert.ok(blocks[0].xml.includes('<accept match="KA+"/>'));
  assert.ok(!blocks[0].xml.includes('GA'));

  // Standalone multi-block extraction preserves id/parent/orthId and infers
  // script from parent="Deva" before id="sd" (so Sindhi-Deva infers 'Deva').
  const multi = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <validation><accept match="KA+"/></validation>',
    '</orthography>',
    '<orthography id="sd" parent="Deva">',
    '  <visual><replace match="GA" to="GGA"/></visual>',
    '</orthography>',
  ].join('\n');
  const multiBlocks = extractOrthographies(multi);
  assert.equal(multiBlocks.length, 2);
  assert.equal(multiBlocks[0].orthId, 'Deva');
  assert.equal(multiBlocks[0].script, 'Deva');
  assert.equal(multiBlocks[1].orthId, 'sd');
  assert.equal(multiBlocks[1].parent, 'Deva');
  assert.equal(multiBlocks[1].script, 'Deva');
});

test('parseLgrToOrthography and parseDoNotEmitToOrthography import external tables', () => {
  const lgrXml = [
    '<lgr xmlns="urn:ietf:params:xml:ns:lgr-1.0">',
    '  <data>',
    '    <char cp="0915"/>',
    '    <char cp="0916"/>',
    '  </data>',
    '</lgr>',
  ].join('\n');
  const convertedLgr = parseLgrToOrthography(lgrXml);
  assert.ok(convertedLgr.includes('<orthography id="Deva"'));
  assert.ok(convertedLgr.includes('0915') || convertedLgr.includes('KA'));
  assert.equal(parseOrthographyAst(convertedLgr, {script: 'Deva'}).ok, true);

  const latnLgr = parseLgrToOrthography(
      '<lgr xmlns="urn:ietf:params:xml:ns:lgr-1.0"><data><char cp="00E9"/></data></lgr>');
  assert.ok(latnLgr.includes('<orthography id="Latn"'));
  assert.equal(parseOrthographyAst(latnLgr, {script: 'Latn'}).ok, true);

  const dneEntries = parseDoNotEmitToOrthography('0905 093E ; 0906 ; DoNotEmit # A + SIGN_AA -> AA');
  assert.equal(dneEntries.length, 1);
  assert.deepEqual(dneEntries[0].from, [0x0905, 0x093E]);
  assert.deepEqual(dneEntries[0].to, [0x0906]);
});

test('XmlHelpers comment cleanup, dash escaping, stripping, and tag metadata work cleanly', () => {
  assert.equal(cleanXmlCommentText('<!--  line 1\n  line 2  -->'), 'line 1 line 2');
  assert.equal(unescapeCommentDashes(escapeCommentDashes('a--b-')), 'a--b-');
  assert.equal(XML_COMMENTED_EL_RE.test(' <reject match="KA"/>'), true);
  assert.equal(XML_COMMENTED_EL_RE.test(' <definitions>'), true);

  const sample = [
    '<orthography>',
    '  <definitions>',
    '',
    '    <!-- group note -->',
    '    <!-- <set id="commented" value="[KHA]"/> -->',
    '    <set id="c" value="[KA]"/> <!-- inline note -->',
    '  </definitions>',
    '</orthography>',
  ].join('\n');
  const strippedAll = stripXmlComments(sample);
  assert.ok(!strippedAll.includes('group note'));
  assert.ok(!strippedAll.includes('commented'));
  // A blank line right inside a container tag goes with the comments.
  assert.ok(strippedAll.includes(
      '  <definitions>\n    <set id="c" value="[KA]"/>\n  </definitions>'));
  const keptEls = stripXmlComments(sample, {keepCommentedElements: true});
  assert.ok(keptEls.includes('commented'));

  const meta = parseXmlTagMetaList(sample);
  const setTag = meta.find(t => t.tag === 'set');
  assert.equal(setTag.attrs.id, 'c');
  assert.ok(setTag.ownComment.includes('group note'));
  assert.equal(setTag.inlineComment, 'inline note');
});
