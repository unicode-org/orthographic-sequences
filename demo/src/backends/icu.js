/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * backends/icu.js: ICU Transliterator lowering and line wrapper.
 */

import {
  astChars,
  astFixedLength,
  astMinMaxLen,
  isInlineVisibleSingletonSet,
  parseCharSetAst,
  walkAst,
} from '../ast.js';
import {
  ANY_SET,
  KEY_TO_BLOCK,
  NONCHARACTER_SET,
  chr,
  formatOrthTagHeader,
  hexEsc,
  isVisibleStandalone,
  rangesNormalize,
  readBracketSetAtom,
  setCps,
  setDiff,
  setHas,
  setIntersect,
  setSize,
  setUnion,
  wrapCommentWords,
} from '../core.js';
import {
  analyzeRewritePasses,
  blockProtectableSet,
  canElidePostBlockDoNotEmit,
  commuteIcuBackwardStarVariants,
  computeBlockOverlap,
  expandAltsForIcu,
  icuGreedyHazard,
  icuSeqFirstChars,
  markedIcuKeepPositions,
  mergeSingleCharIcuBranches,
  orderAndUnrollIcuMatchVars,
  unrollOptionalsForIcu,
} from '../ir_analysis.js';
import {
  compileContextualRejectDfa,
  partitionContextualRejectCols,
} from '../provers.js';

const RE_ICU_SYNTAX = /^[\p{Pattern_Syntax}\p{Pattern_White_Space}]$/u;

/** Returns whether scalar `cp` can be written unescaped in an ICU rule. */
const canWriteBareIcu = cp =>
    cp > 0x7F && isVisibleStandalone(cp) && !RE_ICU_SYNTAX.test(chr(cp));

/** Formats scalar `cp` as a bare character or ICU hex escape. */
const formatIcuCp = cp => (canWriteBareIcu(cp) ? chr(cp) : hexEsc(cp));

/** Formats target scalar `cp`, escaping ASCII digits `0`-`9` for ICU syntax. */
const escapeIcuTarget = cp => (cp >= 0x30 && cp <= 0x39) ? `\\u003${cp - 0x30}` : formatIcuCp(cp);

/**
 * Formats normalized interval `ranges` as the body of an ICU character set,
 * without the surrounding brackets, so that callers can write `[...]` or the
 * negated `[^...]`.
 * Example: `[[0x0915, 0x0917], [0x094D, 0x094D]]` -> `क-ग\u094D`.
 * @param {!Array<!Array<number>>} ranges
 * @return {string}
 */
function formatIcuSetInner(ranges) {
  let out = '';
  for (const [lo, hi] of ranges) {
    if (lo === hi)
      out += formatIcuCp(lo);
    else if (canWriteBareIcu(lo) && canWriteBareIcu(hi))
      out += `${chr(lo)}-${chr(hi)}`;
    else
      out += `${hexEsc(lo)}-${hexEsc(hi)}`;
  }
  return out;
}

/**
 * Formats normalized interval `ranges` as an ICU bracket character set.
 * @param {!Array<!Array<number>>} ranges
 * @return {string}
 */
function formatIcuSet(ranges) {
  return `[${formatIcuSetInner(ranges)}]`;
}

/**
 * Formats a character-set RHS for an ICU `$var = ...;` declaration, preserving
 * symbolic set-algebra expressions when safe.
 * @param {*} csAst
 * @param {!Array<!Array<number>>} flatSet
 * @param {!Set<string>} emittedVars
 * @param {string} selfName
 * @param {!Map<string, !Array<!Array<number>>>} classes
 * @param {!Array<!Array<number>>=} excludedSet
 * @return {string}
 */
function formatIcuCharSetRhs(
    csAst, flatSet, emittedVars, selfName, classes, excludedSet) {
  function renderNode(n) {
    if (n.k === 'bracket' || n.k === 'prop') {
      return formatIcuSet(
          excludedSet && excludedSet.length ? setDiff(n.set, excludedSet) :
                                              n.set);
    }
    if (n.k === 'char') {
      if (excludedSet && setHas(excludedSet, n.cp)) return null;
      return formatIcuSet([[n.cp, n.cp]]);
    }
    if (n.k === 'id') {
      if (n.name === selfName) return null;
      if (emittedVars.has(n.name)) return `$${n.name}`;
      if (classes && isInlineVisibleSingletonSet(classes.get(n.name))) {
        return formatIcuSet(classes.get(n.name));
      }
      return null;
    }
    if (n.k === 'op') {
      const l = renderNode(n.left);
      const r = renderNode(n.right);
      if (!l || !r) return null;
      return n.op === '-' ? `[${l} - ${r}]` : `[${l} ${r}]`;
    }
    return null;
  }
  if (csAst && csAst.k === 'op' && csAst.op === '-') {
    const alg = renderNode(csAst);
    if (alg) return alg;
  }
  return formatIcuSet(flatSet);
}

/**
 * Converts a validation pattern AST node into an ICU regex fragment and atomic
 * grouping metadata.
 * @param {*} node
 * @param {string=} endAnchor
 * @return {{str: string, atomic: boolean}}
 */
function astToIcuRegexNode(node, endAnchor) {
  switch (node.k) {
    case 'lit':
      return {str: formatIcuCp(node.cp), atomic: true};
    case 'set':
      if (setSize(node.set) === 1) {
        return {str: formatIcuCp(node.set[0][0]), atomic: true};
      }
      return {str: formatIcuSet(node.set), atomic: true};
    case 'negSet':
      return {str: `[^${formatIcuSetInner(node.set)}]`, atomic: true};
    case 'START':
      return {str: '\\A', atomic: true};
    case 'END':
      return {str: endAnchor || '\\z', atomic: true};
    case 'cat': {
      // Collapse consecutive identical rendered items (`X X X X` -> `X{4}`),
      // deduplicating adjacent boundary anchors instead of quantifying
      // `\A`/`\z`.
      const subs = node.items.map(c => astToIcuRegexNode(c, endAnchor));
      const parts = [];
      let i = 0;
      while (i < subs.length) {
        let run = 1;
        while (i + run < subs.length && subs[i + run].str === subs[i].str)
          run++;
        const isAnchor =
            subs[i].str === '\\A' || subs[i].str === (endAnchor || '\\z');
        if (run > 1 && !isAnchor) {
          const base = subs[i].atomic ? subs[i].str : `(?:${subs[i].str})`;
          parts.push(`${base}{${run}}`);
        } else {
          parts.push(subs[i].str);
        }
        i += run;
      }
      return {
        str: parts.join(''),
        atomic: parts.length === 1 && subs.length === 1 && subs[0].atomic
      };
    }
    case 'alt': {
      // Merge single-character branches (`lit` / `set`) into a single `[...]`
      // UnicodeSet.
      let mergedSet = [];
      let charBranchCount = 0;
      const otherNodes = [];
      for (const p of node.parts) {
        if (p.k === 'lit') {
          mergedSet = setUnion(mergedSet, [[p.cp, p.cp]]);
          charBranchCount++;
        } else if (p.k === 'set') {
          mergedSet = setUnion(mergedSet, p.set);
          charBranchCount++;
        } else {
          otherNodes.push(p);
        }
      }
      if (otherNodes.length === 0 && charBranchCount > 0) {
        if (setSize(mergedSet) === 1)
          return {str: formatIcuCp(mergedSet[0][0]), atomic: true};
        return {str: formatIcuSet(mergedSet), atomic: true};
      }
      const rendered = [];
      let mergedEmitted = false;
      for (const p of node.parts) {
        if (p.k === 'lit' || p.k === 'set') {
          if (charBranchCount >= 2) {
            if (!mergedEmitted) {
              rendered.push(
                  setSize(mergedSet) === 1 ? formatIcuCp(mergedSet[0][0]) :
                                             formatIcuSet(mergedSet));
              mergedEmitted = true;
            }
          } else {
            rendered.push(astToIcuRegexNode(p, endAnchor).str);
          }
        } else {
          rendered.push(astToIcuRegexNode(p, endAnchor).str);
        }
      }
      if (rendered.length === 1) return {str: rendered[0], atomic: true};
      return {str: `(?:${rendered.join('|')})`, atomic: true};
    }
    case 'q': {
      const inner = astToIcuRegexNode(node.inner, endAnchor);
      const body = inner.atomic ? inner.str : `(?:${inner.str})`;
      return {str: body + node.op, atomic: false};
    }
    default:
      throw new Error(node.k);
  }
}

/**
 * Converts a validation pattern AST node into an ICU regex string.
 * @param {*} node
 * @param {string=} endAnchor
 * @return {string}
 */
function astToIcuRegex(node, endAnchor) {
  return astToIcuRegexNode(node, endAnchor).str;
}

/**
 * Renders expanded ICU rule pattern items into ICU Transliterator syntax.
 * @param {!Array<*>} items
 * @param {!Map<number, number>} extraSentMap
 * @param {?number} ffffSent
 * @param {!Set<string>} emittedVars
 * @param {!Map<string, !Array<!Array<number>>>} classes
 * @param {!Set<number>} keepSentSet
 * @return {string}
 */
function renderIcuItems(
    items, extraSentMap, ffffSent, emittedVars, classes, keepSentSet) {
  const fmtPatCp = cp =>
      (cp > 0xFFFF ? formatIcuSet([[cp, cp]]) : formatIcuCp(cp));
  const out = [];
  for (const it of items) {
    if (it.k === 'lit') {
      const baseCp = (ffffSent !== null && it.cp === 0xFFFF) ? ffffSent : it.cp;
      if (extraSentMap && extraSentMap.has(it.cp)) {
        out.push(formatIcuSet(setUnion(
            [[baseCp, baseCp]],
            [[extraSentMap.get(it.cp), extraSentMap.get(it.cp)]])));
      } else {
        out.push(fmtPatCp(baseCp));
      }
    } else if (it.k === 'set') {
      const extraCps = [];
      if (extraSentMap) {
        for (const [cp, sc] of extraSentMap.entries()) {
          if (setHas(it.set, cp)) extraCps.push(hexEsc(sc));
        }
      }
      const varRef =
          (it.name && emittedVars && emittedVars.has(it.name) ? `$${it.name}` :
                                                                null);
      const resolveUnionMember = nm => {
        if (emittedVars && emittedVars.has(nm)) return `$${nm}`;
        if (classes && isInlineVisibleSingletonSet(classes.get(nm)))
          return formatIcuCp(classes.get(nm)[0][0]);
        return null;
      };
      const unionResolved = !varRef && it.unionNames ?
          it.unionNames.map(resolveUnionMember) :
          null;
      const unionVarRefs =
          unionResolved && unionResolved.every(Boolean) ? unionResolved : null;
      if (varRef) {
        out.push(
            extraCps.length ? `[${varRef} ${extraCps.join(' ')}]` : varRef);
      } else if (unionVarRefs) {
        out.push(`[${unionVarRefs.concat(extraCps).join(' ')}]`);
      } else {
        let s = it.set;
        if (keepSentSet && keepSentSet.length) {
          s = setDiff(s, keepSentSet);
        }
        if (ffffSent !== null) {
          if (setHas(it.set, 0xFFFF)) {
            s = setUnion(
                setDiff(s, [[0xFFFF, 0xFFFF]]), [[ffffSent, ffffSent]]);
          } else {
            s = setDiff(s, [[ffffSent, ffffSent]]);
          }
        }
        if (extraSentMap) {
          for (const [cp, sc] of extraSentMap.entries()) {
            if (setHas(it.set, cp)) s = setUnion(s, [[sc, sc]]);
          }
        }
        out.push(
            setSize(s) === 1 && s[0][0] <= 0xFFFF ? formatIcuCp(s[0][0]) :
                                                    formatIcuSet(s));
      }
    } else if (it.k === 'qItems') {
      const inner = renderIcuItems(
          it.items, extraSentMap, ffffSent, emittedVars, classes, keepSentSet);
      out.push((it.items.length === 1 ? inner : `( ${inner} )`) + it.op);
    } else if (it.k === 'START') {
      out.push('^');
    } else if (it.k === 'END') {
      out.push('$');
    }
  }
  return out.join(' ');
}

/**
 * Lowers a rewrite block (`in`, `vn`, or `rn`) of `ruleset` to ICU
 * Transliterator rules (always NFC-normalized, §2.1 & §5).
 * @param {*} ruleset
 * @param {string} bKey
 * @return {string}
 */
function lowerBlockToIcu(ruleset, bKey) {
  const items = ruleset[bKey];
  const keeps = items.filter(x => x.tag === 'keep');
  const rewrites = items.filter(x => x.tag === 'replace');
  const overlapInfo = computeBlockOverlap(ruleset, bKey);
  const wrappedMap = overlapInfo.wrappedMap;
  const activeKeepsList = keeps.filter(kp => overlapInfo.activeKeeps.has(kp));
  const anyWrapped = rewrites.some(r => wrappedMap.get(r));

  const protRanges = anyWrapped ? blockProtectableSet(ruleset, bKey) : [];
  const protCps = setCps(protRanges, 4096) || [];
  if (anyWrapped && protCps.length === 0 && setSize(protRanges) > 4096) {
    throw new Error(
        `<keep> match covers ${setSize(protRanges)} code points; ` +
        'cannot be lowered to ICU Transliterator or Pynini ' +
        '(limit per <keep> match set: 4096)');
  }

  const usedSetIds = new Set();
  let hasFfff = false;
  for (const item of items) {
    for (const ast of [item.beforeAst, item.matchAst, item.afterAst]) {
      if (!ast) continue;
      if (setHas(astChars(ast), 0xFFFF)) hasFfff = true;
      walkAst(ast, n => {
        if (n.k === 'set' && n.name) usedSetIds.add(n.name);
      });
    }
  }
  // Transitively include <set> ids referenced inside algebraic `-` expressions
  // so `$consonant - $ra` emits its operand `$var` definition cleanly.
  const csEntryById = new Map();
  for (const entry of ruleset.topoNames) {
    if (entry.kind === 'set') csEntryById.set(entry.id, entry);
  }
  const expandCsDeps = id => {
    const entry = csEntryById.get(id);
    if (!entry || entry.rec.prev !== null) return;
    const csAst = parseCharSetAst(
        entry.rec.a.value, entry.rec.script || ruleset.script,
        ruleset.charAliases, {unicodeVersion: ruleset.unicodeVersion});
    if (!csAst || csAst.k !== 'op' || csAst.op !== '-') return;
    const scan = n => {
      if (n.k === 'id' && n.name !== id && !usedSetIds.has(n.name)) {
        usedSetIds.add(n.name);
        expandCsDeps(n.name);
      } else if (n.k === 'op') {
        scan(n.left);
        scan(n.right);
      }
    };
    scan(csAst);
  };
  for (const id of Array.from(usedSetIds)) expandCsDeps(id);

  // Sentinels: \uFDD0.. only on protect/restore lines around rules touching
  // <keep>; \uFDD9 for U+FFFF if needed. Pre-escaped at block entry via
  // Plane-1..15 noncharacters and restored at block exit (§6.3, §6.9).
  const sentMap = new Map();
  const useNonchars = protCps.length <= 24;
  const sentBase = useNonchars ? 0xFDD0 : 0xF0000;
  for (let i = 0; i < protCps.length; i++)
    sentMap.set(protCps[i], sentBase + i);
  const ffffSent = hasFfff ?
      (useNonchars ? Math.max(0xFDD9, sentBase + protCps.length) :
                     sentBase + protCps.length) :
      null;
  const sweepMark = useNonchars ? 0xFDED : (sentBase + protCps.length + 1);
  const ESC0 = 0x1FFFE;
  const DIGITS = [
    0x2FFFE, 0x2FFFF, 0x3FFFE, 0x3FFFF, 0x4FFFE, 0x4FFFF, 0x5FFFE, 0x5FFFF,
    0x6FFFE, 0x6FFFF, 0x7FFFE, 0x7FFFF, 0x8FFFE, 0x8FFFF, 0x9FFFE, 0x9FFFF
  ];
  const encodeSentDigits = idx => `${hexEsc(DIGITS[(idx >> 12) & 0xF])} ${
      hexEsc(DIGITS[(idx >> 8) & 0xF])} ${hexEsc(DIGITS[(idx >> 4) & 0xF])} ${
      hexEsc(DIGITS[idx & 0xF])}`;
  // Reserve sentinel range & conservative exclusion set for `$var`/`icuAnySet`,
  // deferring `sweepMark` (`\uFDED`) entry/exit escaping until after pass
  // lowering confirms whether any `<keep>` actually needs sweep marking.
  const allPossibleEscaped = [];
  let keepSentSet = [];
  if (sentMap.size > 0 || ffffSent !== null) {
    for (const sc of sentMap.values()) {
      keepSentSet = setUnion(keepSentSet, [[sc, sc]]);
      allPossibleEscaped.push(sc);
    }
    if (sentMap.size > 0) {
      keepSentSet = setUnion(keepSentSet, [[sweepMark, sweepMark]]);
      allPossibleEscaped.push(sweepMark);
    }
    if (ffffSent !== null && !allPossibleEscaped.includes(ffffSent)) {
      allPossibleEscaped.push(ffffSent);
    }
    keepSentSet = setUnion(keepSentSet, [[ESC0, ESC0]]);
    for (const d of DIGITS) keepSentSet = setUnion(keepSentSet, [[d, d]]);
    if (useNonchars) {
      for (let i = 0; i < allPossibleEscaped.length; i++) {
        const plane = 2 + Math.floor(i / 2);
        const low = (i % 2 === 0) ? 0xFFFE : 0xFFFF;
        const sh = (plane << 16) | low;
        keepSentSet = setUnion(keepSentSet, [[sh, sh]]);
      }
    }
  }
  const icuBaseAny = [[0, 0xD7FF], [0xE000, 0xFFFE], [0x10000, 0x10FFFF]];
  const icuAnySet =
      keepSentSet.length ? setDiff(icuBaseAny, keepSentSet) : icuBaseAny;

  const orderContextVarsForIcu = (vars, kind) => {
    const isLookbehind = kind === 'START';
    const seen = new Set();
    const unanchored = [];
    let anchored = [];
    for (const v of vars) {
      const key = JSON.stringify(v);
      if (seen.has(key)) continue;
      seen.add(key);
      if (v.some(x => x.k === kind))
        anchored.push(v);
      else
        unanchored.push(v);
    }

    // Drop anchored variants if an unanchored sibling is its suffix (for
    // lookbehind) or prefix (for lookahead)
    let unanchoredUnrolled = orderAndUnrollIcuMatchVars(unanchored, isLookbehind);
    let anchoredUnrolled = orderAndUnrollIcuMatchVars(anchored, isLookbehind);
    
    anchoredUnrolled = anchoredUnrolled.filter(anc => {
      for (const unanc of unanchoredUnrolled) {
        if (unanc.length > anc.length) continue;
        let match = true;
        for (let i = 0; i < unanc.length; i++) {
          const ancItem = isLookbehind ? anc[anc.length - 1 - i] : anc[i];
          const unancItem = isLookbehind ? unanc[unanc.length - 1 - i] : unanc[i];
          if (JSON.stringify(ancItem) !== JSON.stringify(unancItem)) {
            match = false;
            break;
          }
        }
        if (match) return false;
      }
      return true;
    });

    return unanchoredUnrolled.concat(anchoredUnrolled);
  };

  // Work around ICU RuleBasedTransliterator's UnicodeSet::matchesIndexValue
  // bug on multi-page ranges `[lo, hi]` where `(hi >> 8) > (lo >> 8)` and
  // `(hi & 0xFF) + 1 < (lo & 0xFF)` (e.g. `[À-ɏ]` `[\u00C0-\u024F]` skipping
  // `š` `\u0161` on middle page `0x01xx`) by splitting the leading key set at
  // `lo | 0xFF`.
  const splitIcuIndexBugVariants = variants => {
    const out = [];
    const splitSet = s => {
      for (const [lo, hi] of s) {
        if (lo <= 0xFFFF && hi > 0xFFFF) {
          const head = setIntersect(s, [[0, 0xFFFF]]);
          const tail = setIntersect(s, [[0x10000, 0x10FFFF]]);
          return splitSet(head).concat(splitSet(tail));
        }
        // Also split supplementary-plane multi-page ranges where the
        // matchesIndexValue bug applies (same condition, any plane).
        if ((hi >>> 8) > (lo >>> 8) && (hi & 0xFF) + 1 < (lo & 0xFF)) {
          const mid = lo | 0xFF;
          const head = setIntersect(s, [[0, mid]]);
          const tail = setIntersect(s, [[mid + 1, 0x10FFFF]]);
          return (head.length ? [head] : []).concat(splitSet(tail));
        }
      }
      return s.length ? [s] : [];
    };
    for (const mv of variants) {
      if (mv.length > 0 && mv[0].k === 'set' && setSize(mv[0].set) <= 20000) {
        const pieces = splitSet(mv[0].set);
        if (pieces.length > 1) {
          for (const pSet of pieces) {
            out.push([{k: 'set', set: pSet, name: null}].concat(mv.slice(1)));
          }
          continue;
        }
      } else if (
          mv.length > 0 && mv[0].k === 'qItems' && mv[0].op === '+' &&
          mv[0].items.length >= 1 && mv[0].items[0].k === 'set' &&
          setSize(mv[0].items[0].set) <= 20000) {
        const pieces = splitSet(mv[0].items[0].set);
        if (pieces.length > 1) {
          const tailStar = {k: 'qItems', op: '*', items: mv[0].items};
          const trailing = mv[0].items.slice(1);
          for (const pSet of pieces) {
            out.push([{k: 'set', set: pSet, name: null}, ...trailing, tailStar].concat(
                mv.slice(1)));
          }
          continue;
        }
      }
      out.push(mv);
    }
    return out;
  };

  const lines = [];
  if (sentMap.size > 0) {
    const lo = sentBase, hi = sentBase + protCps.length - 1;
    lines.push(
        `# Reserved sentinel range: U+${
            lo.toString(16).toUpperCase().padStart(4, '0')}` +
        `..U+${hi.toString(16).toUpperCase().padStart(4, '0')} (${
            protCps.length} code point${
            protCps.length === 1 ?
                '' :
                's'}) — pre-escaped at block entry and restored at block exit.`);
  }
  const emittedVars = new Set();
  for (const entry of ruleset.topoNames) {
    if (entry.kind !== 'set' || !usedSetIds.has(entry.id)) continue;
    const origFlatSet = ruleset.classes.get(entry.id);
    if (isInlineVisibleSingletonSet(origFlatSet) &&
        !sentMap.has(origFlatSet[0][0]))
      continue;
    let flatSet =
        keepSentSet.length ? setDiff(origFlatSet, keepSentSet) : origFlatSet;
    let varExcludedSet = keepSentSet;
    if (ffffSent !== null) {
      if (setHas(origFlatSet, 0xFFFF)) {
        flatSet = setUnion(
            setDiff(flatSet, [[0xFFFF, 0xFFFF]]), [[ffffSent, ffffSent]]);
      } else {
        flatSet = setDiff(flatSet, [[ffffSent, ffffSent]]);
        varExcludedSet = setUnion(varExcludedSet, [[ffffSent, ffffSent]]);
      }
    }
    const csAst = entry.rec.prev === null ?
        parseCharSetAst(
            entry.rec.a.value, entry.rec.script || ruleset.script,
            ruleset.charAliases, {unicodeVersion: ruleset.unicodeVersion}) :
        null;
    lines.push(`$${entry.id} = ${
        formatIcuCharSetRhs(
            csAst, flatSet, emittedVars, entry.id, ruleset.classes,
            varExcludedSet)} ;`);
    emittedVars.add(entry.id);
  }
  lines.push('::NFC;');

  const passes = analyzeRewritePasses(
      rewrites, wrappedMap, 'icu', activeKeepsList);

  const bodyLines = [];
  let anyKpNeedsSweep = false;
  const pushBody = ln => bodyLines.push(ln);

  for (let pIdx = 0; pIdx < passes.length; pIdx++) {
    const pass = passes[pIdx];
    const wrapped = pass[0].wrapped;
    const extra = wrapped ? sentMap : null;

    if (wrapped) {
      const ruleNames = pass.map(pm => pm.rule.id || 'replace').join(', ');
      pushBody(
          `# ${ruleNames} (wrapped by <keep>: protect, replace, restore)`);
      let kpNeedsSweep = false;
      const kpEntries = [];
      const passKeeps =
          Array.isArray(pass[0].rule.keeps) ? pass[0].rule.keeps : keeps;
      for (let kIdx = 0; kIdx < passKeeps.length; kIdx++) {
        const kp = passKeeps[kIdx];
        const sweepAtom = sweepMark > 0xFFFF ?
            formatIcuSet([[sweepMark, sweepMark]]) :
            hexEsc(sweepMark);
        const mVars = splitIcuIndexBugVariants(expandAltsForIcu(kp.matchAst));
        const lVars = kp.beforeAst ?
            orderContextVarsForIcu(expandAltsForIcu(kp.beforeAst), 'START') :
            [[]];
        const rVars = kp.afterAst ?
            orderContextVarsForIcu(expandAltsForIcu(kp.afterAst), 'END') :
            [[]];
        const args =
            [sentMap, ffffSent, emittedVars, ruleset.classes, keepSentSet];
        const fmtKeyCp = cp =>
            (cp > 0xFFFF ? formatIcuSet([[cp, cp]]) : formatIcuCp(cp));
        for (const mv of mVars) {
          // Fast concise path for single-character / small single-set <keep>:
          if (mv.length === 1 && (mv[0].k === 'lit' || mv[0].k === 'set')) {
            const rawSet =
                mv[0].k === 'lit' ? [[mv[0].cp, mv[0].cp]] : mv[0].set;
            const hitSet = setIntersect(rawSet, protRanges);
            const hitCps = setCps(hitSet, 64);
            if (hitCps && hitCps.length === 0) continue;
            if (hitCps) {
              const singleVarMatch = hitCps.length === 1 &&
                      setSize(rawSet) === 1 && mv[0].k === 'set' &&
                      mv[0].name && emittedVars.has(mv[0].name) ?
                  `$${mv[0].name}` :
                  null;
              for (const lv of lVars) {
                const lTxt = renderIcuItems(lv, ...args);
                for (const rv of rVars) {
                  const rTxt = renderIcuItems(rv, ...args);
                  for (const c of hitCps) {
                    const mTxt = singleVarMatch ||
                        fmtKeyCp(ffffSent !== null && c === 0xFFFF ? ffffSent :
                                                                     c);
                    kpEntries.push({
                      cp: c,
                      hasCtx: Boolean(lTxt || rTxt),
                      ctxScore: lv.length + rv.length,
                      line: `${lTxt ? lTxt + ' ' : ''}{ ${mTxt} }${
                          rTxt ? ' ' + rTxt :
                                 ''} > ${hexEsc(sentMap.get(c))} ;`,
                    });
                  }
                }
              }
              continue;
            }
          }

          // General Glushkov marked-position lowering: handles multi-character,
          // quantified (+/*/?), back-to-back, multi-<keep>, and overlapping
          // <keep> spans in a single pass without sweep markers.
          const marked =
              markedIcuKeepPositions(mv)
                  .map(m => ({
                         ante: m.ante,
                         focusProt: setIntersect(m.focus, protRanges),
                         post: m.post,
                       }))
                  .filter(m => m.focusProt.length > 0);
          if (marked.length === 0) continue;
          const markedCps = marked.map(m => setCps(m.focusProt, 256));
          let markedHazard = false;
          if (markedCps.every(Boolean)) {
            for (const lv of lVars) {
              for (const rv of rVars) {
                for (const m of marked) {
                  const anteAlts =
                      commuteIcuBackwardStarVariants(lv.concat(m.ante));
                  const fullPost = m.post.concat(rv);
                  if (anteAlts.some(a => icuGreedyHazard(a, [], true, false)) ||
                      icuGreedyHazard(fullPost, [], false, false)) {
                    markedHazard = true;
                    break;
                  }
                }
                if (markedHazard) break;
              }
              if (markedHazard) break;
            }
          }
          if (markedCps.every(Boolean) && !markedHazard) {
            for (const lv of lVars) {
              for (const rv of rVars) {
                for (let p = 0; p < marked.length; p++) {
                  const anteAlts =
                      commuteIcuBackwardStarVariants(lv.concat(marked[p].ante));
                  const fullPost = marked[p].post.concat(rv);
                  const post = renderIcuItems(fullPost, ...args);
                  for (const fullAnte of anteAlts) {
                    const ante = renderIcuItems(fullAnte, ...args);
                    for (const c of markedCps[p]) {
                      kpEntries.push({
                        cp: c,
                        hasCtx: Boolean(ante || post),
                        ctxScore: fullAnte.length + fullPost.length,
                        line: `${ante ? ante + ' ' : ''}{ ${
                            fmtKeyCp(
                                ffffSent !== null && c === 0xFFFF ? ffffSent :
                                                                    c)} }${
                            post ? ' ' + post :
                                   ''} > ${hexEsc(sentMap.get(c))} ;`,
                      });
                    }
                  }
                }
              }
            }
            continue;
          }

          kpNeedsSweep = true;
          anyKpNeedsSweep = true;
          for (const lv of lVars) {
            const lTxt = renderIcuItems(lv, ...args);
            const lSweep = lTxt ? `${lTxt} ${sweepAtom}?` : '';
            for (const rv of rVars) {
              const rTxt = renderIcuItems(rv, ...args);
              const mTxt = renderIcuItems(mv, ...args);
              kpEntries.push({
                cp: -1,
                hasCtx: true,
                ctxScore: 1000,
                line: `${lSweep ? lSweep + ' ' : ''}{ ( ${mTxt} ) }${
                    rTxt ?
                        ' ' + rTxt :
                        ''} > ${hexEsc(sweepMark)} $1 ${hexEsc(sweepMark)} ;`,
              });
            }
          }
        }
      }
      // Order contextual <keep> rules before context-free `{ c } > sent`
      // rules (and drop contextual rules already subsumed by an unconditional
      // `{ c } > sent` rule in the same pass) so ICU never raises
      // U_RULE_MASK_ERROR.
      const uncondProtectedCps = new Set();
      for (const ke of kpEntries) {
        if (ke.cp >= 0 && !ke.hasCtx) uncondProtectedCps.add(ke.cp);
      }
      const filteredKp = kpEntries.filter(
          ke => !(ke.cp >= 0 && ke.hasCtx && uncondProtectedCps.has(ke.cp)));
      filteredKp.sort((a, b) => {
        if (a.hasCtx !== b.hasCtx) return a.hasCtx ? -1 : 1;
        return b.ctxScore - a.ctxScore;
      });
      const seenKpLines = new Set();
      for (const ke of filteredKp) {
        if (!seenKpLines.has(ke.line)) {
          seenKpLines.add(ke.line);
          pushBody(ke.line);
        }
      }
      if (kpNeedsSweep) {
        const sweepLit = hexEsc(sweepMark);
        pushBody('::Null;');
        pushBody(`{ ${sweepLit} ${sweepLit} } > ;`);
        for (const [cp, sc] of sentMap.entries()) {
          const pCp = formatIcuCp(cp);
          const pSc = hexEsc(sc);
          pushBody(`{ ${sweepLit} ${pCp} } > ${pSc} | ${sweepLit} ;`);
          pushBody(`{ ${sweepLit} ${pSc} } > ${pSc} | ${sweepLit} ;`);
        }
        const nonProtSet = setDiff(icuAnySet, protRanges);
        pushBody(`{ ${sweepLit} ( ${formatIcuSet(nonProtSet)} ) } > $1 | ${
            sweepLit} ;`);
      }
      pushBody('::Null;');
    }

    const seenPassLines = new Set();
    for (const pm of pass) {
      const rule = pm.rule;
      if (!wrapped) pushBody(`# ${rule.id || 'replace'}`);
      const sTxt = rule.toCps.map(escapeIcuTarget).join(' ');
      const lVars = rule.beforeAst ?
          orderContextVarsForIcu(expandAltsForIcu(rule.beforeAst), 'START') :
          [[]];
      const rVars = rule.afterAst ?
          orderContextVarsForIcu(expandAltsForIcu(rule.afterAst), 'END') :
          [[]];
      const afterFirstSet = rVars.reduce(
          (acc, rv) => setUnion(acc, icuSeqFirstChars(rv, [])), []);
      let mVars = expandAltsForIcu(rule.matchAst);
      {
        const unrolled = [];
        for (const mv of mVars) {
          for (const u of unrollOptionalsForIcu(mv, afterFirstSet)) {
            unrolled.push(u);
          }
        }
        mVars = splitIcuIndexBugVariants(orderAndUnrollIcuMatchVars(unrolled));
      }
      for (const mv of mVars) {
        const mTxt = renderIcuItems(
            mv, null, ffffSent, emittedVars, ruleset.classes, keepSentSet);
        const matchCell =
            rule.toCps.length === 0 && mv.length > 1 ? `( ${mTxt} )` : mTxt;
        for (const lv of lVars) {
          const lTxt = renderIcuItems(
              lv, extra, ffffSent, emittedVars, ruleset.classes, keepSentSet);
          for (const rv of rVars) {
            const rTxt = renderIcuItems(
                rv, extra, ffffSent, emittedVars, ruleset.classes, keepSentSet);
            const rLine = `${lTxt ? lTxt + ' ' : ''}{ ${matchCell} }${
                rTxt ? ' ' + rTxt : ''} >${sTxt ? ' ' + sTxt : ''} ;`;
            if (!seenPassLines.has(rLine)) {
              seenPassLines.add(rLine);
              pushBody(rLine);
            }
          }
        }
      }
    }

    if (wrapped) {
      pushBody('::Null;');
      for (const [cp, sc] of sentMap.entries()) {
        const rhs = (ffffSent !== null && cp === 0xFFFF) ? hexEsc(ffffSent) :
                                                           formatIcuCp(cp);
        pushBody(`${hexEsc(sc)} > ${rhs} ;`);
      }
    }
    const passNeedsNfc = pass.some(pm => !pm.nfcPreserving);
    if (passNeedsNfc) {
      pushBody('::NFC;');
    } else if (
        pIdx < passes.length - 1 || ffffSent !== null || sentMap.size > 0) {
      pushBody('::Null;');
    }
  }

  // Finalize escaped sentinel list now that `anyKpNeedsSweep` is known: omit
  // `sweepMark` (`\uFDED`) unless a pass actually used sweep marking.
  const escapedSents = [];
  const sentShadows = [];
  if (sentMap.size > 0 || ffffSent !== null) {
    for (const sc of sentMap.values()) escapedSents.push(sc);
    if (sentMap.size > 0 && anyKpNeedsSweep) escapedSents.push(sweepMark);
    if (ffffSent !== null && !escapedSents.includes(ffffSent)) {
      escapedSents.push(ffffSent);
    }
    if (useNonchars) {
      for (let i = 0; i < escapedSents.length; i++) {
        const plane = 2 + Math.floor(i / 2);
        const low = (i % 2 === 0) ? 0xFFFE : 0xFFFF;
        sentShadows.push((plane << 16) | low);
      }
    }
  }
  if (escapedSents.length > 0) {
    lines.push(`${hexEsc(ESC0)} > ${hexEsc(ESC0)} ${hexEsc(ESC0)} ;`);
    for (let i = 0; i < escapedSents.length; i++) {
      const ones = encodeSentDigits(i);
      if (sentShadows.length > 0) {
        lines.push(`${hexEsc(sentShadows[i])} > ${hexEsc(ESC0)} ${ones} ${
            hexEsc(ESC0)} ;`);
        lines.push(`${hexEsc(escapedSents[i])} > ${hexEsc(sentShadows[i])} ;`);
      } else {
        lines.push(`${hexEsc(escapedSents[i])} > ${hexEsc(ESC0)} ${ones} ${
            hexEsc(ESC0)} ;`);
      }
    }
    lines.push('::Null;');
  }
  if (ffffSent !== null) {
    lines.push(`\\uFFFF > ${hexEsc(ffffSent)} ;`);
    lines.push('::Null;');
  }
  lines.push(...bodyLines);

  if (ffffSent !== null) {
    lines.push(`${hexEsc(ffffSent)} > \\uFFFF ;`);
    lines.push('::Null;');
  }
  if (escapedSents.length > 0) {
    for (let i = escapedSents.length - 1; i >= 0; i--) {
      const ones = encodeSentDigits(i);
      if (sentShadows.length > 0) {
        lines.push(`${hexEsc(sentShadows[i])} > ${hexEsc(escapedSents[i])} ;`);
        lines.push(`${hexEsc(ESC0)} ${ones} ${hexEsc(ESC0)} > ${
            hexEsc(sentShadows[i])} ;`);
      } else {
        lines.push(`${hexEsc(ESC0)} ${ones} ${hexEsc(ESC0)} > ${
            hexEsc(escapedSents[i])} ;`);
      }
    }
    lines.push(`${hexEsc(ESC0)} ${hexEsc(ESC0)} > ${hexEsc(ESC0)} ;`);
    lines.push('::Null;');
  }
  // Re-run DoNotEmit.txt after the block (§5) unless that is provably a no-op
  // (e.g. `hi_Deva` `<reading>`, which only writes ANUSVARA).
  if (rewrites.length > 0 && ruleset.doNotEmit &&
      ruleset.doNotEmit.passes.length > 0 &&
      !canElidePostBlockDoNotEmit(ruleset.doNotEmit, rewrites, passes)) {
    // Text is already NFC here: every pass above either preserves NFC or is
    // followed by `::NFC;`, and the restore / unescape passes only put back
    // characters of the NFC input. A pass separator is therefore enough; no
    // further `::NFC;` is needed before DoNotEmit.txt.
    const lastLine = lines.length > 0 ? lines[lines.length - 1] : '';
    if (lastLine !== '::Null;' && lastLine !== '::NFC;') {
      lines.push('::Null;');
    }
    lines.push('# Post-block UCD DoNotEmit.txt pass (§5)');
    lines.push(lowerDoNotEmitToIcu(
        ruleset.doNotEmit, {skipInitialNfc: true, usedVarNames: emittedVars}));
  }
  return lines.join('\n');
}

/**
 * Lowers a compiled Do-Not-Emit specification into ICU Transliterator rules.
 * @param {*} dneSpec
 * @param {*=} opts
 * @return {string}
 */
function lowerDoNotEmitToIcu(dneSpec, opts) {
  const lines = [];
  if (!(opts && opts.skipInitialNfc)) lines.push('::NFC;');
  const firstPrefPass = dneSpec.passes.find(p => p.isPrefixClosure && p.groups);
  const stemVarNames = [];
  if (firstPrefPass) {
    firstPrefPass.groups.forEach((g, gi) => {
      const base = firstPrefPass.groups.length === 1 ? 'dne_stem' :
                                                       `dne_stem_${gi + 1}`;
      let bareName = base;
      if (opts && opts.usedVarNames) {
        let sfx = 2;
        while (opts.usedVarNames.has(bareName)) bareName = `${base}_${sfx++}`;
        opts.usedVarNames.add(bareName);
      }
      const vName = `$${bareName}`;
      stemVarNames.push(vName);
      const singleRanges = [];
      const multiParts = [];
      for (const pCps of g.prefixes) {
        if (pCps.length === 1) {
          singleRanges.push([pCps[0], pCps[0]]);
        } else {
          multiParts.push(`{${pCps.map(formatIcuCp).join('')}}`);
        }
      }
      const normSingle = rangesNormalize(singleRanges);
      const singleBody =
          normSingle.length > 0 ? formatIcuSet(normSingle).slice(1, -1) : '';
      lines.push(`${vName} = [${singleBody}${multiParts.join('')}] ;`);
    });
  }
  for (let pIdx = 0; pIdx < dneSpec.passes.length; pIdx++) {
    const pass = dneSpec.passes[pIdx];
    const kinds = [];
    for (const entry of pass) {
      if (!kinds.includes(entry.kind)) kinds.push(entry.kind);
    }
    lines.push(
        `# ${dneSpec.scriptName} pass ${pIdx + 1} (${pass.length} sequence${
            pass.length === 1 ? '' : 's'}: ${kinds.join(', ')})`);
    if (pass.isPrefixClosure && pass.groups) {
      pass.groups.forEach((g, gi) => {
        const vName = stemVarNames[gi];
        for (const suf of g.suffixes) {
          const sTxt =
              suf.map(c => c > 0xFFFF ? formatIcuSet([[c, c]]) : formatIcuCp(c))
                  .join(' ');
          lines.push(`${vName} { ${sTxt} } > ;`);
        }
      });
    } else {
      for (const entry of pass) {
        const mTxt =
            entry.from
                .map(c => c > 0xFFFF ? formatIcuSet([[c, c]]) : formatIcuCp(c))
                .join(' ');
        const sTxt = entry.to.map(escapeIcuTarget).join(' ');
        lines.push(`{ ${mTxt} } > ${sTxt} ;`);
      }
    }
    if (pIdx < dneSpec.passes.length - 1) {
      lines.push('::Null;');
    } else {
      lines.push('::NFC;');
    }
  }
  return lines.join('\n');
}

/**
 * Compiles `ruleset` to ICU 78 rules (§6.9): `icu::RegexMatcher` patterns for
 * `<validation>`, UCD `DoNotEmit.txt` `icu::Transliterator` rules (when
 * enabled, applied upstream and after each active normalization block per §5),
 * and `icu::Transliterator` rule blocks for each normalization stage.
 * @param {*} ruleset
 * @param {*} opts
 * @return {*}
 */
function toICU(ruleset, opts) {
  if (!ruleset) return '';
  const maxCols = opts && opts.maxCols !== undefined ? opts.maxCols : 96;
  const hasDne =
      Boolean(ruleset.doNotEmit && ruleset.doNotEmit.passes.length > 0);
  const bannerPrefix = hasDne ? 'UCD DoNotEmit.txt + ' : '';
  const sections = [
    `# Generated from ${bannerPrefix}${formatOrthTagHeader(ruleset)} — ICU 78 (§5, §6.9)`,
  ];

  const hasWfBlock = ruleset.wf.length > 0 ||
      Boolean(ruleset.declaredBlocks && ruleset.declaredBlocks.wf);
  if (hasWfBlock) {
    const accItems = ruleset.wf.filter(x => x.tag === 'accept');
    const wfLines = [
      accItems.length > 1 ?
          '# === <validation> (icu::RegexMatcher on NFC input; call setTimeLimit; all ACCEPT regexes must match) ===' :
          '# === <validation> (icu::RegexMatcher on NFC input; call setTimeLimit) ===',
    ];
    const wfCanAcceptNonchar = accItems.length === 0 ||
        accItems.every(
            a => setIntersect(astChars(a.matchAst), NONCHARACTER_SET).length >
                0);
    const usedWfNames = new Set();
    let rejCounter = 1;
    const allocWfName = (raw, tag) => {
      let base;
      if (raw) {
        base = raw;
      } else if (tag === 'accept') {
        base = 'accept';
      } else {
        while (usedWfNames.has(`reject_${rejCounter}`)) rejCounter++;
        base = `reject_${rejCounter++}`;
      }
      if (usedWfNames.has(base)) {
        let k = 2;
        while (usedWfNames.has(`${base}_${k}`)) k++;
        base = `${base}_${k}`;
      }
      usedWfNames.add(base);
      return base;
    };
    if (wfCanAcceptNonchar) {
      usedWfNames.add('noncharacter');
      wfLines.push('# reject noncharacters (Corrigendum #9, uregex_find)');
      wfLines.push(`REJECT noncharacter = ${formatIcuSet(NONCHARACTER_SET)}`);
    }
    const expandFixedLenIcuSeqs = (ast, maxSeqs) => {
      if (!ast) return [[]];
      switch (ast.k) {
        case 'lit':
        case 'set':
        case 'START':
        case 'END':
          return [[ast]];
        case 'cat': {
          let acc = [[]];
          for (const ch of ast.items) {
            const sub = expandFixedLenIcuSeqs(ch, maxSeqs);
            if (!sub || acc.length * sub.length > maxSeqs) return null;
            const nxt = [];
            for (const p of acc) {
              for (const s of sub) nxt.push(p.concat(s));
            }
            acc = nxt;
          }
          return acc;
        }
        case 'alt': {
          const out = [];
          for (const p of ast.parts) {
            const sub = expandFixedLenIcuSeqs(p, maxSeqs);
            if (!sub || out.length + sub.length > maxSeqs) return null;
            out.push(...sub);
          }
          return mergeSingleCharIcuBranches(out);
        }
        case 'q': {
          if (ast.op !== '?') return null;
          const sub = expandFixedLenIcuSeqs(ast.inner, maxSeqs);
          if (!sub || sub.length + 1 > maxSeqs) return null;
          return sub.concat([[]]);
        }
        default:
          return null;
      }
    };
    const atomSetOf = n =>
        n.k === 'lit' ? [[n.cp, n.cp]] : (n.k === 'set' ? n.set : null);
    const seqToIcuStr = seq => {
      if (seq.length === 0) return '';
      const ast = seq.length === 1 ? seq[0] : {k: 'cat', items: seq};
      return astToIcuRegex(ast, '\\z');
    };
    const wrapIcuAtomic = node => {
      const r = astToIcuRegexNode(node, '\\z');
      return r.atomic ? r.str : `(?:${r.str})`;
    };
    const lowerShieldedRejectDfaToIcu = (item, fullAst) => {
      const {repCpOfCol, colRanges} = partitionContextualRejectCols(item);
      const rDfa = compileContextualRejectDfa(item, repCpOfCol);
      const C = repCpOfCol.length;
      if (rDfa.start < 0) return '\\A[\\u0000-\\uFFFF\\U00010000-\\U0010FFFF]*\\z';
      // Bail to the concise unshielded regex whenever the shielded DFA accepts
      // the exact same language as the unshielded reject DFA (vacuous shields).
      if (fullAst && !rDfa.capped) {
        const uDfa = compileContextualRejectDfa(
            Object.assign({}, item, {shields: []}), repCpOfCol);
        if (!uDfa.capped) {
          const isAcc = (d, q) => q < 0 || Boolean(d.states[q].endAcc);
          let same = isAcc(rDfa, rDfa.start) === isAcc(uDfa, uDfa.start);
          const pSeen = new Set([`${rDfa.start},${uDfa.start}`]);
          const pq = [[rDfa.start, uDfa.start]];
          for (let h = 0; h < pq.length && same; h++) {
            const [qr, qu] = pq[h];
            for (let ci = 0; ci < C; ci++) {
              const nr = qr < 0 ? -1 : rDfa.states[qr].next[ci];
              const nu = qu < 0 ? -1 : uDfa.states[qu].next[ci];
              if (isAcc(rDfa, nr) !== isAcc(uDfa, nu)) {
                same = false;
                break;
              }
              const pk = `${nr},${nu}`;
              if (!pSeen.has(pk)) {
                pSeen.add(pk);
                pq.push([nr, nu]);
              }
            }
          }
          if (same) return astToIcuRegex(fullAst, '\\z');
        }
      }
      const Q = rDfa.states.length;
      const sinkIdx = Q;
      const M = Q + 1;
      const validAcc = new Uint8Array(M);
      for (let q = 0; q < Q; q++) {
        if (rDfa.states[q].endAcc) validAcc[q] = 1;
      }
      validAcc[sinkIdx] = 1;
      // Check if any accepting state is reachable from start
      const reach = new Uint8Array(M);
      const rq = [rDfa.start];
      reach[rDfa.start] = 1;
      let anyAccReach = false;
      for (let h = 0; h < rq.length; h++) {
        const u = rq[h];
        if (validAcc[u]) anyAccReach = true;
        if (u === sinkIdx) continue;
        for (let ci = 0; ci < C; ci++) {
          const dst = rDfa.states[u].next[ci] < 0 ? sinkIdx : rDfa.states[u].next[ci];
          if (!reach[dst]) {
            reach[dst] = 1;
            rq.push(dst);
          }
        }
      }
      if (!anyAccReach) return '\\z\\A';
      // Place `sinkIdx` immediately after `start` so the reverse elimination
      // loop (`k = K - 1 .. 1`) eliminates `sinkIdx` LAST instead of duplicating
      // its `ANY*` wildcard self-loop across every intermediate path.
      const order = [rDfa.start];
      if (reach[sinkIdx] && sinkIdx !== rDfa.start) order.push(sinkIdx);
      for (let q = 0; q < M; q++) {
        if (q !== rDfa.start && q !== sinkIdx && reach[q]) order.push(q);
      }
      const idxOf = new Map(order.map((q, idx) => [q, idx]));
      const K = order.length;
      const A = Array.from(
          {length: K}, () => Array.from({length: K}, () => ({k: 'empty'})));
      const B = Array.from({length: K}, () => ({k: 'empty'}));
      // A set that covers most of Unicode is written as its complement within
      // the scalar values (`[^...]`), which takes one range fewer. The columns
      // never hold noncharacters, so the complement always lists those.
      // Example: every column character but KA ->
      // `[^क\uFDD0-\uFDEF\uFFFE-\uFFFF\U0001FFFE-\U0001FFFF...]`.
      const toSetNode = s => {
        if (setSize(s) > 500000) {
          const comp = setDiff(ANY_SET, s);
          if (comp.length > 0 && comp.length < s.length) {
            return {k: 'negSet', set: comp};
          }
        }
        return {k: 'set', set: s};
      };
      for (let i = 0; i < K; i++) {
        const u = order[i];
        const byJ = new Map();
        for (let ci = 0; ci < C; ci++) {
          const rawDst = u === sinkIdx ? sinkIdx : rDfa.states[u].next[ci];
          const dst = rawDst < 0 ? sinkIdx : rawDst;
          if (!idxOf.has(dst)) continue;
          const j = idxOf.get(dst);
          byJ.set(j, setUnion(byJ.get(j) || [], colRanges[ci]));
        }
        for (const [j, s] of byJ.entries()) A[i][j] = toSetNode(s);
        if (validAcc[u]) B[i] = {k: 'eps'};
      }
      const mkCat = (a, b) => {
        if (a.k === 'empty' || b.k === 'empty') return {k: 'empty'};
        if (a.k === 'eps') return b;
        if (b.k === 'eps') return a;
        const items = (a.k === 'cat' ? a.items : [a])
                          .concat(b.k === 'cat' ? b.items : [b]);
        return {k: 'cat', items};
      };
      const mkAlt = (a, b) => {
        if (a.k === 'empty') return b;
        if (b.k === 'empty') return a;
        const parts = (a.k === 'alt' ? a.parts : [a])
                          .concat(b.k === 'alt' ? b.parts : [b]);
        const nonEps = parts.filter(p => p.k !== 'eps' && p.k !== 'empty');
        const hasEps = parts.some(p => p.k === 'eps');
        if (!nonEps.length) return hasEps ? {k: 'eps'} : {k: 'empty'};
        const core = nonEps.length === 1 ? nonEps[0] : {k: 'alt', parts: nonEps};
        if (!hasEps) return core;
        if (core.k === 'q' && (core.op === '*' || core.op === '?')) return core;
        if (core.k === 'q' && core.op === '+')
          return {k: 'q', inner: core.inner, op: '*'};
        return {k: 'q', inner: core, op: '?'};
      };
      const mkStar = a => {
        if (a.k === 'empty' || a.k === 'eps') return {k: 'eps'};
        if (a.k === 'q' && a.op === '*') return a;
        if (a.k === 'q' && a.op === '+')
          return {k: 'q', inner: a.inner, op: '*'};
        return {k: 'q', inner: a.k === 'q' ? a.inner : a, op: '*'};
      };
      for (let k = K - 1; k >= 1; k--) {
        const loop = mkStar(A[k][k]);
        A[k][k] = {k: 'empty'};
        for (let j = 0; j < k; j++) {
          if (A[k][j].k !== 'empty') A[k][j] = mkCat(loop, A[k][j]);
        }
        if (B[k].k !== 'empty') B[k] = mkCat(loop, B[k]);
        for (let i = 0; i < k; i++) {
          if (A[i][k].k === 'empty') continue;
          const aik = A[i][k];
          A[i][k] = {k: 'empty'};
          for (let j = 0; j < k; j++) {
            if (A[k][j].k !== 'empty')
              A[i][j] = mkAlt(A[i][j], mkCat(aik, A[k][j]));
          }
          if (B[k].k !== 'empty') B[i] = mkAlt(B[i], mkCat(aik, B[k]));
        }
      }
      const finalAst = mkCat(mkStar(A[0][0]), B[0]);
      if (finalAst.k === 'empty') return '\\z\\A';
      if (finalAst.k === 'eps') return '\\A\\z';
      return `\\A(?:${astToIcuRegex(finalAst, '\\z')})\\z`;
    };
    const lowerRejectToIcu = item => {
      const fullParts =
          [item.beforeAst, item.matchAst, item.afterAst].filter(Boolean);
      const fullAst =
          fullParts.length === 1 ? fullParts[0] : {k: 'cat', items: fullParts};
      const rMinLen = item.matchAst ? astMinMaxLen(item.matchAst).min : 0;
      const effShields = (item.shields || []).filter(
          kp => kp.matchAst && astMinMaxLen(kp.matchAst).max >= rMinLen);
      if (effShields.length === 0) {
        return astToIcuRegex(fullAst, '\\z');
      }
      const effItem = effShields.length === item.shields.length ?
          item :
          Object.assign({}, item, {shields: effShields});
      const rSeqs = expandFixedLenIcuSeqs(item.matchAst, 64);
      const rLen = astFixedLength(item.matchAst);
      if (!rSeqs || rLen === null || rLen < 1 ||
          rSeqs.some(sq => sq.some(n => !atomSetOf(n)))) {
        return lowerShieldedRejectDfaToIcu(effItem, fullAst);
      }
      const shieldAlts = [];
      for (const kp of effShields) {
        const kSeqs = expandFixedLenIcuSeqs(kp.matchAst, 64);
        const kbSeqs = expandFixedLenIcuSeqs(kp.beforeAst, 64);
        if (!kSeqs || !kbSeqs || kSeqs.some(sq => sq.some(n => !atomSetOf(n)))) {
          return lowerShieldedRejectDfaToIcu(effItem, fullAst);
        }
        // ICU (?<=...) rejects zero-width \A inside variable-width lookbehind
        // alternatives unless grouped by fixed code-point count; check START.
        for (const kSeq of kSeqs) {
          if (kSeq.length < rLen) continue;
          for (let off = 0; off <= kSeq.length - rLen; off++) {
            const midSlice = kSeq.slice(off, off + rLen);
            const overlapsAny = rSeqs.some(rSq => {
              for (let p = 0; p < rLen; p++) {
                if (setIntersect(atomSetOf(rSq[p]), atomSetOf(midSlice[p]))
                        .length === 0) {
                  return false;
                }
              }
              return true;
            });
            if (!overlapsAny) continue;
            const preList = kbSeqs.map(kb => kb.concat(kSeq.slice(0, off)));
            let lbGuard = '';
            if (!preList.some(pr => pr.length === 0)) {
              const byLen = new Map();
              for (const pr of preList) {
                if (pr.some(n => n.k === 'END')) continue;
                let hasStart = false;
                const real = [];
                for (let idx = 0; idx < pr.length; idx++) {
                  if (pr[idx].k === 'START') {
                    if (idx > 0) {
                      hasStart = null;
                      break;
                    }
                    hasStart = true;
                  } else {
                    real.push(pr[idx]);
                  }
                }
                if (hasStart === null) continue;
                const gKey = `${hasStart ? 'S' : 'M'}:${real.length}`;
                if (!byLen.has(gKey))
                  byLen.set(gKey, {hasStart, len: real.length, alts: []});
                byLen.get(gKey).alts.push(seqToIcuStr(real));
              }
              const lbGroups = [];
              for (const g of byLen.values()) {
                const uniq = Array.from(new Set(g.alts));
                const body =
                    uniq.length === 1 ? uniq[0] : `(?:${uniq.join('|')})`;
                if (g.hasStart) {
                  // `(?<=\A...)` in ICU 78: `\A` has 0 length, so `(?<=\Abody)`
                  // has fixed length `g.len`.
                  lbGroups.push(`(?<=\\A${body})`);
                } else {
                  lbGroups.push(`(?<=${uniq.join('|')})`);
                }
              }
              if (lbGroups.length === 0) continue;
              lbGuard = lbGroups.length === 1 ? lbGroups[0] :
                                                `(?:${lbGroups.join('|')})`;
            }
            const midStr = seqToIcuStr(midSlice);
            const postNodes = kSeq.slice(off + rLen)
                                  .concat(kp.afterAst ? [kp.afterAst] : []);
            let laGuard = '';
            if (postNodes.length > 0) {
              const postAst = postNodes.length === 1 ?
                  postNodes[0] :
                  {k: 'cat', items: postNodes};
              laGuard = `(?=${astToIcuRegex(postAst, '\\z')})`;
            }
            const altStr = `${lbGuard}${midStr}${laGuard}`;
            if (!shieldAlts.includes(altStr)) shieldAlts.push(altStr);
          }
        }
      }
      if (shieldAlts.length === 0) {
        return astToIcuRegex(fullAst, '\\z');
      }
      const bStr = item.beforeAst ? wrapIcuAtomic(item.beforeAst) : '';
      const mStr = wrapIcuAtomic(item.matchAst);
      const aStr = item.afterAst ?
          `(?=${astToIcuRegex(item.afterAst, '\\z')})` :
          '';
      return `${bStr}(?!${shieldAlts.join('|')})${mStr}${aStr}`;
    };
    for (const item of ruleset.wf) {
      if (item.tag === 'keep') {
        wfLines.push(
            `# keep${item.id ? ' ' + item.id : ''} (shields subsequent rejects in stage)`);
        continue;
      }
      const wfName = allocWfName(item.id, item.tag);
      const catAst = item.matchAst;
      if (item.tag === 'reject') {
        wfLines.push(`# reject${item.id ? ' ' + item.id : ''} (uregex_find)`);
        wfLines.push(`REJECT ${wfName} = ${lowerRejectToIcu(item)}`);
      } else {
        wfLines.push(
            `# accept${item.id ? ' ' + item.id : ''} (uregex_matches)`);
        wfLines.push(`ACCEPT ${wfName} = \\A(?:${
            astToIcuRegex(catAst, '\\z')})\\z`);
      }
    }
    sections.push(wfLines.join('\n'));
  }

  if (hasDne) {
    sections.push(
        '# === UCD DoNotEmit.txt (icu::Transliterator — §2.2 & §5) ===\n' +
        lowerDoNotEmitToIcu(ruleset.doNotEmit));
  }

  for (const bKey of ['vn', 'rn', 'in', 'sk']) {
    if (ruleset[bKey].length === 0) continue;
    const tag = KEY_TO_BLOCK[bKey];
    sections.push(
        `# === <${tag}> (icu::Transliterator) ===\n` +
        lowerBlockToIcu(ruleset, bKey));
  }
  const rawIcu = sections.join('\n\n') + '\n';
  return maxCols > 0 ? wrapIcuText(rawIcu, maxCols) : rawIcu;
}

/**
 * Wraps a single generated ICU rule, declaration, or comment line to `maxCols`.
 * @param {string} line
 * @param {number} maxCols
 * @return {string}
 */
function wrapIcuLine(line, maxCols) {
  if (!maxCols || line.length <= maxCols) return line;
  const origIndent = /^ */.exec(line)[0];
  const contIndent = origIndent + '    ';
  const trimmed = line.slice(origIndent.length);

  const secM = /^(# === <[^>]+>)\s+(.+)$/.exec(trimmed);
  if (secM) {
    return origIndent + secM[1] + '\n' +
        wrapCommentWords(origIndent + '    ', '# ', secM[2], maxCols);
  }
  if (trimmed.startsWith('#')) {
    return wrapCommentWords(
        origIndent, '# ', trimmed.replace(/^#\s*/, ''), maxCols);
  }

  const wfM = /^((?:REJECT|ACCEPT)\s+\S+\s*=\s*)(.+)$/.exec(trimmed);
  if (wfM) {
    const prefix = origIndent + wfM[1];
    const rawPat = wfM[2];
    const splitRegexParts = p => {
      const ps = [];
      let start = 0;
      let inBr = false;
      for (let i = 0; i < p.length; i++) {
        const ch = p[i];
        if (ch === '\\') {
          i++;
          continue;
        }
        if (ch === '[') {
          inBr = true;
          continue;
        }
        if (ch === ']') {
          inBr = false;
          continue;
        }
        if (!inBr && i > start && (ch === '|' || p.startsWith('(?:', i))) {
          ps.push(p.slice(start, i));
          start = i;
        }
      }
      if (start < p.length) ps.push(p.slice(start));
      return ps;
    };
    const packParts = ps => {
      const acc = [];
      let cur = prefix + ps[0];
      for (let k = 1; k < ps.length; k++) {
        if (cur.length + ps[k].length <= maxCols)
          cur += ps[k];
        else {
          acc.push(cur);
          cur = contIndent + ps[k];
        }
      }
      acc.push(cur);
      return acc;
    };
    let out = packParts(splitRegexParts(rawPat));
    if (out.length > 1 && !rawPat.startsWith('(?x)')) {
      out = packParts(splitRegexParts('(?x)' + rawPat));
    }
    return out.join('\n');
  }

  // ICU Transliterator rule / variable definition: split at spaces outside
  // `[...]` and between items inside `[...]`.
  const segs = [];
  let i = origIndent.length;
  let brDepth = 0;
  let pendingSpace = false;
  let first = true;
  while (i < line.length) {
    if (line[i] === ' ' && brDepth === 0) {
      while (i < line.length && line[i] === ' ') i++;
      pendingSpace = true;
      continue;
    }
    if (brDepth === 0) {
      const start = i;
      while (i < line.length && line[i] !== ' ' && line[i] !== '[') {
        if (line[i] === '\\') i++;
        i++;
      }
      if (i > start) {
        segs.push({
          sep: first ? '' : (pendingSpace ? ' ' : ''),
          text: line.slice(start, i)
        });
        first = false;
        pendingSpace = false;
      }
      if (i < line.length && line[i] === '[') {
        brDepth++;
        segs.push({sep: first ? '' : (pendingSpace ? ' ' : ''), text: '['});
        first = false;
        pendingSpace = false;
        i++;
      }
    } else {
      if (line[i] === ' ') {
        while (i < line.length && line[i] === ' ') i++;
        pendingSpace = true;
        continue;
      }
      if (line[i] === '[') {
        brDepth++;
        segs.push({sep: pendingSpace ? ' ' : '', text: '['});
        pendingSpace = false;
        i++;
        continue;
      }
      if (line[i] === ']') {
        brDepth--;
        let end = i + 1;
        while (end < line.length && brDepth === 0 && '?*+;'.includes(line[end]))
          end++;
        if (segs.length > 0)
          segs[segs.length - 1].text +=
              (pendingSpace ? ' ' : '') + line.slice(i, end);
        else
          segs.push({sep: '', text: line.slice(i, end)});
        pendingSpace = false;
        i = end;
        continue;
      }
      if (line[i] === '-' && line[i + 1] === ' ') {
        segs.push({sep: pendingSpace ? ' ' : '', text: '-'});
        pendingSpace = true;
        i += 2;
        continue;
      }
      // Read one UnicodeSet atom (escape or char, plus optional `-atom` range).
      // Keep `$variable` references as one unbreakable segment so wrapping
      // does not split them across lines (would cause ICU parse errors).
      const start = i;
      const varRef = line[i] === '$' ?
          /^\$[A-Za-z_][A-Za-z0-9_]*/.exec(line.slice(i)) :
          null;
      if (varRef) {
        i += varRef[0].length;
      } else {
        i = readBracketSetAtom(line, i);
        if (i < line.length && line[i] === '-' && i + 1 < line.length &&
            line[i + 1] !== ']' && line[i + 1] !== ' ') {
          i = readBracketSetAtom(line, i + 1);
        }
      }
      segs.push({sep: pendingSpace ? ' ' : '', text: line.slice(start, i)});
      pendingSpace = false;
    }
  }
  if (!segs.length) return line;
  const out = [];
  let cur = origIndent + segs[0].text;
  for (let k = 1; k < segs.length; k++) {
    const inline = segs[k].sep + segs[k].text;
    if (cur.length + inline.length <= maxCols)
      cur += inline;
    else {
      out.push(cur);
      cur = contIndent + segs[k].text;
    }
  }
  out.push(cur);
  return out.join('\n');
}

/**
 * Wraps every line of generated ICU Transliterator text `text` to `maxCols`.
 * @param {string} text
 * @param {number} maxCols
 * @return {string}
 */
function wrapIcuText(text, maxCols) {
  return String(text)
      .split('\n')
      .map(ln => wrapIcuLine(ln, maxCols))
      .join('\n');
}

export {toICU, wrapIcuText};
