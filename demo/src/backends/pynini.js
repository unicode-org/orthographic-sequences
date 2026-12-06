/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * backends/pynini.js: Pynini (Python OpenFst) lowering and NFC composer.
 */

import {
  astChars,
  astFixedLength,
  astUsesBoundary,
  collectReachableDecls,
  isInlineVisibleSingletonSet,
  parseLowSymbolic,
  parseSeqPattern,
  unfoldCharSetInheritance,
  walkAst,
} from '../ast.js';
import {
  KEY_TO_BLOCK,
  NONCHARACTER_SET,
  chr,
  formatOrthTagHeader,
  fromCps,
  hex4,
  isScalar,
  isVisibleStandalone,
  setCps,
  setDiff,
  setHas,
  setIntersect,
  setSize,
  toCps,
  wrapCommentWords,
} from '../core.js';
import {
  analyzeRewritePasses,
  blockProtectableSet,
  canElidePostBlockDoNotEmit,
  computeBlockOverlap,
  computeBlockWrappedMap,
} from '../ir_analysis.js';
import {findScriptMetaByCode, getNfcCompTables, isTrueNonZeroCcc} from '../unicode.js';

const PY_RESERVED = new Set([
  'False',
  'None',
  'True',
  'and',
  'as',
  'assert',
  'async',
  'await',
  'break',
  'class',
  'continue',
  'def',
  'del',
  'elif',
  'else',
  'except',
  'finally',
  'for',
  'from',
  'global',
  'if',
  'import',
  'in',
  'is',
  'lambda',
  'nonlocal',
  'not',
  'or',
  'pass',
  'raise',
  'return',
  'try',
  'while',
  'with',
  'yield',
  'functools',
  'pynini',
  'pynutil',
  'utf8',
  'byte',
  'sigma',
  'sigma_star',
  'byte_star',
  'char_range',
  'nfc',
  'do_not_emit',
  'bos',
  'eos',
  'bounded',
  'any_tok',
  'span_l',
  'span_r',
  'sub_span',
  'erase_span',
  'erase_bounded_span',
  'rejected',
  'accepted',
  'validation',
  'visual',
  'reading',
  'index',
  'matching',
  'skeleton',
  'visual_norm',
  'reading_norm',
  'matching_norm',
  'skeleton_norm',
  'replace',
  'nfc_stages',
  'escape_nul',
  'unescape_nul',
  'map',
  'chr',
  'ord',
  'range',
]);

// OpenFST byte-mode treats byte 0x00 as epsilon; U+0000 is mapped losslessly to
// Plane-16 noncharacter U+10FFFE via `escape_nul` / `unescape_nul` (§6.9).
const PY_NUL_SURROGATE = 0x10FFFE;

/** Formats scalar `cp` as a Python `\uXXXX` or `\UXXXXXXXX` escape. */
const pyHexEsc = cp =>
    (cp <= 0xFFFF ? '\\u' + cp.toString(16).padStart(4, '0') :
                    '\\U' + cp.toString(16).padStart(8, '0'));

/**
 * Formats scalar sequence `cps` as a Python double-quoted string literal,
 * mapping NUL to `PY_NUL_SURROGATE`.
 * @param {!Array<number>} cps
 * @return {string}
 */
function pyRawStr(cps) {
  return '"' +
      cps.map(rawCp => {
           const cp = rawCp === 0 ? PY_NUL_SURROGATE : rawCp;
           if (cp === 0x5C) return '\\\\';
           if (cp === 0x22) return '\\"';
           if (cp === 0x0A) return '\\n';
           if (cp === 0x0D) return '\\r';
           if (cp === 0x09) return '\\t';
           if ((cp >= 0x20 && cp <= 0x7E) ||
               (cp > 0x7F && isVisibleStandalone(cp)))
             return chr(cp);
           return pyHexEsc(cp);
         })
          .join('') +
      '"';
}

/**
 * Formats scalar sequence `cps` for a Pynini `string_map` entry with bracket
 * escaping.
 * @param {!Array<number>} cps
 * @return {string}
 */
function pyStringMapStr(cps) {
  return '"' +
      cps.map(rawCp => {
           const cp = rawCp === 0 ? PY_NUL_SURROGATE : rawCp;
           if (cp === 0x5C) return '\\\\\\\\';
           if (cp === 0x5B) return '\\\\[';
           if (cp === 0x5D) return '\\\\]';
           if (cp === 0x22) return '\\"';
           if (cp === 0x0A) return '\\n';
           if (cp === 0x0D) return '\\r';
           if (cp === 0x09) return '\\t';
           if ((cp >= 0x20 && cp <= 0x7E) ||
               (cp > 0x7F && isVisibleStandalone(cp)))
             return chr(cp);
           return pyHexEsc(cp);
         })
          .join('') +
      '"';
}

/**
 * Formats single scalar `cp` as a Pynini string or `pynini.escape(...)` token.
 * @param {number} cp
 * @return {string}
 */
function pyCharToken(cp) {
  if (cp === 0x5B || cp === 0x5D || cp === 0x5C)
    return `pynini.escape(${pyRawStr([cp])})`;
  return pyRawStr([cp]);
}

/**
 * Synthesizes a script-aware Pynini `nfc` transducer over the active scalar
 * repertoire of `ruleset` (canonical NFD decompositions, ascending CCC mark
 * ordering across arbitrary-length mark runs, and primary NFC compositions).
 * @param {*} ruleset
 * @param {function(string, string): string} allocIdent
 * @return {{lines: !Array<string>, isStaged: boolean}}
 */
function buildPyniniNfcLines(ruleset, allocIdent) {
  let defaultIdentSeq = 0;
  if (typeof allocIdent !== 'function') {
    allocIdent = (p) => `${p}_${++defaultIdentSeq}`;
  }
  const activeSet = new Set();
  if (ruleset.script) {
    const sMeta = findScriptMetaByCode(ruleset.script);
    if (sMeta && sMeta.range) {
      for (const [lo, hi] of sMeta.range) {
        if (hi - lo > 4096) continue;
        for (let cp = lo; cp <= hi; cp++) {
          if (isScalar(cp)) activeSet.add(cp);
        }
      }
    }
  }
  const addRanges = ranges => {
    // Skip unusually wide character sets (> 4,096 code points) whose spans
    // would pull unrelated scripts into the local NFC transducer.
    if (!ranges || setSize(ranges) > 4096) return;
    for (const [lo, hi] of ranges) {
      for (let cp = lo; cp <= hi; cp++) {
        if (isScalar(cp)) activeSet.add(cp);
      }
    }
  };
  const visitAst = ast => {
    if (!ast) return;
    walkAst(ast, n => {
      if (n.k === 'lit' && isScalar(n.cp))
        activeSet.add(n.cp);
      else if (n.k === 'set')
        addRanges(n.set);
    });
  };
  for (const ranges of ruleset.classes.values()) addRanges(ranges);
  for (const ast of ruleset.defs.values()) visitAst(ast);
  for (const bKey of ['wf', 'vn', 'rn', 'in', 'sk']) {
    for (const it of ruleset[bKey]) {
      if (it.beforeAst) visitAst(it.beforeAst);
      if (it.matchAst) visitAst(it.matchAst);
      if (it.afterAst) visitAst(it.afterAst);
      if (it.toCps) {
        for (const cp of it.toCps) {
          if (isScalar(cp)) activeSet.add(cp);
        }
      }
    }
  }
  if (ruleset.doNotEmit && ruleset.doNotEmit.entries) {
    for (const e of ruleset.doNotEmit.entries) {
      for (const cp of e.from) activeSet.add(cp);
      for (const cp of e.to) activeSet.add(cp);
    }
  }
  // Close under NFD decomposition, script-block composition exclusions whose
  // NFD components are active, and primary 2-scalar NFC composition.
  for (const cp of Array.from(activeSet)) {
    for (const d of toCps(chr(cp).normalize('NFD'))) activeSet.add(d);
  }
  // If any non-zero-CCC Combining Diacritical Mark (U+0300..U+036F) is active
  // in an unscripted or Latin ruleset, include ASCII Latin letters so bare
  // base+mark inputs compose under NFC (without pulling Latin into Devanagari
  // via U+0953/U+0954 singleton decompositions to U+0300/U+0301).
  if (!ruleset.script || ruleset.script === 'Latn') {
    let hasCombiningDiacritical = false;
    for (let cp = 0x0300; cp <= 0x036F; cp++) {
      if (activeSet.has(cp) && isTrueNonZeroCcc(cp)) {
        hasCombiningDiacritical = true;
        break;
      }
    }
    if (hasCombiningDiacritical) {
      for (let cp = 0x41; cp <= 0x5A; cp++) activeSet.add(cp);
      for (let cp = 0x61; cp <= 0x7A; cp++) activeSet.add(cp);
    }
  }
  // Include Script=Inherited non-zero-CCC combining marks on all scripts
  // (Combining Diacritical Marks Extended U+1AB0..1AFF and Supplement
  // U+1DC0..1DFF — excluding Balinese/Sundanese/Batak/Lepcha U+1B00..1DBF).
  for (const [rLo, rHi] of [
    [0x0300, 0x036F], [0x1AB0, 0x1AFF], [0x1DC0, 0x1DFF],
    [0x20D0, 0x20FF], [0xFE20, 0xFE2F],
  ]) {
    for (let cp = rLo; cp <= rHi; cp++) {
      if (isScalar(cp) && isTrueNonZeroCcc(cp)) activeSet.add(cp);
    }
  }
  const isIndicScript = ['Deva', 'Beng', 'Guru', 'Gujr', 'Orya', 'Taml', 'Telu', 'Knda', 'Mlym', 'Sinh', 'Shrd', 'Gran', 'Tirh'].includes(ruleset.script);
  if (isIndicScript) {
    for (const [rLo, rHi] of [[0x0951, 0x0954], [0x1CD0, 0x1CF9]]) {
      for (let cp = rLo; cp <= rHi; cp++) {
        if (isScalar(cp) && isTrueNonZeroCcc(cp)) activeSet.add(cp);
      }
    }
  }
  const targetScriptRanges = (ruleset.script && findScriptMetaByCode(ruleset.script)) ?
      findScriptMetaByCode(ruleset.script).range : null;
  const isAllowedScriptCp = cp => {
    if (!targetScriptRanges) return true;
    if (targetScriptRanges.some(([lo, hi]) => cp >= lo && cp <= hi)) return true;
    if (isTrueNonZeroCcc(cp) && (
        (cp >= 0x0300 && cp <= 0x036F) ||
        (cp >= 0x1AB0 && cp <= 0x1AFF) ||
        (cp >= 0x1DC0 && cp <= 0x1DFF) ||
        (cp >= 0x20D0 && cp <= 0x20FF) ||
        (cp >= 0xFE20 && cp <= 0xFE2F) ||
        (isIndicScript && ((cp >= 0x0951 && cp <= 0x0954) || (cp >= 0x1CD0 && cp <= 0x1CF9)))
    )) return true;
    return false;
  };
  const allowCombDiaBlock = !ruleset.script || ruleset.script === 'Latn' ||
      ruleset.script === 'Cyrl' || ruleset.script === 'Grek';
  const pageBases = new Set();
  for (const cp of activeSet) {
    if (cp >= 0x00C0 && cp !== 0x00D7 && cp !== 0x00F7 &&
        !(cp >= 0x2000 && cp <= 0x2BFF)) {
      // Do not pull all of U+0300..U+036F solely from CCC=0 CGJ (U+034F) or
      // non-Latin singleton decompositions (U+0953/U+0954), and do not pull
      // Latin-1 / symbol blocks from punctuation/currency code points.
      if (cp >= 0x0300 && cp <= 0x036F &&
          (!allowCombDiaBlock || !isTrueNonZeroCcc(cp))) {
        continue;
      }
      pageBases.add(cp & ~0x7F);
    }
  }
  for (const base of pageBases) {
    const isCjkCompat = base >= 0xF900 && base <= 0xFAFF;
    const isScriptBlock =
        (base >= 0x0380 ||
         (base === 0x0300 &&
          (ruleset.script === 'Latn' || ruleset.script === 'Cyrl' ||
           ruleset.script === 'Grek'))) &&
        !isCjkCompat &&
        !(base >= 0x1AB0 && base <= 0x1AFF) &&
        !(base >= 0x1DC0 && base <= 0x1DFF) &&
        !(base >= 0x20D0 && base <= 0x20FF) &&
        !(base >= 0xFE00 && base <= 0xFE2F);
    for (let cp = base; cp <= base + 0x7F; cp++) {
      if (!isScalar(cp) || (cp >= 0xAC00 && cp <= 0xD7A3)) continue;
      if (!isAllowedScriptCp(cp)) continue;
      const ch = chr(cp);
      const nfd = ch.normalize('NFD');
      if (nfd !== ch &&
          (!isCjkCompat || toCps(nfd).some(d => activeSet.has(d)))) {
        activeSet.add(cp);
        for (const d of toCps(nfd)) activeSet.add(d);
      } else if (isScriptBlock && isTrueNonZeroCcc(cp)) {
        activeSet.add(cp);
      }
    }
  }
  const {startersBySecond} = getNfcCompTables();
  let addedComp = true;
  while (addedComp) {
    addedComp = false;
    for (const m of Array.from(activeSet)) {
      const stSet = startersBySecond.get(m);
      if (!stSet) continue;
      for (const s of stSet) {
        if (!activeSet.has(s)) continue;
        const compCps = toCps((chr(s) + chr(m)).normalize('NFC'));
        if (compCps.length === 1 && !activeSet.has(compCps[0])) {
          activeSet.add(compCps[0]);
          addedComp = true;
        }
      }
    }
  }

  const activeCps = Array.from(activeSet).sort((a, b) => a - b);

  const marks = activeCps.filter(cp => isTrueNonZeroCcc(cp) && chr(cp).normalize('NFD') === chr(cp)).sort((a, b) => {
    const ca = chr(a);
    const cb = chr(b);
    if ((ca + cb).normalize('NFD') !== ca + cb) return 1;
    if ((cb + ca).normalize('NFD') !== cb + ca) return -1;
    return a - b;
  });
  const rankGroups = [];
  const markRankOf = new Map();
  for (let i = 0; i < marks.length; i++) {
    if (i === 0) {
      rankGroups.push([marks[i]]);
    } else {
      const prev = chr(marks[i - 1]);
      const cur = chr(marks[i]);
      if ((prev + cur).normalize('NFD') !== prev + cur ||
          (cur + prev).normalize('NFD') !== cur + prev) {
        rankGroups.push([marks[i]]);
      } else {
        rankGroups[rankGroups.length - 1].push(marks[i]);
      }
    }
    markRankOf.set(marks[i], rankGroups.length - 1);
  }

  const decompPairs = [];
  const compRounds = [];  // roundIdx -> {adjPairs, spanByMark: Map<string, {rk,
                          // p1, byMid: Map<string, Array<[number, number]>>}>}
  const ensureRound = rIdx => {
    while (compRounds.length <= rIdx) {
      compRounds.push({adjPairs: [], spanByMark: new Map()});
    }
    return compRounds[rIdx];
  };
  const midExprVars = new Map();
  const getMidExprVar = midExpr => {
    if (midExprVars.has(midExpr)) return midExprVars.get(midExpr).v;
    const v = allocIdent(`_nfc_mid_${midExprVars.size + 1}`, 'nfc');
    midExprVars.set(midExpr, {v, line: `${v} = (${midExpr}).optimize()`});
    return v;
  };
  const rankAllVars = new Map();
  const getRankAllVar = r => {
    if (rankAllVars.has(r)) return rankAllVars.get(r);
    const grp = rankGroups[r];
    const v = allocIdent(`_nfc_rank_${r + 1}`, 'nfc');
    const expr = grp.length === 1 ?
        `pynini.accep(${pyCharToken(grp[0])})` :
        `pynini.union(${grp.map(pyCharToken).join(', ')}).optimize()`;
    rankAllVars.set(r, {v, line: `${v} = ${expr}`});
    return rankAllVars.get(r);
  };
  for (const cp of activeCps) {
    if (cp >= 0xAC00 && cp <= 0xD7A3) {
      const nfdCps = toCps(chr(cp).normalize('NFD'));
      decompPairs.push([[cp], nfdCps]);
      continue;
    }
    const ch = chr(cp);
    const nfd = ch.normalize('NFD');
    if (nfd === ch) continue;
    const nfdCps = toCps(nfd);
    decompPairs.push([[cp], nfdCps]);
    if (ch.normalize('NFC') === ch && nfdCps.length >= 2) {
      const preCps = toCps(fromCps(nfdCps.slice(0, -1)).normalize('NFC'));
      if (preCps.length !== 1) continue;
      const p0 = preCps[0];
      const p1 = nfdCps[nfdCps.length - 1];
      const roundObj = ensureRound(nfdCps.length - 2);
      const m2Rank = markRankOf.get(p1);
      const bridgeParts = [];
      if (m2Rank !== undefined && m2Rank > 0) {
        for (let r = 0; r < m2Rank; r++) {
          const grp = rankGroups[r];
          const nonComp = [];
          for (const lm of grp) {
            const slm = chr(p0) + chr(lm);
            if (slm.normalize('NFC') === slm) nonComp.push(lm);
          }
          if (nonComp.length === 0) continue;
          const allRef = getRankAllVar(r).v;
          if (nonComp.length === grp.length) {
            bridgeParts.push(`${allRef}.star`);
          } else {
            const ncExpr = nonComp.length === 1 ?
                `pynini.accep(${pyCharToken(nonComp[0])})` :
                `pynini.union(${nonComp.map(pyCharToken).join(', ')})`;
            bridgeParts.push(`(${ncExpr} + ${allRef}.star).ques`);
          }
        }
      }
      if (bridgeParts.length === 0) {
        roundObj.adjPairs.push([[p0, p1], [cp]]);
      } else {
        const midVar = getMidExprVar(bridgeParts.join(' + '));
        const mKey = `${m2Rank}:${p1}`;
        let mGroup = roundObj.spanByMark.get(mKey);
        if (!mGroup) {
          mGroup = {rk: m2Rank, p1, byMid: new Map()};
          roundObj.spanByMark.set(mKey, mGroup);
        }
        let pairs = mGroup.byMid.get(midVar);
        if (!pairs) {
          pairs = [];
          mGroup.byMid.set(midVar, pairs);
        }
        pairs.push([p0, cp]);
      }
    }
  }
  // Algorithmic Hangul Jamo L+V -> LV and LV+T -> LVT composition when Jamo
  // code points participate in the active repertoire.
  const activeL = activeCps.filter(c => c >= 0x1100 && c <= 0x1112);
  const activeV = activeCps.filter(c => c >= 0x1161 && c <= 0x1175);
  const activeT = activeCps.filter(c => c >= 0x11A8 && c <= 0x11C2);
  const activeLv = new Set(activeCps.filter(
      c => c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 === 0));
  if (activeL.length > 0 && activeV.length > 0) {
    const r0 = ensureRound(0);
    for (const lCp of activeL) {
      for (const vCp of activeV) {
        const lvCp = 0xAC00 + (lCp - 0x1100) * 588 + (vCp - 0x1161) * 28;
        r0.adjPairs.push([[lCp, vCp], [lvCp]]);
        activeLv.add(lvCp);
      }
    }
  }
  if (activeLv.size > 0 && activeT.length > 0) {
    const r1 = ensureRound(1);
    for (const lvCp of Array.from(activeLv).sort((a, b) => a - b)) {
      for (const tCp of activeT) {
        const lvtCp = lvCp + (tCp - 0x11A7);
        r1.adjPairs.push([[lvCp, tCp], [lvtCp]]);
      }
    }
  }

  const hasSpanExprs = compRounds.some(cr => cr.spanByMark.size > 0);
  // Always keep a staged list whenever CCC sorting is needed (`rankGroups > 1`)
  // so OpenFST never composes multiple iterated CCC transducers into one FST.
  const isStaged = rankGroups.length > 1 || marks.length > 16 || hasSpanExprs;
  if (rankGroups.length > 1) {
    for (let r = 0; r < rankGroups.length; r++) getRankAllVar(r);
  }
  const out = [
    '',
    '# Canonical NFC transducer (exact for the ruleset\'s script, referenced characters, and inherited marks)',
  ];
  for (const [, info] of Array.from(rankAllVars.entries())
           .sort((a, b) => a[0] - b[0])) {
    out.push(info.line);
  }
  for (const info of midExprVars.values()) {
    out.push(info.line);
  }
  const stageVars = [];
  if (decompPairs.length > 0) {
    const dVar = allocIdent('_nfc_decomp', 'nfc');
    const entries =
        decompPairs
            .map(([a, b]) => `(${pyStringMapStr(a)}, ${pyStringMapStr(b)})`)
            .join(', ');
    out.push(`${dVar} = pynini.cdrewrite(pynini.string_map([${
        entries}]), "", "", byte_star)`);
    stageVars.push(dVar);
  }
  // Stable LSB-to-MSB binary radix sort over the R CCC rank buckets using
  // right-to-left `delete(h) + lo+ + insert(h)` (`direction="rtl"`). Consuming
  // `h` before inserting eliminates input-epsilon speculative fanout during
  // OpenFST composition, and binary radix cuts passes from R-1 to ceil(log2 R).
  if (rankGroups.length > 1) {
    const nBits = Math.ceil(Math.log2(rankGroups.length));
    for (let b = 0; b < nBits; b++) {
      const loRankVars = [];
      const hiCps = [];
      for (let r = 0; r < rankGroups.length; r++) {
        if ((r & (1 << b)) === 0) {
          loRankVars.push(getRankAllVar(r).v);
        } else {
          hiCps.push(...rankGroups[r]);
        }
      }
      if (loRankVars.length === 0 || hiCps.length === 0) continue;
      const loVar = allocIdent(`_nfc_lo_${b + 1}`, 'nfc');
      const loUnion = loRankVars.length === 1 ?
          loRankVars[0] :
          `(${loRankVars.join(' | ')})`;
      out.push(`${loVar} = ${loUnion}.plus.optimize()`);
      const cVar = allocIdent(`_nfc_ccc_${b + 1}`, 'nfc');
      if (hiCps.length === 1) {
        const hTok = pyCharToken(hiCps[0]);
        out.push(`${cVar} = pynini.cdrewrite((pynutil.delete(${hTok}) + ${
            loVar} + pynutil.insert(${
            hTok})).optimize(), "", "", byte_star, direction="rtl").optimize()`);
      } else {
        const hList = hiCps.map(pyCharToken).join(', ');
        out.push(`${
            cVar} = pynini.cdrewrite(pynini.union(*[pynutil.delete(h) + ${
            loVar} + pynutil.insert(h) for h in [${
            hList}]]).optimize(), "", "", byte_star, direction="rtl").optimize()`);
      }
      stageVars.push(`*([${cVar}] * 29)`);
    }
  }
  for (let roundIdx = 0; roundIdx < compRounds.length; roundIdx++) {
    const {adjPairs, spanByMark} = compRounds[roundIdx];
    if (adjPairs.length === 0 && spanByMark.size === 0) continue;
    if (adjPairs.length > 0) {
      const pVar = allocIdent(
          roundIdx === 0 ? '_nfc_comp' : `_nfc_comp_${roundIdx + 1}`, 'nfc');
      const entries =
          adjPairs
              .map(([a, b]) => `(${pyStringMapStr(a)}, ${pyStringMapStr(b)})`)
              .join(', ');
      out.push(`${pVar} = pynini.cdrewrite(pynini.string_map([${
          entries}]), "", "", byte_star)`);
      stageVars.push(pVar);
    }
    // Emit one cdrewrite pass per target mark `p1` (ordered by ascending CCC
    // rank) so every branch inside a single `cdrewrite` starts with a distinct
    // starter `p0` (zero output-delay ambiguity during FST determinization).
    const sortedMarks = Array.from(spanByMark.values())
                            .sort((a, b) => (a.rk - b.rk) || (a.p1 - b.p1));
    for (const {p1, byMid} of sortedMarks) {
      const hexP1 = p1.toString(16).toUpperCase().padStart(4, '0');
      const sVar = allocIdent(
          roundIdx === 0 ? `_nfc_span_${hexP1}` :
                           `_nfc_span_${roundIdx + 1}_${hexP1}`,
          'nfc');
      const exprs = [];
      for (const [midVar, pairs] of byMid.entries()) {
        const headExpr = pairs.length === 1 ?
            `pynini.cross(${pyCharToken(pairs[0][0])}, ${
                pyCharToken(pairs[0][1])})` :
            `pynini.string_map([${
                pairs
                    .map(
                        ([a, b]) =>
                            `(${pyStringMapStr([a])}, ${pyStringMapStr([b])})`)
                    .join(', ')}])`;
        exprs.push(
            `${headExpr} + ${midVar} + pynutil.delete(${pyCharToken(p1)})`);
      }
      const spanTau = exprs.length === 1 ?
          exprs[0] :
          `pynini.union(${exprs.join(', ')}).rmepsilon()`;
      out.push(`${sVar} = pynini.cdrewrite(${spanTau}, "", "", byte_star)`);
      stageVars.push(sVar);
    }
  }
  if (stageVars.length === 0) {
    out.push('nfc = sigma_star');
  } else if (stageVars.length === 1 && !isStaged) {
    out.push(`nfc = ${stageVars[0]}.optimize()`);
  } else if (isStaged) {
    out.push(`nfc_stages = [${stageVars.join(', ')}]`);
  } else {
    out.push(`nfc = (${stageVars.join(' @ ')}).optimize()`);
  }
  return {lines: out, isStaged: isStaged && stageVars.length > 0};
}

/**
 * Compiles `ruleset` to a Nisaba-style Pynini FST grammar (§6.9) using
 * byte-mode `utf8.VALID_UTF8_CHAR`.  The generated code is a straight-line
 * sequence of `pynini.cdrewrite` / `pynini.string_map` compositions, with
 * `lambda` helpers for char-range construction and mark-dedup batching.
 * @param {*} ruleset
 * @param {*} opts
 * @return {*}
 */
function toPynini(ruleset, opts) {
  if (!ruleset) return '';
  const maxCols = opts && opts.maxCols !== undefined ? opts.maxCols : 96;
  const usedIdents = new Set(PY_RESERVED);
  const identMap = new Map();
  let anonCounter = 1;
  const allocIdent = (raw, prefix) => {
    let base = raw && /^[A-Za-z_][A-Za-z0-9_]*$/.test(raw) ?
        raw :
        `${prefix}_${anonCounter++}`;
    if (usedIdents.has(base)) {
      let k = 2;
      while (usedIdents.has(`${base}_${k}`)) k++;
      base = `${base}_${k}`;
    }
    usedIdents.add(base);
    return base;
  };
  for (const entry of ruleset.topoNames)
    identMap.set(entry.id, allocIdent(entry.id, entry.kind));

  // Prune unreachable <set> and <pattern> declarations when active blocks
  // exist.
  const hasAnyActiveItems = ruleset.wf.length > 0 ||
      ['vn', 'rn', 'in', 'sk'].some(k => ruleset[k].length > 0);
  let pySeeds = null;
  if (hasAnyActiveItems) {
    pySeeds = new Set();
    const scanLowPat = (low, sc) => {
      if (!low) return;
      const ast = parseLowSymbolic(
          low, 'scan', sc || ruleset.script, ruleset.charAliases);
      walkAst(ast, n => {
        if ((n.k === 'ref' || n.k === 'set') && n.name) pySeeds.add(n.name);
      });
    };
    for (const it of ruleset.wf) {
      scanLowPat(it.low.lookbehind, it.script);
      scanLowPat(it.low.match, it.script);
      scanLowPat(it.low.lookahead, it.script);
    }
    for (const bKey of ['vn', 'rn', 'in', 'sk']) {
      for (const it of ruleset[bKey]) {
        scanLowPat(it.low.lookbehind, it.script);
        scanLowPat(it.low.match, it.script);
        scanLowPat(it.low.lookahead, it.script);
      }
    }
  }
  const reachableDecls = collectReachableDecls(ruleset, pySeeds);

  // Selectively inline visible standalone 1-letter <set>s (`ङ`, `र`, `क`, `ऽ`)
  // while keeping named variables for combining marks, invisible format/joiner
  // chars, and multi-character sets.
  const inlinedSingletons = new Map();
  if (hasAnyActiveItems) {
    for (const entry of ruleset.topoNames) {
      if (entry.kind !== 'set') continue;
      const flat = ruleset.classes.get(entry.id);
      if (isInlineVisibleSingletonSet(flat)) {
        inlinedSingletons.set(entry.id, flat[0][0]);
      }
    }
  }

  let needsCharRange = false;
  let needsBos = false;
  let needsEos = false;
  let needsBounded = false;
  let needsSpanMarkers = false;
  let needsSubSpan = false;
  let needsPlainSpanErase = false;
  let needsBoundedSpanErase = false;

  const formatRangesPy = (rawRanges, asFst) => {
    const ranges = [];
    for (const [lo, hi] of rawRanges) {
      if (lo === 0 && hi > 0) {
        ranges.push([0, 0], [1, hi]);
      } else {
        ranges.push([lo, hi]);
      }
    }
    if (ranges.length === 1 && ranges[0][0] === ranges[0][1]) {
      const tok = pyCharToken(ranges[0][0]);
      return asFst ? `pynini.accep(${tok})` : tok;
    }
    if (ranges.length === 1) {
      needsCharRange = true;
      return `char_range(${pyRawStr([ranges[0][0]])}, ${
          pyRawStr([ranges[0][1]])})`;
    }
    const parts = ranges.map(([lo, hi]) => {
      if (lo === hi) return pyCharToken(lo);
      needsCharRange = true;
      return `char_range(${pyRawStr([lo])}, ${pyRawStr([hi])})`;
    });
    if (parts.length === 2 && ranges[0][0] < ranges[0][1] &&
        ranges[1][0] < ranges[1][1]) {
      return `(${parts[0]} | ${parts[1]}).optimize()`;
    }
    return `pynini.union(${parts.join(', ')}).optimize()`;
  };

  const renderCsAstPy = (node, topLevel) => {
    if (node.k === 'bracket' || node.k === 'prop') {
      return formatRangesPy(node.set, topLevel);
    }
    if (node.k === 'char')
      return formatRangesPy([[node.cp, node.cp]], topLevel);
    if (node.k === 'id') {
      if (inlinedSingletons.has(node.name)) {
        const cp = inlinedSingletons.get(node.name);
        return formatRangesPy([[cp, cp]], topLevel);
      }
      return identMap.get(node.name);
    }
    if (node.k === 'op' && node.op === '|') {
      const rawNodes = [];
      const collectUnion = n => {
        if (n.k === 'op' && n.op === '|') {
          collectUnion(n.left);
          collectUnion(n.right);
        } else {
          rawNodes.push(n);
        }
      };
      collectUnion(node);
      if (rawNodes.every(n => n.k === 'char')) {
        return `pynini.union(${
            rawNodes.map(n => pyCharToken(n.cp)).join(', ')}).optimize()`;
      }
      const terms = rawNodes.map(n => renderCsAstPy(n, true));
      return `(${terms.join(' | ')}).optimize()`;
    }
    if (node.k === 'op' && node.op === '-') {
      const subs = [];
      let cur = node;
      while (cur.k === 'op' && cur.op === '-') {
        subs.unshift(cur.right);
        cur = cur.left;
      }
      const baseExpr = renderCsAstPy(cur, true);
      const subExpr = subs.length === 1 ?
          renderCsAstPy(subs[0], false) :
          `(${subs.map(s => renderCsAstPy(s, true)).join(' | ')}).optimize()`;
      return `pynini.difference(${baseExpr}, ${subExpr}).optimize()`;
    }
    return 'sigma';
  };

  const renderSeqPy = (node, selfId, parentVar, sentMap, protSet, forceFst) => {
    if (node.k === 'lit') {
      const tok = pyCharToken(node.cp);
      if (sentMap && sentMap.has(node.cp)) {
        return {
          code: `(pynini.accep(${tok}) | ${sentMap.get(node.cp)})`,
          isFst: true,
          prec: 3
        };
      }
      return forceFst ? {code: `pynini.accep(${tok})`, isFst: true, prec: 3} :
                        {code: tok, isFst: false, prec: 3};
    }
    if (node.k === 'START') {
      needsBos = true;
      return {code: 'bos', isFst: true, prec: 3};
    }
    if (node.k === 'END') {
      needsEos = true;
      return {code: 'eos', isFst: true, prec: 3};
    }
    if (node.k === 'set' || node.k === 'ref') {
      const name = node.name;

      if (name && ruleset.defs.has(name) && name !== selfId) {
        const patAst = ruleset.defs.get(name);
        if (sentMap && protSet &&
            setIntersect(astChars(patAst), protSet).length > 0) {
          return renderSeqPy(patAst, null, null, sentMap, protSet, true);
        }
        return {code: identMap.get(name), isFst: true, prec: 3};
      }
      if (name && name !== selfId && inlinedSingletons.has(name)) {
        const cp = inlinedSingletons.get(name);
        const tok = pyCharToken(cp);
        if (sentMap && sentMap.has(cp)) {
          return {
            code: `(pynini.accep(${tok}) | ${sentMap.get(cp)})`,
            isFst: true,
            prec: 3
          };
        }
        return forceFst ? {code: `pynini.accep(${tok})`, isFst: true, prec: 3} :
                          {code: tok, isFst: false, prec: 3};
      }
      const base = name ? (name === selfId ? parentVar : identMap.get(name)) :
                          formatRangesPy(node.set, true);
      const set = (name && ruleset.classes.get(name)) || node.set || [];
      const extras = [];
      if (sentMap) {
        for (const [cp, sv] of sentMap.entries())
          if (setHas(set, cp)) extras.push(sv);
      }
      return {
        code: extras.length ? `(${[base].concat(extras).join(' | ')})` : base,
        isFst: true,
        prec: 3
      };
    }
    if (node.k === 'q') {
      const sub =
          renderSeqPy(node.inner, selfId, parentVar, sentMap, protSet, true);
      const method =
          node.op === '?' ? 'ques' : (node.op === '*' ? 'star' : 'plus');
      const wrapped = sub.prec < 3 ? `(${sub.code})` : sub.code;
      return {code: `${wrapped}.${method}`, isFst: true, prec: 3};
    }
    if (node.k === 'cat') {
      // Collapse consecutive identical items (`dead_consonant dead_consonant
      // dead_consonant dead_consonant`) into `pynini.closure(x, N, N)`.
      const runs = [];
      for (const it of node.items) {
        const key = JSON.stringify(it);
        if (runs.length > 0 && runs[runs.length - 1].key === key) {
          runs[runs.length - 1].count++;
        } else {
          runs.push({it, key, count: 1});
        }
      }
      const rawParts = [];
      for (const run of runs) {
        if (run.count >= 3) {
          const subFst =
              renderSeqPy(run.it, selfId, parentVar, sentMap, protSet, true);
          rawParts.push({
            code: `pynini.closure(${subFst.code}, ${run.count}, ${run.count})`,
            isFst: true,
            prec: 3
          });
        } else {
          for (let c = 0; c < run.count; c++) {
            rawParts.push(renderSeqPy(
                run.it, selfId, parentVar, sentMap, protSet, false));
          }
        }
      }
      // Coalesce adjacent plain Python string literals (`"र" + "\u094d"` [◌्]
      // -> `"र\u094d"`).
      const isPlainPyStr = s => s.startsWith('"') && s.endsWith('"');
      const parts = [];
      for (const p of rawParts) {
        const prev = parts.length ? parts[parts.length - 1] : null;
        if (prev && !prev.isFst && !p.isFst && isPlainPyStr(prev.code) &&
            isPlainPyStr(p.code)) {
          prev.code = prev.code.slice(0, -1) + p.code.slice(1);
        } else {
          parts.push({code: p.code, isFst: p.isFst, prec: p.prec});
        }
      }
      if (forceFst && !parts.some(p => p.isFst)) {
        parts[0] = {
          code: `pynini.accep(${parts[0].code})`,
          isFst: true,
          prec: 3
        };
      }
      if (parts.length === 1) return parts[0];
      const code =
          parts.map(p => (p.prec < 2 ? `(${p.code})` : p.code)).join(' + ');
      return {code, isFst: parts.some(p => p.isFst), prec: 2};
    }
    if (node.k === 'alt') {
      const parts = node.parts.map(
          it => renderSeqPy(it, selfId, parentVar, sentMap, protSet, false));
      if (parts.every(p => !p.isFst)) {
        return {
          code: `pynini.union(${parts.map(p => p.code).join(', ')})`,
          isFst: true,
          prec: 3
        };
      }
      // Python evaluates `"क" | "ख" | virama` left to right, so
      // `str | str` raises TypeError.  Wrap the first operand.
      if (!parts[0].isFst && !parts[1].isFst) {
        parts[0] = renderSeqPy(
            node.parts[0], selfId, parentVar, sentMap, protSet, true);
      }
      return {
        code: parts.map(p => (p.prec < 1 ? `(${p.code})` : p.code)).join(' | '),
        isFst: true,
        prec: 1
      };
    }
    throw new Error(node.k);
  };

  // Pre-build reachable <set> and <pattern> declarations in topological order.
  // Undirected EDGE-containing <pattern>s are specialized per rule context in
  // `item.low`, so they have no standalone direction-free FST definition.
  const declLines = [];
  for (const entry of ruleset.topoNames) {
    if (!reachableDecls.has(entry.id) || inlinedSingletons.has(entry.id))
      continue;
    if (entry.kind === 'pattern' && ruleset.edgePatterns &&
        ruleset.edgePatterns.has(entry.id)) {
      continue;
    }
    const pyId = identMap.get(entry.id);
    if (entry.kind === 'set') {
      const unfoldedAst = unfoldCharSetInheritance(
          entry.rec, entry.id, ruleset.script, ruleset.charAliases,
          {unicodeVersion: ruleset.unicodeVersion});
      declLines.push(`${pyId} = ${renderCsAstPy(unfoldedAst, true)}`);
    } else {
      const emitPyPatternChain = (rec, outVar) => {
        const pAst = parseSeqPattern(
            rec.a.match, name => ({k: 'ref', name}), `pattern ${entry.id}`,
            rec.script || ruleset.script, false, false, ruleset.charAliases);
        let usesSelf = false;
        walkAst(pAst, n => {
          if (n.k === 'ref' && n.name === entry.id) usesSelf = true;
        });
        let parentVar = null;
        if (usesSelf && rec.prev) {
          parentVar = allocIdent(`${entry.id}_parent`, 'pat');
          emitPyPatternChain(rec.prev, parentVar);
        }
        const rendered =
            renderSeqPy(pAst, entry.id, parentVar, null, null, true);
        declLines.push(`${outVar} = (${rendered.code}).optimize()`);
      };
      emitPyPatternChain(entry.rec, pyId);
    }
  }

  // Lower <validation> directly over `sigma_star` without `[BOS]`/`[EOS]`
  // markers whenever `START`/`END` appear at leading/trailing anchor positions
  // (falling back to `bounded` otherwise).
  const isBoundFree = n => {
    const b = astUsesBoundary(n, ruleset.defs);
    return !b.start && !b.end;
  };
  const renderCorePy = n => {
    const e = renderSeqPy(n, null, null, null, null, true);
    return e.prec < 2 ? `(${e.code})` : e.code;
  };
  const tryLowerRejectBoundFree = (n, starVar) => {
    const sVar = starVar || 'sigma_star';
    if (isBoundFree(n)) return `${sVar} + ${renderCorePy(n)} + ${sVar}`;
    if (n.k === 'alt') {
      const sub = n.parts.map(p => tryLowerRejectBoundFree(p, sVar));
      if (sub.every(Boolean)) return sub.map(s => `(${s})`).join(' | ');
      return null;
    }
    if (n.k === 'cat' && n.items.length >= 2) {
      const first = n.items[0];
      const last = n.items[n.items.length - 1];
      const midItems = n.items.slice(1, -1);
      const restRight = n.items.length === 2 ?
          n.items[1] :
          {k: 'cat', items: n.items.slice(1)};
      const restLeft = n.items.length === 2 ?
          n.items[0] :
          {k: 'cat', items: n.items.slice(0, -1)};
      if (first.k === 'START' && last.k === 'END' &&
          midItems.every(isBoundFree)) {
        if (midItems.length === 0) return 'pynini.accep("")';
        const midAst =
            midItems.length === 1 ? midItems[0] : {k: 'cat', items: midItems};
        return renderSeqPy(midAst, null, null, null, null, true).code;
      }
      if (first.k === 'START' && isBoundFree(restRight)) {
        return `${renderCorePy(restRight)} + ${sVar}`;
      }
      if (last.k === 'END' && isBoundFree(restLeft)) {
        return `${sVar} + ${renderCorePy(restLeft)}`;
      }
      if (first.k === 'alt' && isBoundFree(restRight)) {
        const nonStart = first.parts.filter(p => p.k !== 'START');
        if (nonStart.length < first.parts.length &&
            nonStart.every(isBoundFree)) {
          const pAst =
              nonStart.length === 1 ? nonStart[0] : {k: 'alt', parts: nonStart};
          return `(${sVar} + ${renderCorePy(pAst)}).ques + ${
              renderCorePy(restRight)} + ${sVar}`;
        }
      }
      if (last.k === 'alt' && isBoundFree(restLeft)) {
        const nonEnd = last.parts.filter(p => p.k !== 'END');
        if (nonEnd.length < last.parts.length && nonEnd.every(isBoundFree)) {
          const qAst =
              nonEnd.length === 1 ? nonEnd[0] : {k: 'alt', parts: nonEnd};
          return `${sVar} + ${renderCorePy(restLeft)} + (${
              renderCorePy(qAst)} + ${sVar}).ques`;
        }
      }
    }
    return null;
  };

  const wfLines = [];
  const hasPyWf = ruleset.wf.length > 0 ||
      Boolean(ruleset.declaredBlocks && ruleset.declaredBlocks.wf);
  const pyHasAccept = hasPyWf && ruleset.wf.some(x => x.tag === 'accept');
  // When <accept> exists, `accepted ⊆ sigma_star` already enforces UTF-8
  // validity and UTF-8 is self-synchronizing, so `reject_i` / `keep_span_i`
  // can use compact 1-state `byte_star` and subtract sequentially from
  // `accepted` without building a global `rejected` product DFA.
  const wfStarVar = pyHasAccept ? 'byte_star' : 'sigma_star';
  if (hasPyWf) {
    wfLines.push('', '# <validation>');
    const rejVars = [];
    const accVars = [];
    const pyAccItems = ruleset.wf.filter(x => x.tag === 'accept');
    const pyCanAcceptNonchar = pyAccItems.length === 0 ||
        pyAccItems.every(
            a => setIntersect(astChars(a.matchAst), NONCHARACTER_SET).length >
                0);
    if (pyCanAcceptNonchar) {
      const ncVar = allocIdent('noncharacter', 'reject');
      const directNc = setDiff(
          NONCHARACTER_SET, [[0x0FFFFF, 0x0FFFFF], [0x10FFFE, 0x10FFFE]]);
      const ncCore = `(${
          formatRangesPy(
              directNc,
              true)} | pynini.accep("\\U000fffff\\U000ffffe") | pynini.accep("\\U000fffff\\U000efffe"))`;
      wfLines.push(
          `${ncVar} = (${wfStarVar} + ${ncCore} + ${wfStarVar}).optimize()`);
      rejVars.push(ncVar);
    }
    const parseSymFull = it => {
      const sc = it.script || ruleset.script;
      const parts = [];
      if (it.low.lookbehind)
        parts.push(
            parseLowSymbolic(it.low.lookbehind, 'ctx', sc, ruleset.charAliases));
      parts.push(
          parseLowSymbolic(it.low.match, it.tag, sc, ruleset.charAliases));
      if (it.low.lookahead)
        parts.push(
            parseLowSymbolic(it.low.lookahead, 'ctx', sc, ruleset.charAliases));
      return parts.length === 1 ? parts[0] : {k: 'cat', items: parts};
    };
    const renderMarkedSpanPy = (it, usesBound, isSubSpan) => {
      const sc = it.script || ruleset.script;
      const bSym = it.low.lookbehind ?
          parseLowSymbolic(it.low.lookbehind, 'ctx', sc, ruleset.charAliases) :
          null;
      const mSym =
          parseLowSymbolic(it.low.match, it.tag, sc, ruleset.charAliases);
      const aSym = it.low.lookahead ?
          parseLowSymbolic(it.low.lookahead, 'ctx', sc, ruleset.charAliases) :
          null;
      if (!usesBound) {
        const lCode = bSym ? `${wfStarVar} + ${renderCorePy(bSym)}` : wfStarVar;
        let mCode;
        if (isSubSpan && astFixedLength(it.matchAst) !== 1) {
          needsSubSpan = true;
          mCode = `((${
              renderSeqPy(mSym, null, null, null, null, true)
                  .code}) @ sub_span).project("output")`;
        } else {
          mCode = `span_l + ${renderCorePy(mSym)} + span_r`;
        }
        const rCode = aSym ? `${renderCorePy(aSym)} + ${wfStarVar}` : wfStarVar;
        return `${lCode} + ${mCode} + ${rCode}`;
      }
      const mBranches =
          (!isSubSpan && mSym.k === 'alt') ? mSym.parts : [mSym];
      const brCodes = mBranches.map(rawBr => {
        let br = rawBr;
        let needStart = false;
        let needEnd = false;
        if (!isSubSpan && !bSym && br.k === 'cat' && br.items.length >= 2 &&
            br.items[0].k === 'START') {
          needStart = true;
          br = br.items.length === 2 ? br.items[1] :
                                       {k: 'cat', items: br.items.slice(1)};
        }
        if (!isSubSpan && !aSym && br.k === 'cat' && br.items.length >= 2 &&
            br.items[br.items.length - 1].k === 'END') {
          needEnd = true;
          br = br.items.length === 2 ?
              br.items[0] :
              {k: 'cat', items: br.items.slice(0, -1)};
        }
        const lCode = bSym ?
            `((bos + sigma_star) @ (any_tok + ${
                renderCorePy(bSym)})).project("input")` :
            (needStart ? 'bos' : 'bos + sigma_star');
        let mCode;
        if (isSubSpan && astFixedLength(it.matchAst) !== 1) {
          needsSubSpan = true;
          mCode = `((${
              renderSeqPy(br, null, null, null, null, true)
                  .code}) @ sub_span).project("output")`;
        } else {
          mCode = `span_l + ${renderCorePy(br)} + span_r`;
        }
        const rCode = aSym ?
            `((${renderCorePy(aSym)} + any_tok) @ (sigma_star + eos)).project("output")` :
            (needEnd ? 'eos' : 'sigma_star + eos');
        return `(${lCode} + ${mCode} + ${rCode})`;
      });
      return brCodes.length === 1 ? brCodes[0].slice(1, -1) :
                                    brCodes.join(' | ');
    };
    const keepMarkedVarCache = new Map();
    const getKeepMarkedVar = (kp, usesBound) => {
      const key = `${kp.ord}:${usesBound ? 1 : 0}`;
      if (keepMarkedVarCache.has(key)) return keepMarkedVarCache.get(key);
      const kv = allocIdent(kp.id || 'keep_span', 'keep');
      const expr = renderMarkedSpanPy(kp, usesBound, true);
      wfLines.push(`${kv} = (${expr}).optimize()`);
      keepMarkedVarCache.set(key, kv);
      return kv;
    };
    for (const item of ruleset.wf) {
      if (item.tag === 'keep') continue;
      const vName = allocIdent(item.id, item.tag);
      if (item.tag === 'reject') {
        if (item.shields && item.shields.length > 0) {
          const usesBound = [item].concat(item.shields).some(x => {
            return [x.beforeAst, x.matchAst, x.afterAst].some(a => {
              const b = astUsesBoundary(a);
              return b.start || b.end;
            });
          });
          needsSpanMarkers = true;
          if (usesBound) {
            needsBounded = true;
            needsBos = true;
            needsEos = true;
            needsBoundedSpanErase = true;
          } else {
            needsPlainSpanErase = true;
          }
          const shieldVars =
              item.shields.map(kp => getKeepMarkedVar(kp, usesBound));
          const shieldUnion = shieldVars.length === 1 ?
              shieldVars[0] :
              `pynini.union(${shieldVars.join(', ')}).optimize()`;
          const rMarked = renderMarkedSpanPy(item, usesBound, false);
          const eraseVar = usesBound ? 'erase_bounded_span' : 'erase_span';
          wfLines.push(`${vName} = (pynini.difference((${
              rMarked}).optimize(), ${shieldUnion}) @ ${
              eraseVar}).project("output").optimize()`);
        } else {
          const rawAst = parseSymFull(item);
          const directExpr = tryLowerRejectBoundFree(rawAst, wfStarVar);
          if (directExpr) {
            wfLines.push(`${vName} = (${directExpr}).optimize()`);
          } else {
            needsBounded = true;
            needsBos = true;
            needsEos = true;
            wfLines.push(`${vName} = (bounded @ (any_tok + ${
                renderCorePy(
                    rawAst)} + any_tok)).project("input").optimize()`);
          }
        }
        rejVars.push(vName);
      } else {
        // An <accept> spans the whole text and reads no space beyond it, so
        // it is a plain acceptor.
        const rawAst = parseLowSymbolic(
            item.low.match, item.tag, item.script || ruleset.script,
            ruleset.charAliases);
        wfLines.push(`${vName} = (${
            renderSeqPy(rawAst, null, null, null, null, true)
                .code}).optimize()`);
        accVars.push(vName);
      }
    }
    if (accVars.length === 1)
      wfLines.push(`accepted = ${accVars[0]}`);
    else if (accVars.length === 2)
      wfLines.push(
          `accepted = pynini.intersect(${accVars[0]}, ${accVars[1]}).optimize()`);
    else if (accVars.length > 2)
      wfLines.push(
          `accepted = functools.reduce(pynini.intersect, [${accVars.join(', ')}]).optimize()`);
    if (accVars.length > 0 && rejVars.length > 0) {
      wfLines.push(
          `validation = pynini.difference(accepted, ${rejVars[0]}).optimize()`);
      for (let i = 1; i < rejVars.length; i++) {
        wfLines.push(
            `validation = pynini.difference(validation, ${rejVars[i]}).optimize()`);
      }
    } else if (accVars.length > 0) {
      wfLines.push('validation = accepted');
    } else {
      if (rejVars.length === 1)
        wfLines.push(`rejected = ${rejVars[0]}`);
      else if (rejVars.length > 1)
        wfLines.push(`rejected = pynini.union(${rejVars.join(', ')}).optimize()`);
      wfLines.push(
          'validation = pynini.difference(sigma_star, rejected).optimize()');
    }
  }

  const hasDoNotEmit =
      Boolean(ruleset.doNotEmit && ruleset.doNotEmit.passes.length > 0);
  const hasAnyNorm = hasDoNotEmit || [
    'vn', 'rn', 'in', 'sk'
  ].some(k => ruleset[k].length > 0 || ruleset.declaredBlocks[k]);
  let usedFunctools =
      hasPyWf && ruleset.wf.filter(x => x.tag === 'accept').length > 2;
  let usedNfc = hasPyWf;

  const renderToPy = toCps => {
    if (!toCps || !toCps.length) return '""';
    return toCps.some(c => c === 0x5B || c === 0x5D || c === 0x5C) ?
        `pynini.escape(${pyRawStr(toCps)})` :
        pyRawStr(toCps);
  };

  const renderCtxPy = (lowCtx, astCtx, sentMap, protSet, sc) => {
    if (!astCtx) return '""';
    if (astCtx.k === 'START') return '"[BOS]"';
    if (astCtx.k === 'END') return '"[EOS]"';
    return renderSeqPy(
               parseLowSymbolic(
                   lowCtx, 'ctx', sc || ruleset.script, ruleset.charAliases),
               null, null, sentMap, protSet, false)
        .code;
  };
  const renderRuleBeforePy = (rule, sentMap, protSet) => renderCtxPy(
      rule.low.lookbehind, rule.beforeAst, sentMap, protSet,
      rule.script || ruleset.script);

  const normLines = [];
  const nfcMeta =
      (hasAnyNorm || hasPyWf) ? buildPyniniNfcLines(ruleset, allocIdent) : null;
  const nfcStaged = Boolean(nfcMeta && nfcMeta.isStaged);
  const nfcStepExpr = nfcStaged ? '*nfc_stages' : 'nfc';
  if (hasDoNotEmit) {
    usedNfc = true;
    const dneSpec = ruleset.doNotEmit;
    normLines.push(
        '',
        `# UCD DoNotEmit.txt (${dneSpec.scriptName}, ${
            dneSpec.entryCount} sequence${
            dneSpec.entryCount === 1 ? '' :
                                       's'} — upstream pre-pass, §2.2 & §5)`);
    let prefClosureVar = null;
    let nonPrefIdx = 0;
    const dneStepVars = dneSpec.passes.map(pass => {
      if (pass.isPrefixClosure && pass.groups) {
        if (!prefClosureVar) {
          const grpVars = pass.groups.map((g, gi) => {
            const gVar = pass.groups.length === 1 ?
                allocIdent('_dne_stem', 'dne') :
                allocIdent(`_dne_stem_${gi + 1}`, 'dne');
            const prefList = g.prefixes.map(p => pyStringMapStr(p)).join(', ');
            const prefExpr = g.prefixes.length === 1 ?
                prefList :
                `pynini.union(${prefList})`;
            const sufAccList =
                g.suffixes.map(s => pyStringMapStr(s)).join(', ');
            const sufStarExpr = g.suffixes.length === 1 ?
                `pynini.accep(${sufAccList}).star` :
                `pynini.union(${sufAccList}).star`;
            const leftExpr = `(${prefExpr}) + ${sufStarExpr}`;
            const sufEntries =
                g.suffixes.map(s => `(${pyStringMapStr(s)}, "")`).join(', ');
            normLines.push(`${gVar} = pynini.cdrewrite(pynini.string_map([${
                sufEntries}]), ${leftExpr}, "", byte_star)`);
            return gVar;
          });
          if (grpVars.length === 1) {
            prefClosureVar = grpVars[0];
          } else {
            prefClosureVar = allocIdent('_dne_stem_all', 'dne');
            normLines.push(
                `${prefClosureVar} = (${grpVars.join(' @ ')}).optimize()`);
          }
        }
        return prefClosureVar;
      }
      nonPrefIdx++;
      const pVar = allocIdent(`_dne_${nonPrefIdx}`, 'dne');
      const entries =
          pass.map(e => `(${pyStringMapStr(e.from)}, ${pyStringMapStr(e.to)})`)
              .join(', ');
      normLines.push(`${pVar} = pynini.cdrewrite(pynini.string_map([${
          entries}]), "", "", byte_star)`);
      return pVar;
    });
    if (nfcStaged) {
      normLines.push(`do_not_emit = ${
          dneStepVars.length === 1 ?
              `${dneStepVars[0]}.optimize()` :
              `(${dneStepVars.join(' @ ')}).optimize()`}`);
    } else {
      normLines.push(`do_not_emit = (${
          dneStepVars.concat(['nfc']).join(' @ ')}).optimize()`);
    }
  }

  const blockVars = {};
  const blockIsNoop = {};
  const blockIsList = {};
  // Blocks after which re-running `do_not_emit` (+ NFC) is provably a no-op.
  const blockElidesDne = {};
  const BLOCK_VAR_NAME = {
    vn: 'visual_norm',
    rn: 'reading_norm',
    in: 'matching_norm',
    sk: 'skeleton_norm',
  };

  const emitPyniniBlock = (bKey, bSlot, bVar, headerLabel) => {
    const items = ruleset[bKey];
    if (items.length === 0) {
      normLines.push('', `${bVar} = sigma_star`);
      blockVars[bSlot] = bVar;
      blockIsNoop[bSlot] = true;
      return;
    }

    normLines.push('', `# <${headerLabel}>`);
    const keeps = items.filter(x => x.tag === 'keep');
    const rewrites = items.filter(x => x.tag === 'replace');
    if (rewrites.length === 0) {
      normLines.push(`${bVar} = sigma_star`);
      blockVars[bSlot] = bVar;
      blockIsNoop[bSlot] = true;
      return;
    }
    const wrappedMap = computeBlockWrappedMap(ruleset, bKey);
    const anyWrapped = rewrites.some(r => wrappedMap.get(r));
    const protSet = anyWrapped ? blockProtectableSet(ruleset, bKey) : [];
    const protCps = setCps(protSet, 4096) || [];
    if (anyWrapped && protCps.length === 0 && setSize(protSet) > 4096) {
      throw new Error(
          `<keep> match covers ${setSize(protSet)} code points; ` +
          'cannot be lowered to Pynini (limit per <keep> match set: 4096)');
    }

    const sentMap = new Map();
    let blkSigmaStar = 'byte_star';
    let protectVar = null;
    let restoreVar = null;
    if (protCps.length > 0) {
      const KNOWN_KEPT = {
        0x200D: ['zwj_kept', 'ZWJ_KEPT'],
        0x200C: ['zwnj_kept', 'ZWNJ_KEPT'],
        0x200B: ['zwsp_kept', 'ZWSP_KEPT']
      };
      for (const cp of protCps) {
        const [baseHint, symTag] = KNOWN_KEPT[cp] ||
            [`kept_${hex4(cp).toLowerCase()}`, `KEPT_${hex4(cp)}`];
        const sv = allocIdent(baseHint, 'kept');
        sentMap.set(cp, sv);
        normLines.push(`${sv} = pynini.accep("[${symTag}]")`);
      }
      blkSigmaStar = allocIdent(`${bSlot}_byte_star`, 'sig');
      normLines.push(`${blkSigmaStar} = (${
              ['byte.BYTE']
                  .concat(Array.from(sentMap.values()))
                  .join(' | ')}).star.optimize()`);

      const markedPyKeepPositions = ast => {
        if (ast.k === 'lit') {
          return [{ante: [], focus: [[ast.cp, ast.cp]], post: []}];
        }
        if (ast.k === 'set') {
          return [{ante: [], focus: ast.set, post: []}];
        }
        if (ast.k === 'ref') {
          if (ruleset.classes.has(ast.name)) {
            return [{ante: [], focus: ruleset.classes.get(ast.name), post: []}];
          }
          if (ruleset.defs.has(ast.name)) {
            return markedPyKeepPositions(ruleset.defs.get(ast.name));
          }
          return [];
        }
        if (ast.k === 'cat') {
          const res = [];
          for (let i = 0; i < ast.items.length; i++) {
            const pre = ast.items.slice(0, i);
            const suf = ast.items.slice(i + 1);
            for (const m of markedPyKeepPositions(ast.items[i])) {
              res.push({
                ante: pre.concat(m.ante),
                focus: m.focus,
                post: m.post.concat(suf),
              });
            }
          }
          return res;
        }
        if (ast.k === 'alt') {
          const res = [];
          for (const p of ast.parts) res.push(...markedPyKeepPositions(p));
          return res;
        }
        if (ast.k === 'q') {
          const sub = markedPyKeepPositions(ast.inner);
          if (ast.op === '?') return sub;
          const star = [{k: 'q', op: '*', inner: ast.inner}];
          return sub.map(m => ({
                           ante: star.concat(m.ante),
                           focus: m.focus,
                           post: m.post.concat(star),
                         }));
        }
        return [];
      };

      const renderPySideAst = (ast, sc) => {
        if (!ast) return '""';
        if (ast.k === 'START') return '"[BOS]"';
        if (ast.k === 'END') return '"[EOS]"';
        return renderSeqPy(ast, null, null, sentMap, protSet, false).code;
      };

      const kpStepVars = new Map();
      const ensureKpStepVars = kp => {
        if (kpStepVars.has(kp)) return kpStepVars.get(kp);
        const stepsForKp = [];
        const kpScript = kp.script || ruleset.script;
        const rawM = parseLowSymbolic(
            kp.low.match, 'keep', kpScript, ruleset.charAliases);
        const rawB = kp.beforeAst ?
            parseLowSymbolic(
                kp.low.lookbehind, 'ctx', kpScript, ruleset.charAliases) :
            null;
        const rawA = kp.afterAst ?
            parseLowSymbolic(
                kp.low.lookahead, 'ctx', kpScript, ruleset.charAliases) :
            null;
        const isAtomKeep = kp.matchAst.k === 'lit' || kp.matchAst.k === 'set';
        if (isAtomKeep) {
          const mChars =
              setCps(setIntersect(astChars(kp.matchAst), protSet), 4096) || [];
          if (mChars.length) {
            const singleSetKeep = mChars.length === 1 &&
                (kp.matchAst.k === 'lit' || setSize(kp.matchAst.set) === 1);
            const mCode =
                renderSeqPy(rawM, null, null, null, null, !singleSetKeep).code;
            const tauCode = singleSetKeep ?
                `pynini.cross(${mCode}, ${sentMap.get(mChars[0])})` :
                `(${
                    mChars
                        .map(
                            c => `pynini.cross(${pyCharToken(c)}, ${
                                sentMap.get(c)})`)
                        .join(' | ')}).optimize()`;
            const lCode = renderPySideAst(rawB, kp.script);
            const rCode = renderPySideAst(rawA, kp.script);
            const pName = keeps.length === 1 && protCps.length === 1 &&
                    protCps[0] === 0x200D ?
                allocIdent('protect_zwj', 'keep') :
                allocIdent(kp.id || 'protect_keep', 'keep');
            normLines.push(`${pName} = pynini.cdrewrite(${tauCode}, ${lCode}, ${
                rCode}, ${blkSigmaStar})`);
            stepsForKp.push(pName);
          }
          kpStepVars.set(kp, stepsForKp);
          return stepsForKp;
        }

        // Glushkov marked-position cdrewrite steps with sentMap on both
        // left and right contexts: handles multi-<keep>, back-to-back <keep>,
        // and overlapping <keep> matches cleanly.
        const marked = markedPyKeepPositions(rawM);
        let subIdx = 1;
        for (const m of marked) {
          const focusCps = setCps(setIntersect(m.focus, protSet), 4096) || [];
          if (!focusCps.length) continue;
          const tauParts = focusCps.map(
              c => `pynini.cross(${pyCharToken(c)}, ${sentMap.get(c)})`);
          const tauCode = tauParts.length === 1 ?
              tauParts[0] :
              `(${tauParts.join(' | ')}).optimize()`;
          const fullLItems = (rawB ? [rawB] : []).concat(m.ante);
          const fullRItems = m.post.concat(rawA ? [rawA] : []);
          const lAst = fullLItems.length === 0 ?
              null :
              (fullLItems.length === 1 ? fullLItems[0] :
                                         {k: 'cat', items: fullLItems});
          const rAst = fullRItems.length === 0 ?
              null :
              (fullRItems.length === 1 ? fullRItems[0] :
                                         {k: 'cat', items: fullRItems});
          const lCode = renderPySideAst(lAst, kp.script);
          const rCode = renderPySideAst(rAst, kp.script);
          const baseName = marked.length === 1 ?
              (kp.id || 'protect_keep') :
              `${kp.id || 'protect_keep'}_${subIdx++}`;
          const pName = allocIdent(baseName, 'keep');
          normLines.push(`${pName} = pynini.cdrewrite(${tauCode}, ${lCode}, ${
              rCode}, ${blkSigmaStar})`);
          stepsForKp.push(pName);
        }
        kpStepVars.set(kp, stepsForKp);
        return stepsForKp;
      };
      const protectVarByScope = new Map();
      protectVar = passKeeps => {
        const key = passKeeps.map(kp => kp.ord).join(',');
        if (protectVarByScope.has(key)) return protectVarByScope.get(key);
        const steps = [];
        for (const kp of passKeeps) steps.push(...ensureKpStepVars(kp));
        let pVar;
        if (steps.length === 1) {
          pVar = steps[0];
        } else {
          pVar = allocIdent(`protect_${bSlot}`, 'prot');
          normLines.push(`${pVar} = (${steps.join(' @ ')}).optimize()`);
        }
        protectVarByScope.set(key, pVar);
        return pVar;
      };

      const restCross =
          protCps.map(c => `pynini.cross(${sentMap.get(c)}, ${pyCharToken(c)})`)
              .join(' | ');
      restoreVar = protCps.length === 1 && protCps[0] === 0x200D ?
          allocIdent('restore_zwj', 'rest') :
          allocIdent(`restore_${bSlot}`, 'rest');
      normLines.push(`${restoreVar} = pynini.cdrewrite(${
          protCps.length > 1 ? `(${restCross})` :
                               restCross}, "", "", ${blkSigmaStar})`);
    }

    // Each block compiles into NFC-bounded FST chunks (or a single standalone
    // transducer when <= 1 NFC pass is needed), keeping every `protect ...
    // restore` scope strictly internal to its FST chunk while avoiding
    // multi-NFC blowups.
    const passChunks = [];
    let curChunk = [];
    let nfcCount = 0;
    const flushChunk = () => {
      if (curChunk.length === 0) return;
      passChunks.push(
          curChunk.length === 1 ? curChunk[0] :
                                  `(${curChunk.join(' @ ')}).optimize()`);
      curChunk = [];
    };
    const pyActiveKeeps = keeps.filter(
        kp => computeBlockOverlap(ruleset, bKey).activeKeeps.has(kp));
    const pyPasses =
        analyzeRewritePasses(rewrites, wrappedMap, 'pynini', pyActiveKeeps);

    const renderRuleTau = rule => {
      const rawM = parseLowSymbolic(
          rule.low.match, 'replace', rule.script || ruleset.script,
          ruleset.charAliases);
      const mRes =
          renderSeqPy(rawM, null, null, null, null, rule.toCps.length === 0);
      return rule.toCps.length === 0 ?
          `pynutil.delete(${mRes.code})` :
          `pynini.cross(${mRes.code}, ${renderToPy(rule.toCps)})`;
    };

    let pIdx = 0;
    while (pIdx < pyPasses.length) {
      const pass = pyPasses[pIdx];
      const wrapped = pass[0].wrapped;

      // Batch consecutive single-mark dedup passes concisely via `map(lambda m:
      // ...)` in large blocks.
      if (!wrapped && pass.length === 1 && pass[0].dedup &&
          pyPasses.length > 8) {
        const dedupMarks = [];
        const seenDedup = new Set();
        while (pIdx < pyPasses.length && !pyPasses[pIdx][0].wrapped &&
               pyPasses[pIdx].length === 1 && pyPasses[pIdx][0].dedup) {
          const dm = pyPasses[pIdx][0];
          const cp = dm.rule.beforeAst.k === 'lit' ?
              dm.rule.beforeAst.cp :
              dm.rule.beforeAst.set[0][0];
          if (seenDedup.has(cp) || !dm.nfcPreserving) break;
          seenDedup.add(cp);
          const bName = dm.rule.beforeAst.name;
          const vId =
              (bName && !inlinedSingletons.has(bName) && identMap.get(bName)) ||
              `pynini.accep(${pyCharToken(cp)})`;
          dedupMarks.push(vId);
          pIdx++;
        }
        if (dedupMarks.length > 1) {
          usedFunctools = true;
          const dVar = allocIdent(`${bSlot}_dedup_marks`, 'dedup');
          normLines.push(`${
              dVar} = functools.reduce(lambda a, b: (a @ b).optimize(), map(lambda m: pynini.cdrewrite(pynutil.delete(m.plus), m, "", byte_star), [${
              dedupMarks.join(', ')}]))`);
          curChunk.push(dVar);
          continue;
        }
        pIdx -= dedupMarks.length;
      }

      if (wrapped) {
        const innerVars = [];
        for (const pm of pass) {
          const rule = pm.rule;
          const rVar = allocIdent(rule.id, 'replace');
          const tau = renderRuleTau(rule);
          const lCode = renderRuleBeforePy(rule, sentMap, protSet);
          const rCode = renderCtxPy(
              rule.low.lookahead, rule.afterAst, sentMap, protSet, rule.script);
          normLines.push(`${rVar} = pynini.cdrewrite(${tau}, ${lCode}, ${
              rCode}, ${blkSigmaStar})`);
          innerVars.push(rVar);
        }
        const passKeeps =
            Array.isArray(pass[0].rule.keeps) ? pass[0].rule.keeps : keeps;
        // Clamp chunks that begin with `protect` by `byte_star` on both ends so
        // unreachable sentinel pass-through states/arcs are pruned on optimize().
        if (curChunk.length === 0) {
          curChunk.push(
              'byte_star', protectVar(passKeeps), ...innerVars, restoreVar,
              'byte_star');
        } else {
          curChunk.push(protectVar(passKeeps), ...innerVars, restoreVar);
        }
      } else {
        const firstRule = pass[0].rule;
        const lCode = renderRuleBeforePy(firstRule, null, protSet);
        const rCode = renderCtxPy(
            firstRule.low.lookahead, firstRule.afterAst, null, protSet,
            firstRule.script);

        let rVar;
        const allFixedPairs =
            pass.every(pm => pm.fixedLhs !== null && pm.rule.toCps.length > 0);
        if (pass.length >= 6 && allFixedPairs) {
          rVar = allocIdent(
              `${bSlot}_map_${passChunks.length + curChunk.length + 1}`, 'map');
          const entries =
              pass.map(
                      pm => `(${pyStringMapStr(toCps(pm.fixedLhs))}, ${
                          pyStringMapStr(pm.rule.toCps)})`)
                  .join(', ');
          normLines.push(`${rVar} = pynini.cdrewrite(pynini.string_map([${
              entries}]), ${lCode}, ${rCode}, byte_star)`);
        } else {
          rVar = allocIdent(
              firstRule.id ||
                  `${bSlot}_group_${passChunks.length + curChunk.length + 1}`,
              'replace');
          const taus = pass.map(pm => renderRuleTau(pm.rule));
          const tauExpr = taus.length === 1 ? taus[0] : taus.join(' | ');
          normLines.push(`${rVar} = pynini.cdrewrite(${tauExpr}, ${lCode}, ${
              rCode}, byte_star)`);
        }
        curChunk.push(rVar);
      }

      const passNeedsNfc = pass.some(pm => !pm.nfcPreserving);
      if (passNeedsNfc) {
        usedNfc = true;
        nfcCount++;
        if (nfcStaged) {
          flushChunk();
          passChunks.push(nfcStepExpr);
        } else {
          curChunk.push(nfcStepExpr);
          flushChunk();
        }
      }
      pIdx++;
    }
    flushChunk();

    if ((nfcStaged || nfcCount >= 2) && passChunks.length >= 2) {
      normLines.push(`${bVar} = [${passChunks.join(', ')}]`);
      blockIsList[bSlot] = true;
    } else if (passChunks.length > 16) {
      usedFunctools = true;
      normLines.push(
          `${bVar} = functools.reduce(lambda a, b: (a @ b).optimize(), [${
              passChunks.join(', ')}])`);
    } else {
      normLines.push(`${bVar} = ${
          passChunks.length === 1 ? passChunks[0] :
                                    `(${passChunks.join(' @ ')}).optimize()`}`);
    }
    blockElidesDne[bSlot] = canElidePostBlockDoNotEmit(
        hasDoNotEmit ? ruleset.doNotEmit : null, rewrites, pyPasses);
    blockVars[bSlot] = bVar;
    blockIsNoop[bSlot] = false;
  };

  for (const bKey of ['vn', 'rn', 'in', 'sk']) {
    const items = ruleset[bKey];
    if (items.length === 0 && !ruleset.declaredBlocks[bKey]) continue;
    emitPyniniBlock(bKey, bKey, BLOCK_VAR_NAME[bKey], KEY_TO_BLOCK[bKey]);
  }

  // Operational profile pipelines (§5) as Nisaba-style staged FST lists (`[nfc,
  // do_not_emit, visual_norm, do_not_emit, ...]`).
  const blkStageRef = k => blockIsList[k] ? `*${blockVars[k]}` : blockVars[k];
  const pushNfcDne = arr => {
    if (!hasDoNotEmit) return;
    arr.push('do_not_emit');
    if (nfcStaged) arr.push(nfcStepExpr);
  };
  if (hasAnyNorm) {
    normLines.push('');
    if (hasDoNotEmit || ('vn' in blockVars)) {
      usedNfc = true;
      const dispStages = [nfcStepExpr];
      pushNfcDne(dispStages);
      if ('vn' in blockVars && (!blockIsNoop.vn || dispStages.length === 0)) {
        dispStages.push(blkStageRef('vn'));
        if (!blockIsNoop.vn && !blockElidesDne.vn) pushNfcDne(dispStages);
      }
      normLines.push(`visual = [${dispStages.join(', ')}]`);
    }
    let genStages = null;
    if (hasDoNotEmit || ('vn' in blockVars) || ('rn' in blockVars)) {
      usedNfc = true;
      genStages = [nfcStepExpr];
      pushNfcDne(genStages);
      if ('vn' in blockVars && !blockIsNoop.vn) {
        genStages.push(blkStageRef('vn'));
        if (!blockElidesDne.vn) pushNfcDne(genStages);
      }
      if ('rn' in blockVars && !blockIsNoop.rn) {
        genStages.push(blkStageRef('rn'));
        if (!blockElidesDne.rn) pushNfcDne(genStages);
      }
      normLines.push(`reading = [${genStages.join(', ')}]`);
    }
    if (genStages || ('in' in blockVars)) {
      if (!genStages) usedNfc = true;
      const idxStages = genStages ? genStages.slice() : [nfcStepExpr];
      if (!genStages) pushNfcDne(idxStages);
      if ('in' in blockVars && !blockIsNoop.in) {
        idxStages.push(blkStageRef('in'));
        if (!blockElidesDne.in) pushNfcDne(idxStages);
      }
      normLines.push(`matching = [${idxStages.join(', ')}]`);
    }
    if (hasDoNotEmit || ('vn' in blockVars) || ('sk' in blockVars)) {
      usedNfc = true;
      const skelStages = [nfcStepExpr];
      pushNfcDne(skelStages);
      if ('vn' in blockVars && !blockIsNoop.vn) {
        skelStages.push(blkStageRef('vn'));
        if (!blockElidesDne.vn) pushNfcDne(skelStages);
      }
      if ('sk' in blockVars && !blockIsNoop.sk) {
        skelStages.push(blkStageRef('sk'));
        if (!blockElidesDne.sk) pushNfcDne(skelStages);
      }
      normLines.push(`skeleton = [${skelStages.join(', ')}]`);
    }
  }
  const nfcLines = (usedNfc && nfcMeta) ? nfcMeta.lines : [];
  const needsByteStar =
      hasAnyNorm || (needsPlainSpanErase && pyHasAccept) ||
      nfcLines.some(l => l.includes('byte_star')) ||
      wfLines.some(l => l.includes('byte_star'));

  const pyHeaderPrefix = hasDoNotEmit ? 'UCD DoNotEmit.txt + ' : '';
  const lines = [
    `# Generated Pynini FST grammar — ${pyHeaderPrefix}${
        formatOrthTagHeader(ruleset)} (§5, §6.9)`,
    'import pynini',
    needsByteStar ? 'from pynini.lib import byte, pynutil, utf8' :
                    'from pynini.lib import pynutil, utf8',
    '',
    'sigma = utf8.VALID_UTF8_CHAR.optimize()',
    'sigma_star = sigma.star.optimize()',
    '# Helpers for lossless U+0000 round-tripping in OpenFST byte-mode (§6.9):',
    'escape_nul = lambda s: s.replace("\\U000fffff", "\\U000fffff\\U000efffe").replace("\\U0010fffe", "\\U000fffff\\U000ffffe").replace("\\x00", "\\U0010fffe")',
    'unescape_nul = lambda s: s.replace("\\U0010fffe", "\\x00").replace("\\U000fffff\\U000ffffe", "\\U0010fffe").replace("\\U000fffff\\U000efffe", "\\U000fffff")',
  ];
  if (needsByteStar) {
    lines.push('byte_star = byte.BYTE.star.optimize()');
  }
  if (needsCharRange) {
    lines.push(
        'char_range = lambda a, b: pynini.string_map(map(lambda c: (pynini.escape(chr(c)),), range(ord(a), ord(b) + 1))).optimize()');
  }
  if (needsBos) lines.push('bos = pynini.accep("[BOS]")');
  if (needsEos) lines.push('eos = pynini.accep("[EOS]")');
  if (needsBounded) {
    lines.push(
        'bounded = pynutil.insert(bos) + sigma_star + pynutil.insert(eos)');
    lines.push('any_tok = (sigma | bos | eos).star.optimize()');
  }
  if (needsSpanMarkers) {
    lines.push('span_l = pynini.accep("[SPAN_L]")');
    lines.push('span_r = pynini.accep("[SPAN_R]")');
    if (needsSubSpan) {
      lines.push(
          'sub_span = (sigma_star + pynutil.insert(span_l) + sigma.plus + pynutil.insert(span_r) + sigma_star).optimize()');
    }
    if (needsPlainSpanErase) {
      const spanEraseAtom = pyHasAccept ? 'byte.BYTE' : 'sigma';
      lines.push(`erase_span = (${
          spanEraseAtom} | pynutil.delete(span_l) | pynutil.delete(span_r)).star.optimize()`);
    }
    if (needsBoundedSpanErase) {
      lines.push(
          'erase_bounded_span = (sigma | pynutil.delete(bos | eos | span_l | span_r)).star.optimize()');
    }
  }
  if (declLines.length > 0) {
    lines.push('', ...declLines);
  }
  lines.push(...wfLines, ...nfcLines, ...normLines);

  if (usedFunctools) {
    lines.splice(1, 0, 'import functools');
  }
  const rawPyn = lines.join('\n') + '\n';
  return maxCols > 0 ? wrapPyniniText(rawPyn, maxCols) : rawPyn;
}

// ===========================================================================
// 9b. Width-aware 4-space continuation formatters for XML, ICU, and Pynini.

/**
 * Wraps a single generated Pynini Python line to `maxCols` using 4-space
 * continuations.
 * @param {string} line
 * @param {number} maxCols
 * @return {string}
 */
function wrapPyniniLine(line, maxCols) {
  if (!maxCols || line.length <= maxCols) return line;
  const origIndent = /^ */.exec(line)[0];
  const contIndent = origIndent + '    ';
  const trimmed = line.slice(origIndent.length);
  if (trimmed.startsWith('#')) {
    return wrapCommentWords(
        origIndent, '# ', trimmed.replace(/^#\s*/, ''), maxCols);
  }

  // Check for `lhs = rhs` outside quotes and parenthesize top-level
  // unparenthesized expressions.
  let eqIdx = -1;
  let inQ = null;
  for (let i = 0; i < line.length - 2; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '\\')
        i++;
      else if (ch === inQ)
        inQ = null;
    } else if (ch === '"' || ch === '\'') {
      inQ = ch;
    } else if (line.startsWith(' = ', i)) {
      eqIdx = i;
      break;
    }
  }

  let workLine = line;
  if (eqIdx >= 0) {
    const lhs = line.slice(0, eqIdx);
    const rhs = line.slice(eqIdx + 3);
    let depth = 0;
    let hasTopSpace = rhs.startsWith('lambda ');
    let q = null;
    for (let i = 0; i < rhs.length; i++) {
      const ch = rhs[i];
      if (q) {
        if (ch === '\\')
          i++;
        else if (ch === q)
          q = null;
      } else if (ch === '"' || ch === '\'') {
        q = ch;
      } else if (ch === '(' || ch === '[') {
        depth++;
      } else if (ch === ')' || ch === ']') {
        depth = Math.max(0, depth - 1);
      } else if (ch === ' ' && depth === 0) {
        hasTopSpace = true;
        break;
      }
    }
    if (hasTopSpace) workLine = `${lhs} = (${rhs})`;
  }

  const segs = [];
  let segStart = 0;
  let nextSep = '';
  let depth = 0;
  inQ = null;
  for (let i = 0; i < workLine.length; i++) {
    const ch = workLine[i];
    if (inQ) {
      if (ch === '\\')
        i++;
      else if (ch === inQ)
        inQ = null;
      continue;
    }
    if (ch === '"' || ch === '\'') {
      inQ = ch;
      continue;
    }
    if (ch === '(' || ch === '[') {
      depth++;
      const nxt = workLine[i + 1];
      if (depth >= 1 && nxt && nxt !== ')' && nxt !== ']') {
        segs.push({sep: nextSep, text: workLine.slice(segStart, i + 1)});
        segStart = i + 1;
        nextSep = '';
      }
      continue;
    }
    if (ch === ')' || ch === ']') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth >= 1 && ch === ',' && workLine[i + 1] === ' ') {
      segs.push({sep: nextSep, text: workLine.slice(segStart, i + 1)});
      segStart = i + 2;
      nextSep = ' ';
      i++;
      continue;
    }
    if (depth >= 1 && ch === ' ' && '+-|@'.includes(workLine[i + 1]) &&
        workLine[i + 2] === ' ') {
      segs.push({sep: nextSep, text: workLine.slice(segStart, i)});
      segStart = i + 1;
      nextSep = ' ';
      continue;
    }
  }
  if (segStart < workLine.length) {
    segs.push({sep: nextSep, text: workLine.slice(segStart)});
  }
  if (segs.length <= 1) return workLine;

  const out = [];
  let cur = segs[0].text;
  for (let k = 1; k < segs.length; k++) {
    const inline = segs[k].sep + segs[k].text;
    if (cur.length + inline.length <= maxCols) {
      cur += inline;
    } else {
      out.push(cur);
      cur = contIndent + segs[k].text;
    }
  }
  out.push(cur);
  return out.join('\n');
}

/**
 * Wraps each line of generated Pynini script `text` to fit within `maxCols`.
 * @param {string} text
 * @param {number} maxCols
 * @return {string}
 */
function wrapPyniniText(text, maxCols) {
  return String(text)
      .split('\n')
      .map(ln => wrapPyniniLine(ln, maxCols))
      .join('\n');
}

export {buildPyniniNfcLines, toPynini, wrapPyniniText};
