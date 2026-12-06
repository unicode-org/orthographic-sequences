/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * backends/lgr.js: RFC 7940 Label Generation Ruleset (LGR) and DoNotEmit formatters.
 */

import {
  collectReachableDecls,
  fixedLiteralCps,
  parseLowSymbolic,
  parseSeqPattern,
  unfoldCharSetInheritance,
  walkAst,
} from '../ast.js';
import {applyDoNotEmitPasses} from '../compiler.js';
import {
  KEY_TO_BLOCK,
  NONCHARACTER_SET,
  chr,
  fromCps,
  hex4,
  isMark,
  nfc,
  rangesNormalize,
  setDiff,
  setHas,
  setIntersect,
  setSize,
  setUnion,
  toCps,
} from '../core.js';
import {DNE_RAW, DNE_SUBS, UNICODE_VERSION} from '../data/donotemit_data.js';
import {SHORT_CHAR_ABBREVS} from '../data/ucd_names.js';
import {
  buildProverAlphabet,
  compileContextualRejectDfa,
  compileWfDfa,
  partitionContextualRejectCols,
} from '../provers.js';
import {detectRulesetScript, shortCharToken, toUpperSnakeCharToken} from '../unicode.js';
import {formatXmlForWidth} from '../xml.js';

/**
 * Returns the script-specific Unicode Character Database `DoNotEmit.txt`
 * (Version 17.0.0) table applied upstream of `<orthography>` in the `visual`,
 * `reading`, `matching`, and `skeleton` profiles (§2.2, §5).
 * @param {*} ruleset
 * @param {*} opts
 * @return {*}
 */
function toDoNotEmit(ruleset, opts) {
  const hideComments = Boolean(opts && opts.hideComments);
  const sm = detectRulesetScript(ruleset, opts && opts.locale);
  let body = DNE_RAW[sm.code] || '';
  for (const [tok, full] of DNE_SUBS) {
    body = body.split(tok).join(full);
  }
  const rawLines = body ? body.split('\n') : [];
  let entryCount = 0;
  for (const ln of rawLines) {
    const t = ln.trim();
    if (t && !t.startsWith('#')) entryCount++;
  }
  const pinVer = ruleset && ruleset.unicodeVersion;
  const verLabel = pinVer ?
      (UNICODE_VERSION.startsWith(pinVer + '.') || pinVer === UNICODE_VERSION ?
           pinVer :
           `${UNICODE_VERSION} · ruleset pins ${pinVer}`) :
      UNICODE_VERSION;
  const banner = [
    '# =========================================================================',
    `# UCD DoNotEmit.txt (Unicode ${verLabel}) · ${sm.name} (${
        entryCount} sequence${entryCount === 1 ? '' : 's'})`,
    '# Applied before and after CLDR normalization blocks in visual / reading / matching / skeleton (§2.2, §5)',
    '# =========================================================================',
  ];
  if (!rawLines.length) {
    return {
      scriptCode: sm.code,
      scriptName: sm.name,
      entryCount: 0,
      text: hideComments ?
          '' :
          banner
              .concat([
                '',
                `# No script-specific DoNotEmit.txt entries for ${sm.name}.`, ''
              ])
              .join('\n'),
    };
  }
  const formatDneEntryLine = (ln, includeGlyphs) => {
    const hashIdx = ln.indexOf(' # ');
    const codePart =
        hashIdx >= 0 ? ln.slice(0, hashIdx).trimEnd() : ln.trimEnd();
    const commentBody = hashIdx >= 0 ? ln.slice(hashIdx + 3).trim() : '';
    const dotIdx = commentBody.indexOf(' · ');
    const rawNamesPart =
        dotIdx >= 0 ? commentBody.slice(dotIdx + 3).trim() : '';
    const rawSides = rawNamesPart ? rawNamesPart.split(';') : [];
    const rawLhsNames =
        rawSides[0] ? rawSides[0].split(',').map(s => s.trim()) : [];
    const rawRhsNames =
        rawSides[1] ? rawSides[1].split(',').map(s => s.trim()) : [];
    const codeSides = codePart.split(';');
    const parseHexSide = s => String(s || '')
                                  .trim()
                                  .split(/\s+/)
                                  .filter(Boolean)
                                  .map(h => parseInt(h, 16))
                                  .filter(cp => !Number.isNaN(cp));
    const tokenWithRawFallback = (cp, rawName) => {
      const tok = shortCharToken(cp, sm.code || null);
      if (tok.startsWith('U+') && rawName) {
        return toUpperSnakeCharToken(rawName);
      }
      return tok;
    };
    const lhsCps = parseHexSide(codeSides[0]);
    const rhsCps = parseHexSide(codeSides[1]);
    if (!lhsCps.length) return codePart;
    const lhsToks =
        lhsCps.map((cp, idx) => tokenWithRawFallback(cp, rawLhsNames[idx]));
    const rhsToks = rhsCps.length ?
        rhsCps.map((cp, idx) => tokenWithRawFallback(cp, rawRhsNames[idx])) :
        ['[empty]'];
    const nameArrow = `${lhsToks.join(' ')} → ${rhsToks.join(' ')}`;
    if (includeGlyphs) {
      const fmtGlyphCp = cp =>
          SHORT_CHAR_ABBREVS[cp] || ((isMark(cp) ? '\u25CC' : '') + chr(cp));
      const rhsGlyph = rhsCps.length ?
          ((isMark(rhsCps[0]) ? '\u25CC' : '') + fromCps(rhsCps)) :
          '[empty]';
      const synthGlyph = `${lhsCps.map(fmtGlyphCp).join(' + ')} → ${rhsGlyph}`;
      return `${codePart} # ${synthGlyph} · ${nameArrow}`;
    }
    return `${codePart} # ${nameArrow}`;
  };
  const outLines = hideComments ? [] : banner.slice();
  if (hideComments) {
    for (const ln of rawLines) {
      const t = ln.trim();
      if (!t || t.startsWith('#')) continue;
      outLines.push(formatDneEntryLine(ln, false));
    }
  } else {
    outLines.push('');
    for (const ln of rawLines) {
      if (ln.startsWith('# '))
        outLines.push('', ln);
      else if (ln.trim())
        outLines.push(formatDneEntryLine(ln, true));
      else
        outLines.push(ln);
    }
  }
  return {
    scriptCode: sm.code,
    scriptName: sm.name,
    entryCount,
    text: outLines.join('\n').replace(/\n{3,}/g, '\n\n') + '\n',
  };
}

/**
 * Compiles `ruleset` to RFC 7940 Label Generation Ruleset (LGR) XML
 * (`urn:ietf:params:xml:ns:lgr-1.0`). Emits `<meta>`, `<data>` repertoire
 * (`<char>` / `<range>` + context-free `<var type="blocked"/>` folds),
 * topological `<class>` / `<difference>` / `<union>` / `<complement>` set
 * definitions, `<pattern>` `<rule>`s, and `<validation>` Whole-Label
 * Evaluation `<rule>` + `<action>` waterfall.
 * @param {*} ruleset
 * @param {*} opts
 * @return {*}
 */
function toLGR(ruleset, opts) {
  if (!ruleset) return '';
  const isIdnaContextJ = cp => cp === 0x200C || cp === 0x200D;
  const maxCols = opts && opts.maxCols !== undefined ? opts.maxCols : 96;
  const localeLabel =
      (opts && opts.locale) ? String(opts.locale) : 'orthography';
  const xmlEsc = s => String(s)
                          .replace(/&/g, '&amp;')
                          .replace(/</g, '&lt;')
                          .replace(/>/g, '&gt;')
                          .replace(/"/g, '&quot;');

  const usedNames = new Set();
  const classNames = new Map();
  const ruleNames = new Map();
  let anonIdx = 1;
  const allocName = (raw, prefix) => {
    const cleaned = raw ?
        String(raw).replace(/[^A-Za-z0-9_.-]/g, '-').replace(/_/g, '-') :
        `${prefix}-${anonIdx++}`;
    let cand = /^[A-Za-z_]/.test(cleaned) ? cleaned : `${prefix}-${cleaned}`;
    if (usedNames.has(cand)) {
      let k = 2;
      while (usedNames.has(`${cand}-${k}`)) k++;
      cand = `${cand}-${k}`;
    }
    usedNames.add(cand);
    return cand;
  };

  for (const entry of ruleset.topoNames) {
    if (entry.kind === 'set')
      classNames.set(entry.id, allocName(entry.id, 'cs'));
    else
      ruleNames.set(entry.id, allocName(entry.id, 'pat'));
  }

  const fmtHexRangeList = set =>
      set.map(([lo, hi]) => (lo === hi ? hex4(lo) : `${hex4(lo)}-${hex4(hi)}`))
          .join(' ');

  const LGR_VALID_SET = setDiff(
      [
        [0x0009, 0x000A], [0x000D, 0x000D], [0x0020, 0xD7FF], [0xE000, 0xFFFD],
        [0x10000, 0x10FFFF]
      ],
      NONCHARACTER_SET);
  const LGR_DATA_BASE_SET = setDiff(
      [
        [0x0021, 0x007E], [0x00A1, 0xD7FF], [0xE000, 0xFFFD],
        [0x10000, 0x10FFFF]
      ],
      NONCHARACTER_SET);
  const filterAssignedLgrSet = (ranges, forData) => {
    const base =
        setIntersect(ranges, forData ? LGR_DATA_BASE_SET : LGR_VALID_SET);
    if (!forData && setSize(base) > 20000) return base;
    const kept = [];
    for (const [lo, hi] of base) {
      let runLo = -1;
      for (let cp = lo; cp <= hi; cp++) {
        const ch = chr(cp);
        const ok = !/\p{Cn}/u.test(ch) &&
            (!forData ||
             (!/\p{Z}/u.test(ch) &&
              (isIdnaContextJ(cp) ||
               !/[\p{C}\p{Default_Ignorable_Code_Point}]/u.test(ch)) &&
              ch.normalize('NFC') === ch));
        if (ok) {
          if (runLo < 0) runLo = cp;
        } else if (runLo >= 0) {
          kept.push([runLo, cp - 1]);
          runLo = -1;
        }
      }
      if (runLo >= 0) kept.push([runLo, hi]);
    }
    return kept;
  };

  // 1. Collect repertoire code points for <data> from <accept> ASTs (excluding
  // whitespace/edge `SPACE`, non-CONTEXTJ format/control/PUA/ignorable chars,
  // unassigned `Cn` gaps, and non-NFC singletons). When no <accept> is
  // declared, fall back to positive <set> declarations or the detected script
  // range rather than scraping <reject> tokens into <data>.
  let repSet = [];
  const collectAstSet = (node, allowLargeComplement) => {
    if (!node) return;
    walkAst(node, n => {
      if (n.k === 'lit')
        repSet = setUnion(repSet, [[n.cp, n.cp]]);
      else if (
          n.k === 'set' && (allowLargeComplement || setSize(n.set) <= 20000))
        repSet = setUnion(repSet, n.set);
    });
  };
  const acceptItems = ruleset.wf.filter(x => x.tag === 'accept');
  if (opts && opts.repertoire) {
    repSet = filterAssignedLgrSet(opts.repertoire, true);
  } else if (ruleset.classes && ruleset.classes.has('repertoire')) {
    // A declared `repertoire` set lists single code points only. Code points
    // that <accept> admits solely inside a multi-code-point sequence (ऱ [RRA]
    // in ऱ्य / ऱ्ह of und_Deva.LGR.xml) must be <data> members too: RFC 7940
    // §8.1 deems a label invalid on any code point outside <data>, before the
    // WLE rules that confine ऱ to those sequences run.
    repSet = ruleset.classes.get('repertoire');
    for (const acc of acceptItems) collectAstSet(acc.matchAst, false);
    repSet = filterAssignedLgrSet(repSet, true);
    if (repSet.length === 0) {
      throw new Error(
          'toLGR: declared "repertoire" set contains no valid RFC 7940 code points for <data>');
    }
  } else if (acceptItems.length > 0) {
    for (const acc of acceptItems) collectAstSet(acc.matchAst, true);
    repSet = filterAssignedLgrSet(repSet, true);
    if (repSet.length === 0) {
      throw new Error(
          'toLGR: <accept> repertoire contains no valid RFC 7940 code points for <data>');
    }
  } else {
    for (const [, set] of ruleset.classes.entries()) {
      if (setSize(set) <= 20000) repSet = setUnion(repSet, set);
    }
    for (const bKey of ['vn', 'rn', 'in', 'sk']) {
      for (const it of (ruleset[bKey] || [])) {
        if (it.tag === 'replace' && it.toCps) {
          for (const cp of it.toCps) repSet = setUnion(repSet, [[cp, cp]]);
        }
      }
    }
    const sm = detectRulesetScript(ruleset, localeLabel);
    if (sm && sm.range && sm.range.length > 0) {
      let filteredRange = [];
      for (const [lo, hi] of sm.range) {
        for (let cp = lo; cp <= hi; cp++) {
          const ch = chr(cp);
          if (cp !== 0xFE73 && !isIdnaContextJ(cp) && !/[\p{P}\p{S}]/u.test(ch) && ch.normalize('NFKC') === ch) {
            filteredRange.push([cp, cp]);
          }
        }
      }
      repSet = setUnion(repSet, rangesNormalize(filteredRange));
    } else if (repSet.length === 0) {
      repSet = LGR_DATA_BASE_SET;
    }
    let finalRep = [];
    for (const [lo, hi] of repSet) {
      for (let cp = lo; cp <= hi; cp++) {
        if (cp === 0x200C || cp === 0x200D) continue;
        const ch = chr(cp);
        if (!isIdnaContextJ(cp) && /[\p{C}\p{Default_Ignorable_Code_Point}]/u.test(ch)) continue;
        finalRep.push([cp, cp]);
      }
    }
    repSet = filterAssignedLgrSet(rangesNormalize(finalRep), true);
    if (repSet.length === 0) {
      repSet = LGR_DATA_BASE_SET;
    }
  }

  // Extract context-free non-deleting literal replaces (including UCD
  // DoNotEmit.txt when enabled) into symmetric RFC 7940 §6.1 <var> equivalence
  // classes, keeping <data> in strictly ascending RFC 7940 §5.1 code-point
  // order.
  const rawVarEdges = [];  // {srcCps, tgtCps, label}
  const contextualNormSummary = [];
  const hasDneLgr =
      Boolean(ruleset.doNotEmit && ruleset.doNotEmit.entries.length > 0);
  if (hasDneLgr) {
    for (const entry of ruleset.doNotEmit.entries) {
      if (nfc(entry.lhsStr) !== entry.lhsStr) {
        continue;
      }
      const srcCps = entry.from;
      const tgtStr = applyDoNotEmitPasses(
                         ruleset.doNotEmit, entry.rhsStr, false)
                         .output;
      const tgtCps = toCps(tgtStr);
      if (srcCps.length > 0 && tgtCps.length > 0 &&
          srcCps.map(hex4).join(' ') !== tgtCps.map(hex4).join(' ') &&
          srcCps.every(c => setHas(repSet, c)) &&
          tgtCps.every(c => setHas(repSet, c))) {
        rawVarEdges.push({
          srcCps,
          tgtCps,
          label: `DoNotEmit.txt${entry.kind ? ': ' + entry.kind : ''}`,
        });
      }
    }
  }
  for (const bKey of ['vn', 'rn', 'in', 'sk']) {
    const bName = KEY_TO_BLOCK[bKey];
    const items = ruleset[bKey];
    if (!items.length) continue;
    for (const it of items) {
      if (it.tag === 'keep') {
        contextualNormSummary.push(`<${bName}> keep${
            it.id ? ' ' + it.id : ''}: match="${it.raw.match || ''}"`);
        continue;
      }
      const srcCps = !it.beforeAst && !it.afterAst && it.matchAst ?
          fixedLiteralCps(it.matchAst) :
          null;
      let tgtCps = null;
      if (it.toCps && it.toCps.length > 0) {
        let tgtStr = nfc(fromCps(it.toCps));
        if (hasDneLgr) {
          tgtStr = applyDoNotEmitPasses(ruleset.doNotEmit, tgtStr, false)
                       .output;
        }
        tgtCps = toCps(tgtStr);
      }
      if (srcCps && tgtCps && tgtCps.length > 0 &&
          srcCps.map(hex4).join(' ') !== tgtCps.map(hex4).join(' ') &&
          srcCps.every(c => setHas(repSet, c)) &&
          tgtCps.every(c => setHas(repSet, c))) {
        rawVarEdges.push({
          srcCps,
          tgtCps,
          label: `${bName}${it.id ? ': ' + it.id : ''}`,
        });
      } else {
        contextualNormSummary.push(
            `<${bName}> replace${it.id ? ' ' + it.id : ''}: match="${
                it.raw.match || ''}" → to="${it.raw.to || ''}"`);
      }
    }
  }

  const elemCpsByKey = new Map();
  const ufParent = new Map();
  const edgeLabelByPair = new Map();
  const ufFind = k => {
    let cur = k;
    while (ufParent.get(cur) !== cur) cur = ufParent.get(cur);
    let walk = k;
    while (ufParent.get(walk) !== cur) {
      const nxt = ufParent.get(walk);
      ufParent.set(walk, cur);
      walk = nxt;
    }
    return cur;
  };
  const regElem = cps => {
    const k = cps.map(hex4).join(' ');
    if (!elemCpsByKey.has(k)) {
      elemCpsByKey.set(k, cps);
      ufParent.set(k, k);
    }
    return k;
  };
  for (const ed of rawVarEdges) {
    const a = regElem(ed.srcCps);
    const b = regElem(ed.tgtCps);
    const pk = `${a}->${b}`;
    if (!edgeLabelByPair.has(pk)) edgeLabelByPair.set(pk, ed.label);
    const rk = `${b}->${a}`;
    if (!edgeLabelByPair.has(rk)) edgeLabelByPair.set(rk, ed.label);
    const ra = ufFind(a);
    const rb = ufFind(b);
    if (ra !== rb) ufParent.set(ra, rb);
  }
  const compGroups = new Map();
  for (const k of elemCpsByKey.keys()) {
    const r = ufFind(k);
    if (!compGroups.has(r)) compGroups.set(r, []);
    compGroups.get(r).push(k);
  }
  const cmpCpsArr = (a, b) => {
    const lim = Math.min(a.length, b.length);
    for (let i = 0; i < lim; i++) {
      if (a[i] !== b[i]) return a[i] - b[i];
    }
    return a.length - b.length;
  };
  const singleCpVars = new Map();  // cp -> [{hex, comment}]
  const seqsByFirstCp =
      new Map();  // firstCp -> [{hex, cps, vars: [{hex, comment}]}]
  for (const members of compGroups.values()) {
    if (members.length < 2 || members.length > 24) continue;
    members.sort(
        (ka, kb) => cmpCpsArr(elemCpsByKey.get(ka), elemCpsByKey.get(kb)));
    const defaultComment = (() => {
      for (const a of members) {
        for (const b of members) {
          const lbl = edgeLabelByPair.get(`${a}->${b}`);
          if (lbl) return lbl;
        }
      }
      return 'variant';
    })();
    for (const k of members) {
      const cps = elemCpsByKey.get(k);
      const vars = [];
      for (const other of members) {
        if (other === k) continue;
        vars.push({
          hex: other,
          comment: edgeLabelByPair.get(`${k}->${other}`) || defaultComment,
        });
      }
      if (cps.length === 1) {
        singleCpVars.set(cps[0], vars);
      } else {
        if (!seqsByFirstCp.has(cps[0])) seqsByFirstCp.set(cps[0], []);
        seqsByFirstCp.get(cps[0]).push({hex: k, cps, vars});
      }
    }
  }
  for (const list of seqsByFirstCp.values()) {
    list.sort((a, b) => cmpCpsArr(a.cps, b.cps));
  }

  const rawUnicodeVer = (opts && opts.unicodeVersion) ?
      String(opts.unicodeVersion) :
      ((ruleset && ruleset.unicodeVersion) ? String(ruleset.unicodeVersion) :
                                             UNICODE_VERSION);
  const lgrUnicodeVersion =
      /^\d+\.\d+$/.test(rawUnicodeVer) ? `${rawUnicodeVer}.0` : rawUnicodeVer;
  const isRealLocaleTag =
      /^[a-z]{2,3}(?:[_-][A-Za-z0-9]{2,8})*$/.test(localeLabel) &&
      !/^(?:akshar|nisaba|lgr|snippet|orthography)(?:[_-]|$)/i.test(
          localeLabel);
  const lgrHeaderPrefix = hasDneLgr ? 'UCD DoNotEmit.txt + ' : '';
  const metaLines = [
    '  <meta>',
    '    <version>1</version>',
  ];
  if (isRealLocaleTag) {
    metaLines.push(
        `    <language>${xmlEsc(localeLabel.replace(/_/g, '-'))}</language>`);
  }
  if (opts && opts.scope) {
    metaLines.push(`    <scope type="domain">${xmlEsc(opts.scope)}</scope>`);
  }
  metaLines.push(
      `    <unicode-version>${xmlEsc(lgrUnicodeVersion)}</unicode-version>`,
      `    <description type="text/plain">Generated from ${
          xmlEsc(lgrHeaderPrefix)}CLDR &lt;orthography&gt; (${
          xmlEsc(
              localeLabel)}) — validation (&lt;validation&gt;) profile</description>`,
      '  </meta>');
  const lines = [
    '<lgr xmlns="urn:ietf:params:xml:ns:lgr-1.0">',
    `  <!-- Generated RFC 7940 LGR XML from ${
        lgrHeaderPrefix}CLDR <orthography> (${
        xmlEsc(localeLabel).replace(/--/g, '\u2014').replace(/-$/, '- ')}) -->`,
    ...metaLines,
  ];

  if (repSet.length > 0) {
    lines.push('', '  <data>');
  }
  // Emit <data> in strictly ascending RFC 7940 §5.1 code-point order, placing
  // multi-code-point sequences starting with `cp` immediately after `cp`.
  for (const [lo, hi] of repSet) {
    let segStart = lo;
    for (let cp = lo; cp <= hi; cp++) {
      const hasSingleVars = singleCpVars.has(cp);
      const seqList = seqsByFirstCp.get(cp);
      if (hasSingleVars || seqList) {
        if (segStart < cp) {
          if (segStart === cp - 1)
            lines.push(`    <char cp="${hex4(segStart)}"/>`);
          else
            lines.push(`    <range first-cp="${hex4(segStart)}" last-cp="${
                hex4(cp - 1)}"/>`);
        }
        if (hasSingleVars) {
          lines.push(`    <char cp="${hex4(cp)}">`);
          const seen = new Set();
          for (const v of singleCpVars.get(cp)) {
            if (seen.has(v.hex)) continue;
            seen.add(v.hex);
            lines.push(`      <var cp="${v.hex}" type="blocked" comment="${
                xmlEsc(v.comment)}"/>`);
          }
          lines.push('    </char>');
        } else {
          lines.push(`    <char cp="${hex4(cp)}"/>`);
        }
        if (seqList) {
          for (const seq of seqList) {
            lines.push(`    <char cp="${seq.hex}">`);
            const seenSeq = new Set();
            for (const v of seq.vars) {
              if (seenSeq.has(v.hex)) continue;
              seenSeq.add(v.hex);
              lines.push(`      <var cp="${v.hex}" type="blocked" comment="${
                  xmlEsc(v.comment)}"/>`);
            }
            lines.push('    </char>');
          }
        }
        segStart = cp + 1;
      }
    }
    if (segStart <= hi) {
      if (segStart === hi)
        lines.push(`    <char cp="${hex4(segStart)}"/>`);
      else
        lines.push(
            `    <range first-cp="${hex4(segStart)}" last-cp="${hex4(hi)}"/>`);
    }
  }
  if (repSet.length > 0) {
    lines.push('  </data>');
  }
  lines.push('', '  <rules>');

  // Prune <class> and <rule> declarations to those transitively reachable from
  // <validation> (keeping all declarations only when no <validation>
  // rules exist, e.g. declaration snippets).
  let lgrSeeds = null;
  if (ruleset.wf.length > 0) {
    lgrSeeds = new Set();
    for (const it of ruleset.wf) {
      const sc = it.script || ruleset.script;
      for (const attr of ['lookbehind', 'match', 'lookahead']) {
        if (!it.low[attr]) continue;
        const ast =
            parseLowSymbolic(it.low[attr], 'wf', sc, ruleset.charAliases);
        walkAst(ast, n => {
          if ((n.k === 'ref' || n.k === 'set') && n.name) lgrSeeds.add(n.name);
        });
      }
    }
  }
  const reachableLgr = collectReachableDecls(ruleset, lgrSeeds);

  // 2. Render <set> declarations into concise RFC 7940 <class> / <difference> /
  // <union>.
  const collectUnionTerms = (n, out) => {
    if (n.k === 'op' && n.op === '|') {
      collectUnionTerms(n.left, out);
      collectUnionTerms(n.right, out);
    } else {
      out.push(n);
    }
  };

  const ensureValidLgrCp = (cp, ctx) => {
    if (!setHas(LGR_VALID_SET, cp)) {
      throw new Error(
          `toLGR: U+${hex4(cp)} in ${ctx} is not a valid RFC 7940 XML scalar`);
    }
  };
  const ensureNonEmptyLgrSet = (s, ctx) => {
    if (!s || s.length === 0) {
      throw new Error(
          `toLGR: ${ctx} contains no valid assigned RFC 7940 code points`);
    }
  };

  const renderCsNode = (node, indent, nameAttr, ownerId) => {
    const nm = nameAttr ? ` name="${xmlEsc(nameAttr)}"` : '';
    const ctxLabel = nameAttr ? `<class name="${nameAttr}">` : '<class>';
    if (node.k === 'char') {
      ensureValidLgrCp(node.cp, ctxLabel);
      return `${indent}<class${nm}>${hex4(node.cp)}</class>`;
    }
    if (node.k === 'bracket' || node.k === 'prop') {
      const validSet = filterAssignedLgrSet(node.set, false);
      ensureNonEmptyLgrSet(validSet, ctxLabel);
      return `${indent}<class${nm}>${fmtHexRangeList(validSet)}</class>`;
    }
    if (node.k === 'id') {
      if (nameAttr) {
        const flat = filterAssignedLgrSet(
            ruleset.classes.get(ownerId || node.name) || [], false);
        ensureNonEmptyLgrSet(flat, ctxLabel);
        return `${indent}<class${nm}>${fmtHexRangeList(flat)}</class>`;
      }
      const ref = `<class by-ref="${xmlEsc(classNames.get(node.name))}"/>`;
      return `${indent}${ref}`;
    }
    if (node.k === 'op' && node.op === '|') {
      const terms = [];
      collectUnionTerms(node, terms);
      if (terms.every(
              t => t.k === 'char' || t.k === 'bracket' || t.k === 'prop')) {
        let merged = [];
        for (const t of terms) {
          merged = setUnion(merged, t.k === 'char' ? [[t.cp, t.cp]] : t.set);
        }
        const validMerged = filterAssignedLgrSet(merged, false);
        ensureNonEmptyLgrSet(validMerged, ctxLabel);
        return `${indent}<class${nm}>${fmtHexRangeList(validMerged)}</class>`;
      }
      return `${indent}<union${nm}>\n` +
          terms.map(t => renderCsNode(t, indent + '  ', null, null))
              .join('\n') +
          `\n${indent}</union>`;
    }
    const subs = [];
    let base = node;
    while (base.k === 'op' && base.op === '-') {
      collectUnionTerms(base.right, subs);
      base = base.left;
    }
    const subNode = subs.length === 1 ?
        renderCsNode(subs[0], indent + '  ', null, null) :
        `${indent}  <union>\n${
            subs.map(s => renderCsNode(s, indent + '    ', null, null))
                .join('\n')}\n${indent}  </union>`;
    return `${indent}<difference${nm}>\n` +
        `${renderCsNode(base, indent + '  ', null, null)}\n` +
        `${subNode}\n` +
        `${indent}</difference>`;
  };

  const renderTopCharSet = (entry, indent) => {
    const lgrName = classNames.get(entry.id);
    const unfolded = unfoldCharSetInheritance(
        entry.rec, entry.id, ruleset.script, ruleset.charAliases);
    return renderCsNode(unfolded, indent, lgrName, entry.id).split('\n');
  };

  // Pre-parse <pattern> ASTs with symbolic references (unfolding self-refs over
  // `rec.prev`) so `prepareLgrAst` can rewrite greedy-overlapping `(Y R)* Y`
  // concatenations into `Y (R Y)*` for RFC 7940 §5.2.5 non-backtracking rules.
  const symbolicPatternById = new Map();
  for (const entry of ruleset.topoNames) {
    if (entry.kind !== 'pattern') continue;
    if (ruleset.edgePatterns && ruleset.edgePatterns.has(entry.id)) continue;
    const unfoldPatRec = rec => {
      const pAst = parseSeqPattern(
          rec.a.match, name => ({k: 'ref', name}), `pattern ${entry.id}`,
          rec.script || ruleset.script, false, false, ruleset.charAliases);
      if (!rec.prev) return pAst;
      let parentSymbolic = null;
      const subSelf = n => {
        if (n.k === 'ref' && n.name === entry.id) {
          if (!parentSymbolic) parentSymbolic = unfoldPatRec(rec.prev);
          return parentSymbolic;
        }
        if (n.k === 'cat') return {k: 'cat', items: n.items.map(subSelf)};
        if (n.k === 'alt') return {k: 'alt', parts: n.parts.map(subSelf)};
        if (n.k === 'q') return {k: 'q', op: n.op, inner: subSelf(n.inner)};
        return n;
      };
      return subSelf(pAst);
    };
    symbolicPatternById.set(entry.id, unfoldPatRec(entry.rec));
  }

  // Helper to render sequence pattern AST nodes into RFC 7940 <rule> operator
  // elements. RFC 7940 §5.2.3 & §5.2.5 evaluate <choice> and `count` greedily
  // without backtracking, so `prepareLgrAst`: (a) shifts `(Y R)* Y -> Y (R Y)*`
  // when `R` is nullable, (b) distributes prefix <choice>s across
  // concatenations, (c) collapses single-codepoint class branches into <union>,
  // and (d) orders non-nullable before nullable and longer branches before
  // shorter prefixes.
  const countAttr = op => {
    if (!op) return '';
    if (typeof op === 'number') return ` count="${op}"`;
    return op === '?' ?
        ' count="0:1"' :
        (op === '*' || op === '0+' ? ' count="0+"' : (op === '+' || op === '1+' ? ' count="1+"' : ''));
  };

  const isLgrClassAtom = (n, selfId) => {
    if (!n) return false;
    if (n.k === 'lit') return true;
    if (n.k === 'set') return true;
    if (n.k === 'ref') return n.name !== selfId && classNames.has(n.name);
    return false;
  };

  const astLenBounds = node => {
    if (!node || node.k === 'START' || node.k === 'END') return [0, 0];
    if (node.k === 'lit' || node.k === 'set' || node.k === 'classUnion')
      return [1, 1];
    if (node.k === 'ref') {
      if (classNames.has(node.name)) return [1, 1];
      if (ruleset.defs.has(node.name))
        return astLenBounds(ruleset.defs.get(node.name));
      return [1, 1];
    }
    if (node.k === 'q') {
      const [lo, hi] = astLenBounds(node.inner);
      if (node.op === '?') return [0, hi];
      if (node.op === '*') return [0, 1e6];
      return [lo, 1e6];
    }
    if (node.k === 'cat') {
      let lo = 0;
      let hi = 0;
      for (const it of node.items) {
        const [a, b] = astLenBounds(it);
        lo += a;
        hi = Math.min(1e6, hi + b);
      }
      return [lo, hi];
    }
    if (node.k === 'alt') {
      let lo = 1e6;
      let hi = 0;
      for (const p of node.parts) {
        const [a, b] = astLenBounds(p);
        if (a < lo) lo = a;
        if (b > hi) hi = b;
      }
      return [lo, hi];
    }
    return [1, 1];
  };

  const canonicalizeLgrNode = (n, selfId, d) => {
    if (!n) return n;
    if (n.k === 'lit') return {k: 'set', set: [[n.cp, n.cp]]};
    if (n.k === 'ref') {
      if (n.name !== selfId && ruleset.classes.has(n.name)) {
        return {k: 'set', set: ruleset.classes.get(n.name)};
      }
      return {k: 'ref', name: n.name};
    }
    if (n.k === 'set') {
      const s = (n.name && ruleset.classes.get(n.name)) || n.set || [];
      return {k: 'set', set: s};
    }
    if (n.k === 'q') {
      return {
        k: 'q',
        op: n.op,
        inner: JSON.parse(canonicalizeLgrSeqKey([n.inner], selfId, d)),
      };
    }
    if (n.k === 'alt') {
      return {
        k: 'alt',
        parts: n.parts.map(p => canonicalizeLgrSeqKey([p], selfId, d)).sort(),
      };
    }
    return {k: n.k};
  };

  const canonicalizeLgrSeqKey = (seq, selfId, depth) => {
    const d = depth || 0;
    const flat = [];
    for (let idx = 0; idx < seq.length; idx++) {
      const it = seq[idx];
      if (it.k === 'cat') {
        flat.push(...it.items);
      } else if (
          d < 6 && it.k === 'ref' && it.name !== selfId &&
          symbolicPatternById.has(it.name)) {
        return canonicalizeLgrSeqKey(
            flat.concat([symbolicPatternById.get(it.name)], seq.slice(idx + 1)),
            selfId, d + 1);
      } else {
        flat.push(canonicalizeLgrNode(it, selfId, d + 1));
      }
    }
    return JSON.stringify(flat);
  };

  const shiftGreedyLoopsInCat = (rawItems, selfId) => {
    let items = rawItems.slice();
    let changed = true;
    let guard = 0;
    const catNode = arr => (arr.length === 1 ? arr[0] : {k: 'cat', items: arr});
    while (changed && guard++ < 16) {
      changed = false;
      for (let i = 0; i < items.length - 1; i++) {
        let workItems = items;
        if (workItems[i].k === 'ref' && workItems[i].name !== selfId &&
            symbolicPatternById.has(workItems[i].name)) {
          const defAst = symbolicPatternById.get(workItems[i].name);
          const defList = defAst.k === 'cat' ? defAst.items : [defAst];
          if (defList[0].k === 'q' || defList[defList.length - 1].k === 'q') {
            workItems =
                workItems.slice(0, i).concat(defList, workItems.slice(i + 1));
          }
        }
        if (workItems[i].k !== 'q') continue;
        const qOp = workItems[i].op;
        const expandBody = n => {
          if (n.k === 'cat') return n.items;
          if (n.k === 'ref' && n.name !== selfId &&
              symbolicPatternById.has(n.name)) {
            const sub = symbolicPatternById.get(n.name);
            return sub.k === 'cat' ? sub.items : [sub];
          }
          return [n];
        };
        const body = expandBody(workItems[i].inner);
        let matchedShift = false;
        for (let k = body.length; k >= 1; k--) {
          const ySeq = body.slice(0, k);
          const rSeq = body.slice(k);
          if (!rSeq.every(x => astLenBounds(x)[0] === 0)) continue;
          // Try matching `ySeq` against a prefix of `workItems.slice(i + 1)`
          // (expanding trailing pattern refs only if needed).
          const rem = workItems.slice(i + 1);
          for (let take = 1; take <= Math.min(rem.length, k + 2); take++) {
            const cand = rem.slice(0, take);
            if (canonicalizeLgrSeqKey(ySeq, selfId, 0) ===
                canonicalizeLgrSeqKey(cand, selfId, 0)) {
              const shiftedInner = catNode(rSeq.concat(ySeq));
              items = workItems.slice(0, i).concat(
                  ySeq, [{k: 'q', op: qOp, inner: shiftedInner}],
                  rem.slice(take));
              changed = true;
              matchedShift = true;
              break;
            }
          }
          if (matchedShift) break;
        }
        if (matchedShift) break;
      }
    }
    return items;
  };

  const prepareLgrAst = (node, selfId) => {
    if (!node) return node;
    if (node.k === 'q')
      return {k: 'q', op: node.op, inner: prepareLgrAst(node.inner, selfId)};
    if (node.k === 'cat') {
      const items = shiftGreedyLoopsInCat(
          node.items.map(it => prepareLgrAst(it, selfId)), selfId);
      const hasNonFinalAlt =
          items.some((it, idx) => idx < items.length - 1 && it.k === 'alt');
      if (hasNonFinalAlt) {
        let branches = [[]];
        let ok = true;
        for (const it of items) {
          const choices = it.k === 'alt' ? it.parts : [it];
          if (branches.length * choices.length > 64) {
            ok = false;
            break;
          }
          const next = [];
          for (const b of branches) {
            for (const ch of choices) {
              next.push(b.concat(ch.k === 'cat' ? ch.items : [ch]));
            }
          }
          branches = next;
        }
        if (ok && branches.length > 1) {
          return prepareLgrAst(
              {
                k: 'alt',
                parts: branches.map(
                    b => (b.length === 1 ? b[0] : {k: 'cat', items: b})),
              },
              selfId);
        }
      }
      return items.length === 1 ? items[0] : {k: 'cat', items};
    }
    if (node.k === 'alt') {
      const flat = [];
      for (const p of node.parts) {
        const sp = prepareLgrAst(p, selfId);
        if (sp.k === 'alt')
          flat.push(...sp.parts);
        else
          flat.push(sp);
      }
      // Collapse 2+ single-codepoint class atoms into a single RFC 7940 <union>
      // class element.
      const classAtoms = [];
      const others = [];
      for (const part of flat) {
        if (isLgrClassAtom(part, selfId))
          classAtoms.push(part);
        else if (part.k === 'classUnion')
          classAtoms.push(...part.items);
        else
          others.push(part);
      }
      const merged = others.slice();
      if (classAtoms.length === 1)
        merged.push(classAtoms[0]);
      else if (classAtoms.length > 1)
        merged.push({k: 'classUnion', items: classAtoms});
      if (merged.length === 1) return merged[0];
      const asItemKeys = n =>
          (n.k === 'cat' ? n.items : [n]).map(x => JSON.stringify(x));
      const isStrictItemPrefix = (shorter, longer) => {
        if (shorter.length >= longer.length) return false;
        for (let k = 0; k < shorter.length; k++) {
          if (shorter[k] !== longer[k]) return false;
        }
        return true;
      };
      const scored = merged.map((part, idx) => ({
                                  part,
                                  idx,
                                  bounds: astLenBounds(part),
                                  itemKeys: asItemKeys(part),
                                }));
      scored.sort((a, b) => {
        const aNull = a.bounds[0] === 0 ? 1 : 0;
        const bNull = b.bounds[0] === 0 ? 1 : 0;
        if (aNull !== bNull) return aNull - bNull;
        if (isStrictItemPrefix(a.itemKeys, b.itemKeys)) return 1;
        if (isStrictItemPrefix(b.itemKeys, a.itemKeys)) return -1;
        const aUnb = a.bounds[1] >= 1e6;
        const bUnb = b.bounds[1] >= 1e6;
        if (aUnb && bUnb) return a.idx - b.idx;
        return (b.bounds[0] - a.bounds[0]) || (b.bounds[1] - a.bounds[1]) ||
            (a.idx - b.idx);
      });
      return {k: 'alt', parts: scored.map(x => x.part)};
    }
    return node;
  };

  const renderClassAtomInUnion = (atom, indent) => {
    if (atom.k === 'lit') {
      ensureValidLgrCp(atom.cp, '<union> <class>');
      return `${indent}<class>${hex4(atom.cp)}</class>`;
    }
    if (atom.k === 'ref' && classNames.has(atom.name)) {
      return `${indent}<class by-ref="${xmlEsc(classNames.get(atom.name))}"/>`;
    }
    if (atom.k === 'set') {
      if (atom.name && classNames.has(atom.name)) {
        return `${indent}<class by-ref="${
            xmlEsc(classNames.get(atom.name))}"/>`;
      }
      const validSet = filterAssignedLgrSet(atom.set, false);
      ensureNonEmptyLgrSet(validSet, '<union> <class>');
      return `${indent}<class>${fmtHexRangeList(validSet)}</class>`;
    }
    return `${indent}<class/>`;
  };

  const renderSeqList = (items, selfId, parentRuleName, indent) => {
    const runs = [];
    for (const it of items) {
      const repeatable = it.k !== 'START' && it.k !== 'END' && it.k !== 'q';
      const key = repeatable ? JSON.stringify(it) : null;
      if (key && runs.length > 0 && runs[runs.length - 1].key === key) {
        runs[runs.length - 1].count++;
      } else {
        runs.push({it, key, count: 1});
      }
    }
    const acc = [];
    for (const run of runs) {
      acc.push(...renderSeqOp(
          run.it, selfId, parentRuleName, indent,
          run.count > 1 ? run.count : null));
    }
    return acc;
  };

  const renderSeqOp = (node, selfId, parentRuleName, indent, qOp) => {
    const cAttr = countAttr(qOp);
    if (node.k === 'START') return [`${indent}<start/>`];
    if (node.k === 'END') return [`${indent}<end/>`];
    if (node.k === 'lit') {
      ensureValidLgrCp(node.cp, '<rule> <char>');
      return [`${indent}<char cp="${hex4(node.cp)}"${cAttr}/>`];
    }
    if (node.k === 'classUnion') {
      return [
        `${indent}<union${cAttr}>`,
        ...node.items.map(at => renderClassAtomInUnion(at, indent + '  ')),
        `${indent}</union>`,
      ];
    }
    if (node.k === 'ref') {
      if (node.name === selfId && parentRuleName) {
        return [`${indent}<rule by-ref="${xmlEsc(parentRuleName)}"${cAttr}/>`];
      }
      if (classNames.has(node.name)) {
        return [`${indent}<class by-ref="${xmlEsc(classNames.get(node.name))}"${
            cAttr}/>`];
      }
      if (ruleNames.has(node.name)) {
        return [`${indent}<rule by-ref="${xmlEsc(ruleNames.get(node.name))}"${
            cAttr}/>`];
      }
    }
    if (node.k === 'set') {
      if (node.name && classNames.has(node.name)) {
        return [`${indent}<class by-ref="${xmlEsc(classNames.get(node.name))}"${
            cAttr}/>`];
      }
      const validSet = filterAssignedLgrSet(node.set, false);
      ensureNonEmptyLgrSet(validSet, '<rule> <class>');
      if (setSize(validSet) === 1) {
        return [`${indent}<char cp="${hex4(validSet[0][0])}"${cAttr}/>`];
      }
      return [`${indent}<class${cAttr}>${fmtHexRangeList(validSet)}</class>`];
    }
    if (node.k === 'q') {
      if (!qOp)
        return renderSeqOp(node.inner, selfId, parentRuleName, indent, node.op);
      const innerLines = renderSeqOp(
          node.inner, selfId, parentRuleName, indent + '  ', node.op);
      return [`${indent}<rule${cAttr}>`, ...innerLines, `${indent}</rule>`];
    }
    if (node.k === 'cat') {
      if (!qOp)
        return renderSeqList(node.items, selfId, parentRuleName, indent);
      return [
        `${indent}<rule${cAttr}>`,
        ...renderSeqList(node.items, selfId, parentRuleName, indent + '  '),
        `${indent}</rule>`,
      ];
    }
    if (node.k === 'alt') {
      const nonEps = (node.parts || []).filter(p => p && p.k !== 'eps' && p.k !== 'empty');
      const hasEps = (node.parts || []).some(p => p && p.k === 'eps');
      if (nonEps.length === 0) return [];
      if (nonEps.length === 1) {
        return renderSeqOp(nonEps[0], selfId, parentRuleName, indent, hasEps ? '?' : qOp);
      }
      const branches = [];
      for (const part of nonEps) {
        if (part.k === 'cat') {
          const items = renderSeqList(part.items, selfId, parentRuleName, indent + '    ');
          if (items.length > 0) {
            branches.push([`${indent}  <rule>`, ...items, `${indent}  </rule>`]);
          }
        } else {
          const bLines = renderSeqOp(part, selfId, parentRuleName, indent + '  ', null);
          if (bLines.length > 0) {
            branches.push(bLines);
          }
        }
      }
      if (branches.length === 0) return [];
      if (branches.length === 1) {
        return renderSeqOp(nonEps[0], selfId, parentRuleName, indent, hasEps ? '?' : qOp);
      }
      const acc = [`${indent}<choice${hasEps ? '' : cAttr}>`];
      for (const b of branches) acc.push(...b);
      acc.push(`${indent}</choice>`);
      if (hasEps) {
        return [`${indent}<rule count="0:1">`, ...acc, `${indent}</rule>`];
      }
      return acc;
    }
    return [];
  };

  const activeTopoEntries = ruleset.topoNames.filter(
      e => reachableLgr.has(e.id) &&
          !(e.kind === 'pattern' && ruleset.edgePatterns &&
            ruleset.edgePatterns.has(e.id)));
  if (activeTopoEntries.length > 0) {
    lines.push('    <!-- Character classes & named sequence rules -->');
    for (const entry of activeTopoEntries) {
      if (entry.kind === 'set') {
        lines.push(...renderTopCharSet(entry, '    '));
      } else {
        const emitPatternChain = (rec, ruleNameOut) => {
          const pAst = parseSeqPattern(
              rec.a.match, name => ({k: 'ref', name}), `pattern ${entry.id}`,
              rec.script || ruleset.script, false, false, ruleset.charAliases);
          let usesSelf = false;
          walkAst(pAst, n => {
            if (n.k === 'ref' && n.name === entry.id) usesSelf = true;
          });
          let parentRuleName = null;
          if (usesSelf && rec.prev) {
            parentRuleName = allocName(`${entry.id}-inherited`, 'pat');
            emitPatternChain(rec.prev, parentRuleName);
          }
          lines.push(`    <rule name="${xmlEsc(ruleNameOut)}">`);
          lines.push(...renderSeqOp(
              prepareLgrAst(pAst, entry.id), entry.id, parentRuleName, '      ',
              null));
          lines.push('    </rule>');
        };
        emitPatternChain(entry.rec, ruleNames.get(entry.id));
      }
    }
  }

  const mkLgrCat = (a, b) => {
    if (a.k === 'empty' || b.k === 'empty') return {k: 'empty'};
    if (a.k === 'eps') return b;
    if (b.k === 'eps') return a;
    const items = [];
    if (a.k === 'cat') items.push(...a.items); else items.push(a);
    if (b.k === 'cat') items.push(...b.items); else items.push(b);
    return {k: 'cat', items};
  };

  const mkLgrAlt = (a, b) => {
    if (a.k === 'empty') return b;
    if (b.k === 'empty') return a;
    if (a.k === 'set' && b.k === 'set') {
      return {k: 'set', set: rangesNormalize([...a.set, ...b.set])};
    }
    const parts = [];
    if (a.k === 'alt') parts.push(...a.parts); else parts.push(a);
    if (b.k === 'alt') parts.push(...b.parts); else parts.push(b);
    let hasEps = false;
    const nonEps = [];
    for (const p of parts) {
      if (!p || p.k === 'empty') continue;
      if (p.k === 'eps') { hasEps = true; continue; }
      nonEps.push(p);
    }
    if (nonEps.length === 0) return hasEps ? {k: 'eps'} : {k: 'empty'};
    const merged = [];
    let accumSet = [];
    for (const p of nonEps) {
      if (p.k === 'set') {
        accumSet.push(...p.set);
      } else if (p.k === 'lit') {
        accumSet.push([p.cp, p.cp]);
      } else {
        if (accumSet.length > 0) {
          merged.push({k: 'set', set: rangesNormalize(accumSet)});
          accumSet = [];
        }
        merged.push(p);
      }
    }
    if (accumSet.length > 0) {
      merged.push({k: 'set', set: rangesNormalize(accumSet)});
    }
    let res;
    if (merged.length === 1) res = merged[0];
    else res = {k: 'alt', parts: merged};

    if (hasEps) {
      if (res.k === 'q' && (res.op === '0+' || res.op === '?')) return res;
      if (res.k === 'q' && res.op === '1+') return {k: 'q', inner: res.inner, op: '0+'};
      return {k: 'q', inner: res, op: '?'};
    }
    return res;
  };

  const mkLgrStar = a => {
    if (a.k === 'empty' || a.k === 'eps') return {k: 'eps'};
    if (a.k === 'q' && a.op === '0+') return a;
    if (a.k === 'q' && a.op === '1+') return {k: 'q', inner: a.inner, op: '0+'};
    return {k: 'q', inner: a, op: '0+'};
  };

  // 3. Emit <validation> WLE rules & RFC 7940 §7.6 <action> waterfall.
  const hasBlockedVariants = singleCpVars.size > 0 || seqsByFirstCp.size > 0;
  if (ruleset.wf.length > 0) {
    const rejectActions = [];
    const acceptRuleNames = [];
    lines.push(
        '',
        '    <!-- Whole-Label Evaluation (WLE) rules from <validation> -->');
    const rejects = ruleset.wf.filter(x => x.tag === 'reject');
    const accepts = ruleset.wf.filter(x => x.tag === 'accept');
    const buildInRepColSets = (allSets, colBySig, numCols) => {
      const colSets = Array.from({length: numCols}, () => []);
      for (const [lo, hi] of repSet) {
        for (let cp = lo; cp <= hi; cp++) {
          let sig = '';
          for (let si = 0; si < allSets.length; si++) {
            sig += setHas(allSets[si], cp) ? '1' : '0';
          }
          const ci = colBySig.get(sig);
          if (ci !== undefined) colSets[ci].push([cp, cp]);
        }
      }
      for (let ci = 0; ci < numCols; ci++) {
        colSets[ci] = rangesNormalize(colSets[ci]);
      }
      return colSets;
    };
    // Shared backward-BFS + state-elimination lowering from a column-indexed
    // DFA over `colSets` to an END-anchored RFC 7940 LGR rule AST.
    const lowerDfaToLgrAst = (
        numStates, startState, isAcc, stepState, colSets, helperPrefix) => {
      if (startState < 0) return null;
      const numCols = colSets.length;
      const alive = new Set();
      const queue = [];
      for (let q = 0; q < numStates; q++) {
        if (isAcc(q)) {
          alive.add(q);
          queue.push(q);
        }
      }
      const back = Array.from({length: numStates}, () => []);
      for (let u = 0; u < numStates; u++) {
        for (let ci = 0; ci < numCols; ci++) {
          if (!colSets[ci] || colSets[ci].length === 0) continue;
          const v = stepState(u, ci);
          if (v >= 0) back[v].push(u);
        }
      }
      while (queue.length > 0) {
        const v = queue.shift();
        for (const u of back[v]) {
          if (!alive.has(u)) {
            alive.add(u);
            queue.push(u);
          }
        }
      }
      if (!alive.has(startState)) return null;
      const aliveList = [
        startState,
        ...Array.from(alive).filter(s => s !== startState),
      ];
      const stateToIdx = new Map(aliveList.map((s, idx) => [s, idx]));
      const M = aliveList.length;
      const A = Array.from(
          {length: M}, () => Array.from({length: M}, () => ({k: 'empty'})));
      const B = Array.from({length: M}, () => ({k: 'empty'}));
      for (let i = 0; i < M; i++) {
        const u = aliveList[i];
        const transMap = new Map();
        for (let ci = 0; ci < numCols; ci++) {
          if (!colSets[ci] || colSets[ci].length === 0) continue;
          const v = stepState(u, ci);
          if (v >= 0 && alive.has(v)) {
            const j = stateToIdx.get(v);
            if (!transMap.has(j)) transMap.set(j, []);
            transMap.get(j).push(...colSets[ci]);
          }
        }
        for (const [j, ranges] of transMap.entries()) {
          A[i][j] = {k: 'set', set: rangesNormalize(ranges)};
        }
        if (isAcc(u)) B[i] = {k: 'eps'};
      }
      let helperSeq = 0;
      const helperLines = [];
      const getAstSize = n => {
        if (!n) return 0;
        if (n.k === 'cat')
          return 1 + n.items.reduce((s, it) => s + getAstSize(it), 0);
        if (n.k === 'alt')
          return 1 + n.parts.reduce((s, p) => s + getAstSize(p), 0);
        if (n.k === 'q') return 1 + getAstSize(n.inner);
        return 1;
      };
      const hoistIfLarge = node => {
        if (!node || node.k === 'empty' || node.k === 'eps' || node.k === 'ref')
          return node;
        if (getAstSize(node) <= 3) return node;
        const hName = allocName(`${helperPrefix}${++helperSeq}`, 'helper');
        ruleNames.set(hName, hName);
        helperLines.push(`    <rule name="${xmlEsc(hName)}">`);
        helperLines.push(...renderSeqOp(node, null, null, '      ', null));
        helperLines.push('    </rule>');
        return {k: 'ref', name: hName};
      };
      for (let k = M - 1; k >= 1; k--) {
        const loop = hoistIfLarge(mkLgrStar(A[k][k]));
        A[k][k] = {k: 'empty'};
        for (let j = 0; j <= k; j++) {
          if (j !== k && A[k][j].k !== 'empty') {
            A[k][j] = hoistIfLarge(mkLgrCat(loop, A[k][j]));
          }
        }
        if (B[k].k !== 'empty') B[k] = hoistIfLarge(mkLgrCat(loop, B[k]));
        for (let i = 0; i <= k; i++) {
          if (i === k || A[i][k].k === 'empty') continue;
          const Aik = hoistIfLarge(A[i][k]);
          A[i][k] = {k: 'empty'};
          for (let j = 0; j < k; j++) {
            if (A[k][j].k !== 'empty') {
              A[i][j] =
                  hoistIfLarge(mkLgrAlt(A[i][j], mkLgrCat(Aik, A[k][j])));
            }
          }
          if (B[k].k !== 'empty') {
            B[i] = hoistIfLarge(mkLgrAlt(B[i], mkLgrCat(Aik, B[k])));
          }
        }
      }
      const startLoop = hoistIfLarge(mkLgrStar(A[0][0]));
      A[0][0] = {k: 'empty'};
      let finalAst = B[0];
      if (finalAst.k !== 'empty') finalAst = mkLgrCat(startLoop, finalAst);
      const appendEndToAst = node => {
        if (!node || node.k === 'eps' || node.k === 'empty') return {k: 'END'};
        if (node.k === 'alt')
          return {k: 'alt', parts: node.parts.map(appendEndToAst)};
        if (node.k === 'cat')
          return {k: 'cat', items: [...node.items, {k: 'END'}]};
        return {k: 'cat', items: [node, {k: 'END'}]};
      };
      return {endAst: appendEndToAst(finalAst), helperLines};
    };
    const emitShieldedRejectLgr = (item, rName) => {
      const {allSets, colBySig, repCpOfCol} =
          partitionContextualRejectCols(item);
      const rDfa = compileContextualRejectDfa(item, repCpOfCol);
      if (rDfa.start < 0) {
        lines.push(`    <rule name="${xmlEsc(rName)}">`, '      <start/>', '    </rule>');
        return;
      }
      const colSets = buildInRepColSets(allSets, colBySig, repCpOfCol.length);
      const sinkIdx = rDfa.states.length;
      const lowered = lowerDfaToLgrAst(
          sinkIdx + 1, rDfa.start,
          q => q === sinkIdx || Boolean(rDfa.states[q].endAcc),
          (u, ci) => {
            if (u === sinkIdx) return sinkIdx;
            const dst = rDfa.states[u].next[ci];
            return dst < 0 ? sinkIdx : dst;
          },
          colSets, `${rName}_h`);
      if (!lowered) {
        lines.push(
            `    <rule name="${
                xmlEsc(
                    rName)}" comment="Vacuous within repertoire: never matches in-repertoire labels">`,
            '      <end/>', '      <char cp="0030"/>', '    </rule>');
        return;
      }
      if (lowered.helperLines.length > 0) lines.push(...lowered.helperLines);
      lines.push(`    <rule name="${xmlEsc(rName)}">`);
      lines.push('      <start/>');
      lines.push(...renderSeqOp(lowered.endAst, null, null, '      ', null));
      lines.push('    </rule>');
    };
    for (const item of rejects) {
      const rName = allocName(item.id, 'reject');
      if (item.shields && item.shields.length > 0) {
        emitShieldedRejectLgr(item, rName);
      } else {
        const sc = item.script || ruleset.script;
        const symParts = [];
        if (item.low.lookbehind)
          symParts.push(parseLowSymbolic(
              item.low.lookbehind, 'ctx', sc, ruleset.charAliases));
        symParts.push(parseLowSymbolic(
            item.low.match, `${item.tag} ${item.id || ''}`, sc,
            ruleset.charAliases));
        if (item.low.lookahead)
          symParts.push(parseLowSymbolic(
              item.low.lookahead, 'ctx', sc, ruleset.charAliases));
        const parsedMatch =
            symParts.length === 1 ? symParts[0] : {k: 'cat', items: symParts};
        const rawMatch = prepareLgrAst(parsedMatch, null);
        lines.push(`    <rule name="${xmlEsc(rName)}">`);
        lines.push(...renderSeqOp(rawMatch, null, null, '      ', null));
        lines.push('    </rule>');
      }
      rejectActions.push(
          `    <action disp="invalid" match="${xmlEsc(rName)}"/>`);
    }
    if (accepts.length > 0) {
      const dfa = compileWfDfa(
          accepts,
          buildProverAlphabet(accepts.map(a => a.matchNfa), [], null));
      const colSets = buildInRepColSets(dfa.allSets, dfa.colBySig, dfa.C);
      const lowered = lowerDfaToLgrAst(
          dfa.states.length, dfa.startIdx, q => Boolean(dfa.states[q].valid),
          (u, ci) => dfa.states[u].colNext[ci], colSets, 'wf_h');
      if (!lowered) {
        lines.push(
            '    <rule name="whole-label-evaluation" comment="Always-failing: no accepting path within repertoire">',
            '      <end/>',
            '      <char cp="0030"/>',
            '    </rule>');
        acceptRuleNames.push('whole-label-evaluation');
      } else {
        if (lowered.helperLines.length > 0) {
          lines.push(...lowered.helperLines);
        }
        lines.push(`    <rule name="wf_q${dfa.startIdx}">`);
        lines.push(...renderSeqOp(lowered.endAst, null, null, '      ', null));
        lines.push('    </rule>');
        lines.push('    <rule name="domain_label">');
        lines.push('      <start/>');
        lines.push(`      <rule by-ref="wf_q${dfa.startIdx}"/>`);
        lines.push('    </rule>');
        acceptRuleNames.push('domain_label');
      }
    }
    lines.push(
        '',
        '    <!-- Disposition waterfall (rejects first, blocked variants, then full-label accepts, fail-closed) -->');
    lines.push(...rejectActions);
    if (acceptRuleNames.length > 0) {
      for (const aName of acceptRuleNames) {
        if (hasBlockedVariants) {
          lines.push(`    <action disp="blocked" any-variant="blocked" match="${
              xmlEsc(aName)}"/>`);
        }
        lines.push(`    <action disp="valid" match="${xmlEsc(aName)}"/>`);
      }
      lines.push(
          '    <action disp="invalid" comment="Fail-closed: reject labels not matching any accept grammar"/>');
    } else {
      if (hasBlockedVariants) {
        lines.push('    <action disp="blocked" any-variant="blocked"/>');
      }
      lines.push(
          '    <action disp="valid" comment="Valid when no reject rule matched"/>');
    }
  } else {
    if (hasBlockedVariants) {
      lines.push('    <action disp="blocked" any-variant="blocked"/>');
    }
    lines.push(
        '    <action disp="valid" comment="No validation block declared"/>');
  }

  lines.push('  </rules>');

  if (contextualNormSummary.length > 0) {
    lines.push(
        '',
        '  <!-- Out of RFC 7940 protocol scope (contextual <keep> / <replace> normalization passes):');
    for (const note of contextualNormSummary) {
      lines.push(`       • ${note.replace(/--/g, '—')}`);
    }
    lines.push('  -->');
  }

  lines.push('</lgr>');
  const rawXml = lines.join('\n') + '\n';
  return maxCols > 0 ? formatXmlForWidth(rawXml, maxCols) : rawXml;
}

export {toDoNotEmit, toLGR};
