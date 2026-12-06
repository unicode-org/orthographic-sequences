/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

/**
 * Resolves a file relative to __dirname or process.cwd.
 * @param {string} relPath
 * @return {string}
 */
function findFile(relPath) {
  const candidates = [
    path.join(__dirname, relPath),
    path.join(__dirname, '..', relPath),
    path.join(process.cwd(), relPath),
    path.join(process.cwd(), 'demo', relPath),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error(`File not found: ${relPath} (checked ${candidates.join(', ')})`);
}

const Orth = require(findFile('orthography.js'));

// Load app.js into headless sandbox to get __APP_EXPORTS__
const appPath = findFile('app.js');
const appSource = fs.readFileSync(appPath, 'utf8');

const win = {
  location: { href: 'http://localhost:8792/', search: '', hash: '' },
  history: { replaceState: () => {} },
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  addEventListener: () => {},
  Orthography: Orth,
};
const doc = {
  getElementById: () => ({ addEventListener: () => {}, classList: { add: () => {}, remove: () => {} }, style: {}, setAttribute: () => {} }),
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => ({ addEventListener: () => {}, classList: { add: () => {}, remove: () => {} }, style: {}, setAttribute: () => {} }),
  body: { appendChild: () => {} },
  addEventListener: () => {},
};
win.window = win;
win.document = doc;

const sandbox = {
  window: win,
  document: doc,
  Orthography: Orth,
  console: console,
  setTimeout: setTimeout,
  clearTimeout: clearTimeout,
  Date: Date,
  Math: Math,
  btoa: b => Buffer.from(b).toString('base64'),
  atob: b => Buffer.from(b, 'base64').toString('utf8'),
  encodeURIComponent: encodeURIComponent,
  decodeURIComponent: decodeURIComponent,
  URL: URL,
  URLSearchParams: URLSearchParams,
};

vm.runInNewContext(appSource, sandbox);
const App = win.__APP_EXPORTS__;
assert(App, '__APP_EXPORTS__ must be exported on window');

console.log('--- Starting orthography regression tests ---');

// 1. All 11 bundled rulesets
const indexJsonPath = findFile('rulesets/index.json');
const indexJson = JSON.parse(fs.readFileSync(indexJsonPath, 'utf8'));
const rulesets = indexJson.rulesets || [];
assert(rulesets.length >= 11, `Expected at least 11 bundled rulesets, got ${rulesets.length}`);

const compiledMap = new Map();
for (const r of rulesets) {
  const xmlPath = findFile(path.join('rulesets', r.file));
  const xml = fs.readFileSync(xmlPath, 'utf8');
  let chain = [xml];
  if (r.parent) {
    const parentMeta = rulesets.find(x => x.id === r.parent);
    if (parentMeta) {
      const parentXml = fs.readFileSync(findFile(path.join('rulesets', parentMeta.file)), 'utf8');
      chain = [parentXml, xml];
    }
  }
  const loc = (Orth.inferIsoScriptFromHint(r.lang) ? r.lang : r.id);
  const c = Orth.compile(chain, { locale: loc });
  assert(c.ok, `Ruleset ${r.id} failed to compile: ${JSON.stringify(c.errors)}`);
  assert.strictEqual(c.errors.length, 0, `Ruleset ${r.id} had unexpected errors`);
  compiledMap.set(r.id, c.ruleset);
}
console.log(`✓ 1. All ${rulesets.length} bundled rulesets compile cleanly with 0 errors`);

// 2. analyzeDeadRules
const hiDevaRs = compiledMap.get('hi_Deva');
assert(hiDevaRs, 'hi_Deva ruleset must be compiled');
const deadRes = Orth.analyzeDeadRules(hiDevaRs);
assert(deadRes && Array.isArray(deadRes.warnings), 'analyzeDeadRules must return warnings array');
console.log('✓ 2. analyzeDeadRules executed without error');

// 3. detectAndConvertImport
const dneReText = '093E 0947 ; 094B';
const converted = App.detectAndConvertImport(dneReText);
assert(converted && converted.includes('<orthography'), 'detectAndConvertImport should convert DoNotEmit text');
assert(converted.includes('<pattern id="dne_0" match="'), '<pattern> must use match= and be above <visual>');
assert(converted.indexOf('<pattern') < converted.indexOf('<visual>'), '<pattern> must be ABOVE <visual>');
const cDne = Orth.compile(converted);
assert(cDne.ok, `Imported DoNotEmit ruleset failed to compile: ${JSON.stringify(cDne.errors)}`);

// Test backtracking on 4000 lines without semicolons
const badLines = '0915 0916 0917 0918\n'.repeat(4000);
const t0 = Date.now();
const badImport = App.detectAndConvertImport(badLines);
const tElapsed = Date.now() - t0;
assert.strictEqual(badImport, null, 'Bad input without semicolon should return null');
assert(tElapsed < 100, `dneRe took ${tElapsed}ms (expected < 100ms, no catastrophic backtracking)`);

// Test interleaved "ख्ा्\u200Dा"
const dneInterleaved = `
0916 094D 093E; 0916; Indic_Atomic_Consonant
0916 094D 200D 093E; 0916; Indic_Atomic_Consonant
`;
const convInt = App.detectAndConvertImport(dneInterleaved);
assert(convInt, 'interleaved import should succeed');
const cInt = Orth.compile(convInt);
assert(cInt.ok, 'interleaved import must compile cleanly');
const outInt = Orth.normalize(cInt.ruleset, '\u0916\u094D\u093E\u094D\u200D\u093E', 'visual');
assert.strictEqual(outInt.output, '\u0916', 'interleaved sequence must normalize to ख in 1 pass');
console.log('✓ 3. detectAndConvertImport correctly converts DoNotEmit and handles interleaved sequence in 1 pass');

// 4. toLGR RFC 7940 compliance
const corpusStrings =
    JSON.parse(fs.readFileSync(findFile('testdata/test_strings.json'), 'utf8'))
        .map(it => Orth.nfc(Orth.fromCps(
                 it.cps.trim().split(/\s+/).map(h => parseInt(h, 16)))));
/**
 * Parses all code points declared in the `<data>` section of an RFC 7940 LGR.
 * @param {string} xml
 * @return {!Set<number>}
 */
function extractDataCps(xml) {
  const section = xml.slice(xml.indexOf('<data>'), xml.indexOf('</data>'));
  const cps = new Set();
  for (const m of section.matchAll(/first-cp="(\w+)" last-cp="(\w+)"/g)) {
    for (let cp = parseInt(m[1], 16); cp <= parseInt(m[2], 16); cp++) {
      cps.add(cp);
    }
  }
  for (const m of section.matchAll(/<char cp="([^"]+)"/g)) {
    for (const h of m[1].split(' ')) cps.add(parseInt(h, 16));
  }
  return cps;
}
for (const [id, rs] of compiledMap.entries()) {
  const lgrXml = Orth.toLGR(rs, { locale: id });
  assert(lgrXml && typeof lgrXml === 'string', `toLGR should return string for ${id}`);
  assert(!lgrXml.includes('FFFF'), `LGR for ${id} must not contain U+FFFF`);
  assert(!lgrXml.includes('FFFE'), `LGR for ${id} must not contain U+FFFE`);
  // Verify choice elements have >= 2 children
  const choiceMatches = lgrXml.match(/<choice>([\s\S]*?)<\/choice>/g) || [];
  for (const cm of choiceMatches) {
    const children = (cm.match(/<(?:char|range|class|rule)\b/g) || []).length;
    assert(children >= 2, `<choice> in ${id} has < 2 children: ${cm}`);
  }
  // RFC 7940 §8.1 deems a label invalid on any code point outside <data>, so
  // every corpus string that <validation> accepts must lie inside <data>: e.g.
  // बऱ्याच in lgr_Deva, whose ऱ [RRA] is admitted only inside ऱ्य / ऱ्ह.
  // Strings with whitespace are skipped: <data> never lists separators.
  const dataCps = extractDataCps(lgrXml);
  for (const cp of dataCps) {
    const ch = String.fromCodePoint(cp);
    const isCtxJ = cp === 0x200C || cp === 0x200D;
    assert(
        !/\p{Cn}|\p{Z}/u.test(ch) &&
            (isCtxJ || !/[\p{C}\p{Default_Ignorable_Code_Point}]/u.test(ch)) &&
            ch.normalize('NFC') === ch,
        `LGR <data> for ${id} emitted invalid code point ${Orth.uPlus(cp)}`);
  }
  if (!Orth.profileApplies(rs, 'validation')) continue;
  for (const s of corpusStrings) {
    if (/\s/u.test(s) || !Orth.checkWellFormed(rs, s).valid) continue;
    for (const cp of Orth.toCps(s)) {
      assert(
          dataCps.has(cp),
          `LGR <data> for ${id} lacks ${Orth.uPlus(cp)} of accepted "${s}"`);
    }
  }
}
// Verify <repertoire> + <accept> excludes SPACE, controls, non-CONTEXTJ format/
// PUA/ignorable chars, unassigned CPs, and non-NFC CPs while keeping CONTEXTJ
// and multi-CP sequence chars (also above 20,000 CPs).
{
  const cFilter = Orth.compile(
      [`<orthography id="Deva" unicodeVersion="17.0">
          <definitions>
            <set id="repertoire" value="[KA - GA]"/>
            <pattern id="seq" match="RRA VIRAMA YA | KA VIRAMA ZWJ SSA | KA VIRAMA ZWNJ SSA | U+0958 | U+0378 | ZWSP | ALM | U+00AD | U+FEFF | U+E000 | U+0009 | U+0085 | U+00A0 | U+2028"/>
            <pattern id="unit" match="repertoire | seq"/>
            <pattern id="sep" match="SPACE unit"/>
          </definitions>
          <validation>
            <accept match="unit sep*"/>
          </validation>
        </orthography>`],
      { locale: 'und_Deva' });
  assert(cFilter.ok, `Synthetic repertoire filter failed: ${JSON.stringify(cFilter.errors)}`);
  const filterCps = extractDataCps(Orth.toLGR(cFilter.ruleset, { locale: 'und_Deva' }));
  for (const expected of [0x0915, 0x092F, 0x0931, 0x0937, 0x094D, 0x200C, 0x200D]) {
    assert(filterCps.has(expected), `Filtered <data> missing ${Orth.uPlus(expected)}`);
  }
  for (const forbidden of [0x0009, 0x0020, 0x0085, 0x00A0, 0x00AD, 0x0378, 0x061C, 0x0958, 0x200B, 0x2028, 0xE000, 0xFEFF]) {
    assert(!filterCps.has(forbidden), `Filtered <data> leaked ${Orth.uPlus(forbidden)}`);
  }
}
const cLargeRep = Orth.compile(
    [`<orthography id="Deva" unicodeVersion="17.0">
        <definitions>
          <set id="repertoire" value="[U+4E00 - U+9FFF]"/>
          <pattern id="tail" match="SPACE repertoire | U+0378 | U+0958 | ZWSP"/>
        </definitions>
        <validation>
          <accept match="repertoire tail*"/>
        </validation>
      </orthography>`],
    { locale: 'und_Deva' });
assert(cLargeRep.ok, `Large repertoire failed: ${JSON.stringify(cLargeRep.errors)}`);
const largeCps = extractDataCps(Orth.toLGR(cLargeRep.ruleset, { locale: 'und_Deva' }));
assert(largeCps.has(0x4E00), 'Large repertoire must retain U+4E00');
for (const forbidden of [0x0020, 0x0378, 0x0958, 0x200B]) {
  assert(!largeCps.has(forbidden), `Large repertoire <data> leaked ${Orth.uPlus(forbidden)}`);
}
const cEmptyRep = Orth.compile(
    [`<orthography id="Deva" unicodeVersion="17.0">
        <definitions>
          <set id="repertoire" value="[SPACE ZWSP]"/>
        </definitions>
        <validation>
          <accept match="repertoire+"/>
        </validation>
      </orthography>`],
    { locale: 'und_Deva' });
assert(cEmptyRep.ok);
assert.throws(
    () => Orth.toLGR(cEmptyRep.ruleset, { locale: 'und_Deva' }),
    /no valid RFC 7940 code points/);
console.log('✓ 4. toLGR produces RFC 7940 compliant XML (0 FFFF, >= 2 choice children, accepted corpus inside <data>)');

// 5. toICU
for (const [id, rs] of compiledMap.entries()) {
  const icuRules = Orth.toICU(rs);
  assert(typeof icuRules === 'string', `toICU should return string for ${id}`);
}
console.log('✓ 5. toICU succeeds for all bundled rulesets');

// 6. toPynini & buildPyniniNfcLines standalone
for (const [id, rs] of compiledMap.entries()) {
  const pyCode = Orth.toPynini(rs);
  assert(typeof pyCode === 'string', `toPynini should return string for ${id}`);
  const nfcLines = Orth.buildPyniniNfcLines(rs);
  assert(Array.isArray(nfcLines) || (nfcLines && Array.isArray(nfcLines.lines)), `buildPyniniNfcLines should return lines for ${id}`);
}
console.log('✓ 6. toPynini and buildPyniniNfcLines succeed standalone');

// 7. NATIVE_PROSE_RUN_RE
const testNative = s => {
  App.NATIVE_PROSE_RUN_RE.lastIndex = 0;
  return App.NATIVE_PROSE_RUN_RE.test(s);
};
assert.strictEqual(testNative('Hello world'), false, 'ASCII prose should not match');
assert.strictEqual(testNative('<!-- Turn U+0915 into क्ष -->'), true, 'Devanagari char should match');
assert.strictEqual(testNative('a\u0300'), true, 'ASCII letter with combining mark should match');
console.log('✓ 7. NATIVE_PROSE_RUN_RE matches native scripts and combining marks, but not bare ASCII');

// 8. resolveUnicodeCharName and shortCharToken
const kaTok = Orth.shortCharToken(0x0915, 'Deva');
assert.strictEqual(kaTok, 'KA', '0x0915 in Deva is KA');
const kaCp = Orth.resolveUnicodeCharName('KA', 'Deva');
assert.strictEqual(kaCp, 0x0915, 'KA in Deva resolves to 0x0915');
assert.strictEqual(Orth.resolveUnicodeCharName('COMBINING_LATIN_SMALL_LETTER_A', 'Latn'), 0x0363);
assert.strictEqual(Orth.resolveUnicodeCharName(Orth.shortCharToken(0x0FB0, 'Tibt'), 'Tibt'), 0x0FB0);
assert.strictEqual(Orth.resolveUnicodeCharName(Orth.shortCharToken(0x0FB8, 'Tibt'), 'Tibt'), 0x0FB8);
console.log('✓ 8. resolveUnicodeCharName and shortCharToken roundtrip correctly');

// 9. inferIsoScriptFromHint
assert.strictEqual(Orth.inferIsoScriptFromHint('hi-u-nu-latn'), 'Deva');
assert.strictEqual(Orth.inferIsoScriptFromHint('ur-u-nu-latn'), 'Arab');
assert.strictEqual(Orth.inferIsoScriptFromHint('fa-u-nu-latn'), 'Arab');
assert.strictEqual(Orth.inferIsoScriptFromHint('ce-u-nu-latn'), 'Cyrl');
assert.strictEqual(Orth.inferIsoScriptFromHint('und_IN'), 'Deva');
assert.strictEqual(Orth.inferIsoScriptFromHint('und_419'), 'Latn');
assert.strictEqual(Orth.inferIsoScriptFromHint('und_ZZ'), null);
console.log('✓ 9. inferIsoScriptFromHint strips extensions and resolves CLDR subtags');

// 10. checkVisualStability
const stab = Orth.checkVisualStability(hiDevaRs);
assert(stab && typeof stab.stable === 'boolean', 'checkVisualStability should return result with stable property');
console.log('✓ 10. checkVisualStability runs successfully');

// 11. fuzzIdempotence
const fuzz = Orth.fuzzIdempotence(hiDevaRs, 'visual', 50);
assert(fuzz && typeof fuzz.idempotent === 'boolean', 'fuzzIdempotence should return result with idempotent property');
console.log('✓ 11. fuzzIdempotence runs successfully');

// 12. extractOrthographies
const ext1 = Orth.extractOrthographies('<!-- <alias source="evil"/> -->');
assert.strictEqual(ext1.length, 0, 'Commented alias should return 0 orthographies');
const ext2 = Orth.extractOrthographies('<ldml><identity><language type="hi"/></identity><alias source="und_Deva"/></ldml>');
assert(ext2.length > 0, 'Root alias in LDML should be extracted');
assert(ext2[0].locale === 'hi' || ext2[0].locale === 'orthography_1');
assert(ext2[0].aliasSource === 'und_Deva' || (ext2[0].xml && ext2[0].xml.includes('und_Deva')));
console.log('✓ 12. extractOrthographies ignores comments and handles aliases');

// 13. Search and filter
assert.strictEqual(App.matchesSearchFilter('\u0915', 'U'), false, '"U" query should not match U+0915');
assert.strictEqual(App.matchesSearchFilter('\u0915', 'U+0915'), true, 'U+0915 query should match U+0915');
assert.strictEqual(App.matchesSearchFilter('\u0915\u0917', 'KA U'), false, '"KA U" query should not match');
assert.strictEqual(App.matchesSearchFilter('\u0915\u0917', 'U+0915 U+0917'), true, 'Multi-U+ query should match');
console.log('✓ 13. Search filter matches U+XXXX correctly without bare U false positives');

// 14. Comment reattachment
const origXml = '<orthography id="Deva" unicodeVersion="17.0"><definitions>\n  <!-- Set 1 -->\n  <set id="k" value="[KA]"/>\n</definitions>\n<visual>\n  <!-- Rule 1 -->\n  <replace match="k" to="GA"/>\n</visual></orthography>';
const editedXml = '<orthography id="Deva" unicodeVersion="17.0"><definitions>\n  <set id="k" value="[KA]"/>\n</definitions>\n<visual>\n  <replace match="k" to="GA"/>\n</visual></orthography>';
const reattached = App.reattachBackingXmlComments(editedXml, origXml);
assert(reattached.includes('<!-- Set 1 -->'), 'reattachBackingXmlComments should restore <definitions> comments');
assert(reattached.includes('<!-- Rule 1 -->'), 'reattachBackingXmlComments should restore comments');
console.log('✓ 14. reattachBackingXmlComments preserves comments across clean edits');

// 15. <definitions> enforcement, legacy migration, file-order <keep> in
// <validation> & <visual>, and per-stage <keep> clearing across inheritance
const looseSetRes = Orth.parseOrthography(
    '<orthography id="Deva" unicodeVersion="17.0"><set id="c" value="[KA]"/></orthography>',
    {locale: 'und_Deva'});
assert.strictEqual(looseSetRes.ok, false, 'Loose <set> outside <definitions> must fail');
assert(
    looseSetRes.errors.some(e => e.message.includes('<definitions>')),
    'Diagnostic must mention <definitions>');

const migratedLegacy = App.migrateLegacyOrthographyXml(
    '<orthography>\n  <!-- Header -->\n\n  <!-- Cons -->\n  <set id="c" value="[KA]"/>\n  <validation>\n    <reject before="RA" match="c"/>\n  </validation>\n</orthography>');
assert(migratedLegacy.includes('<definitions>'), 'Legacy migration must wrap <definitions>');
assert(migratedLegacy.includes('lookbehind="RA"'), 'Legacy migration must rename before= on <reject>');
const migComp = Orth.compile([migratedLegacy], {locale: 'und_Deva'});
assert(migComp.ok, `Migrated XML must compile: ${JSON.stringify(migComp.errors)}`);

// 4-rule cascade: reject 1 -> keep 2 -> reject 3 -> wider reject 4 (focal-span containment)
const cascadeComp = Orth.compile(
    [`<orthography id="Latn" unicodeVersion="17.0">
        <definitions>
          <set id="l" value="[SMALL_LETTER_A - SMALL_LETTER_Z]"/>
        </definitions>
        <validation>
          <reject lookbehind="SMALL_LETTER_U" match="SMALL_LETTER_P" lookahead="SMALL_LETTER_A"/>
          <keep lookbehind="SMALL_LETTER_P" match="SMALL_LETTER_A SMALL_LETTER_X" lookahead="SMALL_LETTER_B"/>
          <reject match="SMALL_LETTER_X"/>
          <reject match="SMALL_LETTER_A SMALL_LETTER_X SMALL_LETTER_B SMALL_LETTER_C"/>
          <accept match="l+"/>
        </validation>
      </orthography>`],
    {locale: 'und_Latn'});
assert(cascadeComp.ok, `Cascade failed: ${JSON.stringify(cascadeComp.errors)}`);
assert.strictEqual(Orth.checkWellFormed(cascadeComp.ruleset, 'upaxb').valid, false, 'keep must not shield earlier reject');
assert.strictEqual(Orth.checkWellFormed(cascadeComp.ruleset, 'kpaxb').valid, true, 'keep [ax] must shield later reject [x]');
assert.strictEqual(Orth.checkWellFormed(cascadeComp.ruleset, 'kpxb').valid, false, 'unshielded [x] must be refused');
assert.strictEqual(Orth.checkWellFormed(cascadeComp.ruleset, 'kpaxbc').valid, false, 'keep [ax] must NOT shield wider [axbc]');

// Parent <keep> protection clears across every parent-to-child stage transition
const stageParent = `<orthography id="Deva" unicodeVersion="17.0">
  <definitions><set id="c" value="[KA KHA GA]"/></definitions>
  <validation>
    <keep match="KA"/>
    <reject match="[KA KHA]"/>
    <accept match="c+"/>
  </validation>
  <visual>
    <keep match="KA"/>
    <replace match="[KA KHA]" to="GA"/>
  </visual>
</orthography>`;
const stageChild = `<orthography id="hi" parent="Deva">
  <validation>
    <keep match="GA"/>
    <reject match="[KA GA]"/>
  </validation>
  <visual>
    <replace match="KA" to="KHA"/>
  </visual>
</orthography>`;
const stageGrandchild = `<orthography id="mr" parent="hi">
  <validation>
    <reject match="GA"/>
  </validation>
</orthography>`;
const pOnly = Orth.compile([stageParent], {locale: 'und_Deva', includeDoNotEmit: false});
const pcMerged = Orth.compile([stageParent, stageChild], {locale: 'hi_Deva', includeDoNotEmit: false});
const pgcMerged = Orth.compile([stageParent, stageChild, stageGrandchild], {locale: 'mr_Deva', includeDoNotEmit: false});
assert(pOnly.ok && pcMerged.ok && pgcMerged.ok);
assert.strictEqual(pcMerged.ruleset.wf[pcMerged.ruleset.wf.length - 1].tag, 'accept', 'Child <reject> splices before <accept>');
assert.strictEqual(Orth.checkWellFormed(pOnly.ruleset, '\u0915').valid, true, 'Parent keeps KA');
assert.strictEqual(Orth.checkWellFormed(pcMerged.ruleset, '\u0915').valid, false, 'Child stage <reject> is not shielded by parent <keep>');
assert.strictEqual(Orth.checkWellFormed(pcMerged.ruleset, '\u0917').valid, true, 'Child stage <keep> shields GA in child');
assert.strictEqual(Orth.checkWellFormed(pgcMerged.ruleset, '\u0917').valid, false, 'Grandchild stage clears child <keep>');
assert(Orth.checkSubset(pOnly.ruleset, pcMerged.ruleset, 'validation').isSubset, 'DFA prover respects per-stage <keep> clearing');
assert.strictEqual(Orth.checkSubset(pcMerged.ruleset, pOnly.ruleset, 'validation').isSubset, false, 'DFA prover rejects KA in child stage');
assert.strictEqual(Orth.normalize(pOnly.ruleset, '\u0915', 'visual').output, '\u0915', 'Parent visual keeps KA');
assert.strictEqual(Orth.normalize(pcMerged.ruleset, '\u0915', 'visual').output, '\u0916', 'Child visual stage replaces KA -> KHA after parent <keep> clears');
const multiKeepNorm = Orth.compile([`<orthography id="Deva" unicodeVersion="17.0">
  <visual>
    <keep match="KA ZWJ"/>
    <replace match="ZWJ"/>
    <keep match="KHA ZWNJ"/>
    <replace match="[ZWJ ZWNJ]"/>
  </visual>
</orthography>`], {locale: 'und_Deva', includeDoNotEmit: false});
assert.strictEqual(
    Orth.normalize(multiKeepNorm.ruleset, '\u0915\u200D\u0916\u200C', 'visual').output,
    '\u0915\u200D\u0916\u200C',
    'Interleaved <keep>s recompute protected offsets even when an intermediate <replace> is a no-op');
assert(Orth.toICU(pcMerged.ruleset).length > 0 && Orth.toPynini(pcMerged.ruleset).length > 0 && Orth.toLGR(pcMerged.ruleset, {locale: 'hi_Deva'}).includes('<lgr'));
console.log('✓ 15. <definitions>, file-order <keep> span containment, and per-stage inheritance clearing verified');

// 16. Profile rules disallow id= (anonymous & append-only) and inherited <accept> intersects
for (const [blk, rule] of [
  ['validation', '<reject id="bad" match="KA"/>'],
  ['validation', '<accept id="bad" match="KA"/>'],
  ['validation', '<keep id="bad" match="KA"/>'],
  ['visual', '<keep id="bad" match="KA"/>'],
  ['visual', '<replace id="bad" match="KA" to="KHA"/>'],
]) {
  const res = Orth.parseOrthography(
      `<orthography id="Deva" unicodeVersion="17.0"><${blk}>${rule}</${blk}></orthography>`,
      {locale: 'und_Deva'});
  assert.strictEqual(res.ok, false, `Profile rule with id= must fail: ${rule}`);
  assert(
      res.errors.some(
          e => e.message.includes('only allowed on <char>, <set>, and <pattern>')),
      `Expected helpful id= diagnostic for ${rule}, got ${JSON.stringify(res.errors)}`);
}
const accParent = `<orthography id="Deva" unicodeVersion="17.0">
  <definitions>
    <set id="c" value="[KA KHA]"/>
    <pattern id="w" match="c+"/>
  </definitions>
  <validation>
    <accept match="w | w SPACE w"/>
  </validation>
</orthography>`;
const accChild = `<orthography id="hi" parent="Deva">
  <validation>
    <accept match="w"/>
  </validation>
</orthography>`;
const accP = Orth.compile([accParent], {locale: 'und_Deva', includeDoNotEmit: false});
const accPC = Orth.compile([accParent, accChild], {locale: 'hi_Deva', includeDoNotEmit: false});
assert(accP.ok && accPC.ok, `Inherited <accept> must compile: ${JSON.stringify(accPC.errors)}`);
assert.strictEqual(Orth.checkWellFormed(accP.ruleset, '\u0915 \u0916').valid, true);
assert.strictEqual(Orth.checkWellFormed(accPC.ruleset, '\u0915 \u0916').valid, false, 'Child <accept> intersects with parent <accept>');
assert.strictEqual(Orth.checkWellFormed(accPC.ruleset, '\u0915').valid, true);
assert(Orth.checkSubset(accP.ruleset, accPC.ruleset, 'validation').isSubset, 'Intersected child <accept> is a subset of parent');
assert(Orth.toPynini(accPC.ruleset).includes('pynini.intersect'), 'toPynini must intersect inherited <accept>s');
assert(Orth.toICU(accPC.ruleset).includes('all ACCEPT regexes must match'), 'toICU must document all-ACCEPT intersection');
assert(Orth.toLGR(accPC.ruleset, {locale: 'hi_Deva'}).includes('<lgr'), 'toLGR must lower intersected <accept>s');
console.log('✓ 16. Anonymous append-only profile rules (no id=) and inherited <accept> intersection verified');

// 17. Validation child-subset invariant L(child) ⊆ L(parent) across all bundled child locales
const undDevaRs = compiledMap.get('und_Deva');
assert(undDevaRs, 'und_Deva ruleset must be compiled');
let bundledChildCount = 0;
for (const r of rulesets) {
  if (!r.parent) continue;
  const parentRs = compiledMap.get(r.parent);
  const childRs = compiledMap.get(r.id);
  assert(parentRs && childRs, `Missing compiled parent/child for ${r.id}`);
  const sub = Orth.checkSubset(parentRs, childRs, 'validation');
  assert.strictEqual(
      sub.isSubset, true,
      `Bundled child ${r.id} violated L(child) ⊆ L(${r.parent}): admits ${sub.counterexample}`);
  assert.strictEqual(
      sub.proven, true,
      `Bundled child ${r.id} subset check vs ${r.parent} must be exact DFA-proven`);
  bundledChildCount++;
}
assert(bundledChildCount >= 4, `Expected at least 4 bundled child locales, got ${bundledChildCount}`);
// sd_Deva extends <visual>-only joiner_host while strictly narrowing <validation> (L(sd_Deva) ⊂ L(und_Deva)).
const sdDevaRs = compiledMap.get('sd_Deva');
const sdStrict = Orth.checkSubset(sdDevaRs, undDevaRs, 'validation');
assert.strictEqual(sdStrict.isSubset, false, 'sd_Deva must strictly narrow und_Deva in <validation>');
// Widening <definitions> patterns used by <validation> must fail checkSubset with a counterexample.
const undDevaXml = fs.readFileSync(findFile('rulesets/und_Deva.CLDR.xml'), 'utf8');
const hiDevaXml = fs.readFileSync(findFile('rulesets/hi_Deva.CLDR.xml'), 'utf8');
for (const [label, mutatedChildXml] of [
  ['widened consonant', hiDevaXml.replace('value="consonant - [MARWARI_DDA - BBA]"', 'value="consonant | [U+0900]"')],
  ['widened excess_cluster_viramas', hiDevaXml.replace(
      'match="cluster_onset cluster_onset cluster_onset dead_consonant"',
      'match="cluster_onset cluster_onset cluster_onset cluster_onset cluster_onset dead_consonant"')],
  ['widened contrastive_half_base', hiDevaXml.replace(
      '</definitions>',
      '  <pattern id="contrastive_half_base" match="contrastive_half_base | KHA"/>\n  </definitions>')],
]) {
  const mutComp = Orth.compile([undDevaXml, mutatedChildXml], {locale: 'hi_Deva'});
  assert(mutComp.ok, `Mutation "${label}" must compile: ${JSON.stringify(mutComp.errors)}`);
  const mutSub = Orth.checkSubset(undDevaRs, mutComp.ruleset, 'validation');
  assert.strictEqual(mutSub.isSubset, false, `Mutation "${label}" must fail L(child) ⊆ L(parent)`);
  assert.strictEqual(mutSub.proven, true, `Mutation "${label}" must produce a proven counterexample`);
  assert(mutSub.counterexample && mutSub.counterexample.length > 0, `Mutation "${label}" must include a witness`);
}
console.log(`✓ 17. Validation child-subset invariant L(child) ⊆ L(parent) proven for all ${bundledChildCount} bundled child locales and catches widening overrides`);

// 18. Curated diagnostic corpus uniqueness & multi-source overlap semantics
const rawCorpus = JSON.parse(fs.readFileSync(findFile('testdata/test_strings.json'), 'utf8'));
const normCorpus = rawCorpus.map(App.normalizeTestItem).filter(Boolean);
assert.strictEqual(normCorpus.length, rawCorpus.length, 'Every test_strings.json entry must normalize cleanly');
const dedupedCorpus = App.dedupeTestItems(normCorpus);
assert.strictEqual(dedupedCorpus.length, normCorpus.length, 'test_strings.json must contain only unique strings');
const uniqueIds = new Set(dedupedCorpus.map(x => x.id));
assert.strictEqual(uniqueIds.size, dedupedCorpus.length, 'test_strings.json IDs must be unique');
assert(dedupedCorpus.length >= 218, `Expected at least 218 curated diagnostic strings, got ${dedupedCorpus.length}`);
assert(dedupedCorpus.some(x => x.id === 'nepali_garyo_eyelash'),
    'Curated corpus must include Nepali R5a eyelash-RA diagnostic string (nepali_garyo_eyelash)');
// Verify runtime dedupeTestItems merges overlapping sources/categories when given duplicate entries.
const mergedSynth = App.dedupeTestItems([
  App.normalizeTestItem({id: 'a', text: 'क', source: 'Set A', category: 'Cat A'}, 0),
  App.normalizeTestItem({id: 'b', text: 'क', source: 'Set B', category: 'Cat B'}, 1),
]);
assert.strictEqual(mergedSynth.length, 1, 'dedupeTestItems must emit one row per unique string');
assert.deepStrictEqual(Array.from(mergedSynth[0].sources), ['Set A', 'Set B']);
assert.deepStrictEqual(Array.from(mergedSynth[0].categories), ['Cat A', 'Cat B']);
console.log(`✓ 18. Corpus uniqueness & multi-source overlap verified (${dedupedCorpus.length} curated diagnostic strings)`);

// 19. Explicit <orthography id/parent/unicodeVersion> (decoupled from filename) and <char> aliases (Tibetan, Sinhala, Devanagari out-of-block)
assert.strictEqual(undDevaRs.id, 'Deva', 'und_Deva.CLDR.xml must expose id="Deva"');
assert.strictEqual(undDevaRs.parent, null, 'und_Deva.CLDR.xml root has no parent');
assert.strictEqual(undDevaRs.unicodeVersion, '17.0', 'und_Deva.CLDR.xml must pin unicodeVersion="17.0"');
const hiDevaComp = Orth.compile([undDevaXml, hiDevaXml], {includeDoNotEmit: true});
assert(hiDevaComp.ok, `hi_Deva must compile with id/parent: ${JSON.stringify(hiDevaComp.errors)}`);
assert.strictEqual(hiDevaComp.ruleset.id, 'hi');
assert.strictEqual(hiDevaComp.ruleset.parent, 'Deva');
assert.strictEqual(hiDevaComp.ruleset.unicodeVersion, '17.0', 'Child inherits root unicodeVersion');
assert(Orth.toDoNotEmit(hiDevaComp.ruleset).text.includes('Unicode 17.0'), 'DoNotEmit header shows pinned Unicode version');
assert(Orth.toLGR(hiDevaComp.ruleset, {locale: 'hi_Deva'}).includes('<unicode-version>17.0.0</unicode-version>'), 'LGR header shows pinned Unicode version');

// Tibetan <char> aliases (འ [U+0F60] "TIBETAN LETTER -A" & ◌ྰ [U+0FB0]) + Sinhala + out-of-block ʼ [U+02BC]
const tibetXml = `<orthography id="Tibt" unicodeVersion="17.0">
  <definitions>
    <char id="AA_CHUNG" value="U+0F60"/>
    <char id="SUB_AA_CHUNG" value="U+0FB0"/>
    <char id="UNUSED_TIB" value="U+0F68"/>
    <set id="base" value="[KA - GA AA_CHUNG]"/>
    <set id="tibt_char" value="base | SUB_AA_CHUNG"/>
  </definitions>
  <validation>
    <accept match="tibt_char+"/>
  </validation>
  <visual>
    <replace match="AA_CHUNG SUB_AA_CHUNG" to="AA_CHUNG"/>
  </visual>
</orthography>`;
const tibComp = Orth.compile([tibetXml], {includeDoNotEmit: false});
assert(tibComp.ok, `Tibetan <char> ruleset must compile: ${JSON.stringify(tibComp.errors)}`);
assert.strictEqual(Orth.checkWellFormed(tibComp.ruleset, '\u0F40\u0F60\u0FB0').valid, true);
assert.strictEqual(Orth.normalize(tibComp.ruleset, '\u0F60\u0FB0', 'visual').output, '\u0F60');
const tibUnused = Orth.findUnusedDeclarations(tibComp.ruleset);
assert.deepStrictEqual(tibUnused.unused.map(u => u.id), ['UNUSED_TIB'], 'Only UNUSED_TIB should be flagged unused');
assert(Orth.toICU(tibComp.ruleset).includes('id="Tibt"'), 'ICU banner includes id');
assert(Orth.toPynini(tibComp.ruleset).includes('unicodeVersion="17.0"'), 'Pynini banner includes unicodeVersion');
assert(Orth.toLGR(tibComp.ruleset).includes('<unicode-version>17.0.0</unicode-version>'), 'LGR compiles with Tibetan <char>');
assert.strictEqual(Orth.analyzeDeadRules(tibComp.ruleset).warnings.length, 0, 'No false dead-rule warnings on Tibetan <char>');

const sinhalaXml = `<orthography id="Sinh" unicodeVersion="17.0">
  <definitions>
    <char id="MY_KA" value="ALPAPRAANA_KAYANNA"/>
    <char id="JHA" value="MAHAAPRAANA_JAYANNA"/>
    <char id="MY_JHA2" value="U+0DA3"/>
    <char id="VIRAMA" value="AL_LAKUNA"/>
    <char id="TONE_APOSTROPHE" value="U+02BC"/>
    <set id="ok" value="[MY_KA JHA MY_JHA2 VIRAMA TONE_APOSTROPHE]"/>
  </definitions>
  <validation>
    <accept match="ok+"/>
  </validation>
  <visual>
    <replace match="VIRAMA VIRAMA" to="VIRAMA"/>
  </visual>
</orthography>`;
const sinComp = Orth.compile([sinhalaXml], {includeDoNotEmit: false});
assert(sinComp.ok, `Sinhala + out-of-block <char> ruleset must compile: ${JSON.stringify(sinComp.errors)}`);
assert.strictEqual(sinComp.ruleset.charAliases.get('JHA'), 0x0DA3);
assert.strictEqual(sinComp.ruleset.charAliases.get('MY_JHA2'), 0x0DA3);
assert.strictEqual(Orth.checkWellFormed(sinComp.ruleset, '\u0D9A\u0DA3\u0DCA\u02BC').valid, true);
assert.strictEqual(Orth.normalize(sinComp.ruleset, '\u0D9A\u0DCA\u0DCA', 'visual').output, '\u0D9A\u0DCA');
console.log('✓ 19. Explicit id/parent/unicodeVersion and <char> aliases (Tibetan, Sinhala, U+02BC) verified across engine & backends');

// 20. Orth.setDiff, formatBriefSetGlyphs >12-char truncation, migrateLegacyOrthographyXml, and permalink f:10 Tibt + bo batch parent resolution
assert.deepStrictEqual(
    Orth.setDiff([[0x0915, 0x091A]], [[0x0917, 0x0918]]),
    [[0x0915, 0x0916], [0x0919, 0x091A]],
    'Orth.setDiff must be exported and compute interval set difference');
// sat_Deva narrows und_Deva's independent_vowel by more than 12 characters, so
// the inspector summary must show the first 12 glyphs followed by an ellipsis
// (it used to return '' for any delta larger than maxCount).
const satVowels = compiledMap.get('sat_Deva').classes.get('independent_vowel');
const undVowels = undDevaRs.classes.get('independent_vowel');
const satSubtracted = Orth.setDiff(undVowels, satVowels);
assert(Orth.setSize(satSubtracted) > 12, 'sat_Deva should subtract >12 independent vowels from und_Deva');
const briefTruncated = App.formatBriefSetGlyphs(satSubtracted, 12, 'Deva');
assert(briefTruncated.endsWith(' …'), `formatBriefSetGlyphs should truncate >12 chars with ellipsis, got: ${briefTruncated}`);
assert.strictEqual(briefTruncated.split(' ').length, 13, `formatBriefSetGlyphs should list exactly 12 glyphs before the ellipsis, got: ${briefTruncated}`);
assert.strictEqual(App.formatBriefSetGlyphs([[0x0915, 0x0917]], 12, 'Deva'), 'क ख ग', 'Sets within maxCount are listed in full without an ellipsis');
assert.strictEqual(App.formatBriefSetGlyphs([], 12, 'Deva'), '', 'Empty sets format as an empty string');

// migrateLegacyOrthographyXml: v9 XML with injectMissingMeta, comment skipping, multi-block /g, child defaults, and strict default preservation
const bareModern = '<orthography>\n  <definitions><set id="c" value="[KA]"/></definitions>\n</orthography>';
assert.strictEqual(
    App.migrateLegacyOrthographyXml(bareModern), bareModern,
    'Modern bare <orthography> without injectMissingMeta must stay untouched so schema validation catches missing id/unicodeVersion');
const v9WithComment = '<!-- <orthography/> -->\n<orthography>\n  <definitions><set id="c" value="[KA]"/></definitions>\n</orthography>\n<orthography>\n  <definitions><set id="d" value="[KHA]"/></definitions>\n</orthography>';
const migratedV9 = App.migrateLegacyOrthographyXml(v9WithComment, {injectMissingMeta: true});
assert(migratedV9.startsWith('<!-- <orthography/> -->'), 'XML comment <orthography/> must not be mutated');
assert.strictEqual((migratedV9.match(/<orthography id="Deva" unicodeVersion="17\.0">/g) || []).length, 2, 'All bare <orthography> tags outside comments must be upgraded');
const childMigrated = App.migrateLegacyOrthographyXml(bareModern, {injectMissingMeta: true, defaultId: 'hi', defaultParent: 'Deva'});
assert(childMigrated.includes('<orthography id="hi" parent="Deva">'), `Child legacy edit must get id/parent, got: ${childMigrated}`);
assert(!childMigrated.includes('unicodeVersion='), 'Child legacy edit must not get unicodeVersion');

// Permalink f:10 Tibt + bo reload (items lack pre-parsed orthId/parent)
const tibetBatch = [
  {id: 'url:Tibt', locale: 'Tibt', xml: tibetXml},
  {id: 'url:bo', locale: 'bo', xml: '<orthography id="bo" parent="Tibt"><visual><replace match="AA_CHUNG" to="KA"/></visual></orthography>'},
];
const tibRoots = App.buildBatchRootMap(tibetBatch);
assert.strictEqual(App.resolveBatchParentId(tibetBatch[0], tibRoots), null, 'Tibt root must resolve parent=null');
assert.strictEqual(App.resolveBatchParentId(tibetBatch[1], tibRoots), 'url:Tibt', 'bo child must resolve parent=url:Tibt via XML fallback');
console.log('✓ 20. Orth.setDiff, formatBriefSetGlyphs truncation, legacy migration, and f:10 Tibt+bo batch parent resolution verified');

// 21. J4 [sc=..., gc=..., jt=...] UI inspector, J5a standalone migration (no <ldml>), and J5b chain-based id uniqueness
const propXml = '<orthography id="Cyrl" unicodeVersion="17.0"><definitions><set id="cl" value="[sc=Cyrl, gc=Ll] - SMALL_LETTER_PALOCHKA"/></definitions></orthography>';
const propBrIdx = propXml.indexOf('[sc=');
const propInfo = App.resolvePropSetInfoAtOffset(propXml, propBrIdx + 3, 'und_Deva');
assert(propInfo && propInfo.body.includes('Cyrillic') && propInfo.body.includes('Lowercase_Letter'), `Expected J4 inspector card, got: ${JSON.stringify(propInfo)}`);
assert(propInfo.charsHtml && propInfo.charsHtml.includes('set-char-chip'), 'J4 inspector must render character chips');
const legacyBraceProp = '<orthography id="Cyrl" unicodeVersion="17.0"><definitions><set id="cl" value="{sc=Cyrl,gc=Ll} - SMALL_LETTER_PALOCHKA"/></definitions></orthography>';
const migratedProp = App.migrateLegacyOrthographyXml(legacyBraceProp);
assert(migratedProp.includes('[sc=Cyrl,gc=Ll]'), `Legacy brace property set must migrate to square brackets, got: ${migratedProp}`);

const bareArabLegacy = '<!-- Arab test -->\n<orthography><visual><replace match="NOON_GHUNNA" to="NOON"/></visual></orthography>';
const migratedArab = App.migrateLegacyOrthographyXml(bareArabLegacy, {injectMissingMeta: true});
assert(!migratedArab.includes('<ldml'), `J5a legacy migration must remain standalone <orthography>, got: ${migratedArab}`);
assert(migratedArab.includes('<orthography id="Arab" unicodeVersion="17.0">'), `Expected standalone root attributes, got: ${migratedArab}`);

const multiScriptBatch = [
  {id: 'url:Deva', locale: 'Deva', orthId: 'Deva', parent: '', script: 'Deva', xml: '<orthography id="Deva" unicodeVersion="17.0"/>'},
  {id: 'url:sd_Deva', locale: 'sd', orthId: 'sd', parent: 'Deva', script: 'Deva', xml: '<orthography id="sd" parent="Deva"/>'},
  {id: 'url:Arab', locale: 'Arab', orthId: 'Arab', parent: '', script: 'Arab', xml: '<orthography id="Arab" unicodeVersion="17.0"/>'},
  {id: 'url:sd_Arab', locale: 'sd', orthId: 'sd', parent: 'Arab', script: 'Arab', xml: '<orthography id="sd" parent="Arab"/>'},
  {id: 'url:kutch_Deva', locale: 'kutch', orthId: 'kutch', parent: 'sd', script: 'Deva', xml: '<orthography id="kutch" parent="sd"/>'},
];
const msRoots = App.buildBatchRootMap(multiScriptBatch);
assert.strictEqual(App.resolveBatchParentId(multiScriptBatch[1], msRoots), 'url:Deva');
assert.strictEqual(App.resolveBatchParentId(multiScriptBatch[3], msRoots), 'url:Arab');
assert.strictEqual(App.resolveBatchParentId(multiScriptBatch[4], msRoots), 'url:sd_Deva', 'Deva grandchild of sd must resolve to sd_Deva, not sd_Arab');
assert.strictEqual(Orth.inheritanceChainKey(multiScriptBatch[1], p => multiScriptBatch.find(x => x.orthId === p && x.script === 'Deva')), 'Deva/sd');
assert.strictEqual(Orth.inheritanceChainKey(multiScriptBatch[3], p => multiScriptBatch.find(x => x.orthId === p && x.script === 'Arab')), 'Arab/sd');
console.log('✓ 21. J4 property inspector, J5a standalone migration, and J5b inheritance-chain uniqueness verified');

// 22. <skeleton> profile (Nepali R5a गर्‍यो vs Marathi R5 ऱ्य, L(ne_Deva) ⊆ L(und_Deva), Visual_und(S) == S)
{
  const garyoR5a = '\u0917\u0930\u094D\u200D\u092F\u094B'; // गर्‍यो
  const garyoR5 = '\u0917\u0931\u094D\u092F\u094B';        // गऱ्यो
  const mrRs = compiledMap.get('mr_Deva');
  const sdRs = compiledMap.get('sd_Deva');
  const satRs = compiledMap.get('sat_Deva');
  assert.strictEqual(Orth.checkWellFormed(undDevaRs, garyoR5a).valid, true, 'und_Deva must accept Nepali R5a गर्‍यो');
  assert.strictEqual(Orth.checkWellFormed(undDevaRs, '\u0930\u094D\u200D\u0905').valid, false, 'und_Deva must still reject र्‍अ before vowel');
  assert.strictEqual(Orth.normalize(undDevaRs, garyoR5a, 'visual').output, garyoR5a, 'und_Deva <visual> must keep valid Nepali गर्‍यो unchanged');
  assert.strictEqual(Orth.normalize(undDevaRs, garyoR5a, 'reading').output, garyoR5a, 'und_Deva <reading> must not run <skeleton>');
  assert.strictEqual(Orth.normalize(undDevaRs, garyoR5a, 'skeleton').output, garyoR5, 'und_Deva <skeleton> must fold गर्‍यो → गऱ्यो');
  assert.strictEqual(Orth.normalize(undDevaRs, garyoR5, 'skeleton').output, garyoR5, 'und_Deva <skeleton> must preserve गऱ्यो');
  assert.strictEqual(Orth.normalize(undDevaRs, '\u0916\u094D\u200D\u093E', 'skeleton').output, '\u0916', '<skeleton> must inherit <visual> repairs');
  assert.strictEqual(Orth.checkWellFormed(hiDevaRs, garyoR5a).valid, false, 'hi_Deva must reject legacy र्‍य');
  assert.strictEqual(Orth.checkWellFormed(mrRs, garyoR5a).valid, false, 'mr_Deva must reject legacy र्‍य');
  assert.strictEqual(Orth.normalize(hiDevaRs, garyoR5a, 'visual').output, garyoR5, 'hi_Deva <visual> must repair गर्‍यो → गऱ्यो');
  assert.strictEqual(Orth.normalize(mrRs, garyoR5a, 'visual').output, garyoR5, 'mr_Deva <visual> must repair गर्‍यो → गऱ्यो');
  assert.strictEqual(Orth.normalize(hiDevaRs, 'गङ्गा', 'skeleton').output, 'गङ्गा', 'hi_Deva <skeleton> must not run <reading>');
  assert.strictEqual(Orth.normalize(hiDevaRs, 'ज़रूरत', 'skeleton').output, 'ज़रूरत', 'hi_Deva <skeleton> must not run <matching>');
  for (const [label, rs] of [['und_Deva', undDevaRs], ['hi_Deva', hiDevaRs], ['mr_Deva', mrRs], ['sd_Deva', sdRs], ['sat_Deva', satRs]]) {
    const stab = Orth.checkVisualStability(rs);
    assert.strictEqual(stab.stable, true, `${label} must satisfy Visual(S) == S (counterexample: ${stab.counterexample})`);
    const skFuzz = Orth.fuzzIdempotence(rs, 'skeleton', 80);
    assert.strictEqual(skFuzz.idempotent, true, `${label} skeleton must be idempotent`);
    const dead = Orth.analyzeDeadRules(rs);
    assert.strictEqual(dead.warnings.length, 0, `${label} must have 0 dead-rule warnings, got: ${JSON.stringify(dead.warnings)}`);
  }
  for (const [label, childRs] of [['hi_Deva', hiDevaRs], ['mr_Deva', mrRs], ['sd_Deva', sdRs], ['sat_Deva', satRs]]) {
    assert.strictEqual(Orth.checkSubset(undDevaRs, childRs, 'validation').isSubset, true, `L(${label}) ⊆ L(und_Deva) must hold`);
  }
  const undXml = fs.readFileSync(findFile('rulesets/und_Deva.CLDR.xml'), 'utf8');
  const neComp = Orth.compile([undXml, '<orthography id="ne" parent="Deva"/>'], {locale: 'ne_Deva'});
  assert(neComp.ok, 'Nepali child ne_Deva must compile');
  assert.strictEqual(Orth.checkSubset(undDevaRs, neComp.ruleset, 'validation').isSubset, true, 'L(ne_Deva) ⊆ L(und_Deva)');
  assert.strictEqual(Orth.checkVisualStability(neComp.ruleset).stable, true, 'ne_Deva Visual(S) == S');
  assert.strictEqual(Orth.normalize(neComp.ruleset, garyoR5a, 'visual').output, garyoR5a, 'ne_Deva visual preserves गर्‍यो');
  assert.strictEqual(Orth.normalize(neComp.ruleset, garyoR5a, 'skeleton').output, garyoR5, 'ne_Deva skeleton folds गर्‍यो → गऱ्यो');
  const undIcu = Orth.toICU(undDevaRs);
  assert(undIcu.includes('# === <skeleton> (icu::Transliterator) ==='), 'toICU must emit <skeleton> section');
  const hiPy = Orth.toPynini(hiDevaRs);
  const hiSkelMatch = /skeleton = \[[\s\S]*?\]/.exec(hiPy);
  assert(hiSkelMatch && !hiSkelMatch[0].includes('reading_norm') && !hiSkelMatch[0].includes('matching_norm'), `hi_Deva Pynini skeleton must branch off visual only, got: ${hiSkelMatch && hiSkelMatch[0]}`);
  console.log('✓ 22. <skeleton> profile (Nepali R5a vs Marathi R5, invariants, ICU/Pynini lowering) verified');
}

// 23. Single EDGE anchor (Option B) across ICU, Pynini, LGR, unused-decl check, and legacy migration
{
  const edgeDemoXml = [
    '<orthography id="Deva" unicodeVersion="17.0">',
    '  <definitions>',
    '    <set id="c" value="[KA TA]"/>',
    '    <set id="sep" value="[SPACE DANDA]"/>',
    '    <pattern id="boundary" match="sep | EDGE"/>',
    '  </definitions>',
    '  <validation>',
    '    <reject match="EDGE VIRAMA"/>',
    '    <reject match="boundary NUKTA boundary"/>',
    '    <accept match="[KA TA VIRAMA NUKTA SPACE DANDA]+"/>',
    '  </validation>',
    '  <visual>',
    '    <replace lookbehind="c" match="VIRAMA" lookahead="boundary"/>',
    '  </visual>',
    '</orthography>',
  ].join('\n');
  const comp = Orth.compile([edgeDemoXml], {includeDoNotEmit: false});
  assert(comp.ok, `EDGE Option-B ruleset must compile: ${JSON.stringify(comp.errors)}`);
  assert.strictEqual(Orth.findUnusedDeclarations(comp.ruleset).unused.length, 0, 'boundary <pattern> must count as used');
  const icu = Orth.toICU(comp.ruleset);
  assert(icu.includes('} $;') || icu.includes('} $'), `ICU lowering must emit end anchor $: ${icu}`);
  const py = Orth.toPynini(comp.ruleset);
  assert(!/\bboundary\s*=/.test(py), 'toPynini must not emit undirected EDGE pattern definition');
  assert(py.includes('"[EOS]"') || py.includes('eos'), 'toPynini must lower EDGE lookahead to [EOS]');
  const lgr = Orth.toLGR(comp.ruleset);
  assert(lgr.includes('<start/>'), 'toLGR must lower leading EDGE to <start/>');
  assert(lgr.includes('<end/>'), 'toLGR must lower trailing EDGE to <end/>');
  assert(!lgr.includes('name="boundary"'), 'toLGR must not emit undirected EDGE pattern rule');

  // Definitions-only snippet with EDGE <pattern> must not crash toPynini / toLGR
  const defsOnly = Orth.compile([
    '<orthography id="Deva" unicodeVersion="17.0"><definitions>' +
    '<set id="sep" value="[SPACE DANDA]"/>' +
    '<pattern id="boundary" match="sep | EDGE"/>' +
    '</definitions></orthography>',
  ], {includeDoNotEmit: false});
  assert(defsOnly.ok, JSON.stringify(defsOnly.errors));
  assert.doesNotThrow(() => Orth.toPynini(defsOnly.ruleset));
  assert.doesNotThrow(() => Orth.toLGR(defsOnly.ruleset));

  // Bundled hi_Deva matching and und_Deva.LGR validation with explicit EDGE
  assert.strictEqual(Orth.normalize(hiDevaRs, 'जगत्', 'matching').output, 'जगत');
  assert.strictEqual(Orth.normalize(hiDevaRs, 'जगत्।', 'matching').output, 'जगत।');
  assert.strictEqual(Orth.normalize(hiDevaRs, 'जगत्क', 'matching').output, 'जगत्क');
  const lgrRs = compiledMap.get('lgr_Deva');
  assert(lgrRs, 'lgr_Deva ruleset must be compiled');
  assert.strictEqual(Orth.checkWellFormed(lgrRs, '\u093E\u0915').valid, false, 'lgr_Deva must reject leading SIGN_AA via EDGE');
  assert.strictEqual(Orth.checkWellFormed(lgrRs, '\u0915\u093E').valid, true, 'lgr_Deva must accept का');

  // Legacy migration upgrades START/END -> EDGE and preserves EDGE verbatim
  const migratedStartEnd = App.migrateLegacyOrthographyXml(
      '<orthography id="Deva" unicodeVersion="17.0"><validation><reject match="START VIRAMA"/><accept match="START KA+ END"/></validation><visual><replace match="VIRAMA" lookahead="SPACE | END"/></visual></orthography>');
  assert(migratedStartEnd.includes('match="EDGE VIRAMA"'), `START must migrate to EDGE: ${migratedStartEnd}`);
  assert(migratedStartEnd.includes('lookahead="SPACE | EDGE"'), `END must migrate to EDGE: ${migratedStartEnd}`);
  assert(migratedStartEnd.includes('<accept match="KA+"/>'), `<accept> START/END must strip cleanly: ${migratedStartEnd}`);
  console.log('✓ 23. Single EDGE anchor (Option B) across ICU/Pynini/LGR, bundled rulesets, and legacy migration verified');
}

console.log('=== ALL TESTS PASSED! ===');
