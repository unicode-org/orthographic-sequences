/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * compiler.js: Inheritance resolution, EDGE anchor lowering, compiler pipeline, and normalization runtime.
 */

import {
  MAX_DECL_CHAIN_DEPTH,
  astChars,
  astContainsEdge,
  astFixedLength,
  astMinMaxLen,
  canMatchEmpty,
  canMatchUnanchoredEmpty,
  checkPatternSize,
  cloneElemRecord,
  cloneOrth,
  edgesSeenBy,
  extractDeclRefs,
  parseCharSetExpr,
  parseCharValue,
  parseOrthographyAst,
  parseReplaceTo,
  parseSeqPattern,
  resolveEdgeAst,
  strOverlapsNonEmpty,
  tokenizePattern,
  validatePatternEdge,
} from './ast.js';
import {
  KEY_TO_BLOCK,
  LOWER_ID_RE,
  NONCHARACTER_SET,
  PROFILE_BLOCKS,
  PatternError,
  RESERVED,
  UPPER_CHAR_RE,
  canonicalProfile,
  elemErr,
  fromCps,
  hasUnpairedSurrogate,
  hex4,
  mkErr,
  nfc,
  profileApplies,
  setHas,
  setIntersect,
  setSize,
  setUnion,
  toCps,
  uPlus,
} from './core.js';
import {DNE_RAW, DNE_SUBS} from './data/donotemit_data.js';
import {
  checkIcuNormPattern,
  commuteIcuBackwardStarVariants,
  expandAltsForIcu,
  findAmbiguousReplaceWitness,
  icuGreedyHazard,
  icuSeqFirstChars,
  keptPositions,
  markedIcuKeepPositions,
} from './ir_analysis.js';
import {
  buildNfa,
  computeRightOk,
  epsClosure,
  hasAcceptWithEnd,
  minStartsPerEnd,
  nfaFullMatch,
  nfaSearch,
  stepNfa,
} from './nfa.js';
import {
  detectRulesetScript,
  formatShortCharNames,
  inferIsoScriptFromHint,
  resolveUnicodeCharName,
} from './unicode.js';
import {parseDoNotEmitToOrthography} from './xml.js';

/**
 * Parses a single `<orthography>` or `<ldml>` source into an AST, running
 * standalone compile-level checks when all declarations resolve locally (or
 * `opts.standalone` is set).
 * @param {string} xml
 * @param {*=} opts
 * @return {*}
 */
function parseOrthography(xml, opts) {
  try {
    const res = parseOrthographyAst(xml, opts);
    if (res.ok && (!res.hasExternalRef || (opts && opts.standalone))) {
      const c = compile([res.orth]);
      if (!c.ok) {
        res.orth.errors = c.errors.slice();
        return {ok: false, orth: res.orth, errors: c.errors};
      }
    }
    return {ok: res.ok, orth: res.orth, errors: res.errors};
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;  // stack overflow on deep nesting
    const err = {message: 'the ruleset is nested too deeply', line: 1, col: 1};
    return {ok: false, orth: null, errors: [err]};
  }
}

/**
 * Merges child top-level name declarations into `parentElems` in-place under
 * strict parent-slot textual order: each override stays at its parent slot,
 * never hoisting later parent declarations, so an override (and any child
 * helper spliced before it) can reference only its own inherited parent value,
 * inherited declarations strictly above its parent slot, and earlier child
 * helpers.
 *
 * Example (shared child helper across out-of-order overrides):
 *   Parent: `[a, b]`
 *   Child:  `[h, b(=b|h), a(=a|h)]`
 *   Step 1: `b` splices `h` before slot `b` -> `[a, h, b']`
 *   Step 2: `a` (slot 0) sees `h` is a child-new helper placed after slot 0, so
 *           it hoists `h` before slot `a` -> `[h, a', b']` (never moving any
 *           original parent declaration).
 *
 * @param {!Array<*>} parentElems
 * @param {!Array<*>} childElems
 * @param {!Map<string, *>} parentAllIds
 * @param {!Array<*>} errors
 * @return {!Array<*>}
 */
function mergeNamesInPlace(parentElems, childElems, parentAllIds, errors) {
  const out = parentElems.map(e => cloneElemRecord(e));
  const slotOf = new Map();
  const upperDeclIds = new Set();
  const rebuildSlots = () => {
    slotOf.clear();
    upperDeclIds.clear();
    out.forEach((e, idx) => {
      if (e.a.id) {
        slotOf.set(e.a.id, idx);
        if (e.tag === 'char') upperDeclIds.add(e.a.id);
      }
    });
  };
  rebuildSlots();

  // New child helpers declared above overrides that transitively reference them
  // are spliced/hoisted immediately before the earliest referencing override's
  // parent slot (preserving child declaration order); original parent
  // declarations never move, and unreferenced new declarations append at the end.
  let pendingNew = [];
  const childNewIds = new Set();
  const childOrderOf = new Map();
  let nextChildOrder = 0;
  for (const e of childElems) {
    const eid = e.a.id;
    if (eid && slotOf.has(eid) && !childNewIds.has(eid)) {
      const targetIdx = slotOf.get(eid);
      const movableById = new Map();
      const allUpper = new Set(upperDeclIds);
      for (const p of pendingNew) {
        if (p.id) {
          movableById.set(p.id, p.rec);
          if (p.rec.tag === 'char') allUpper.add(p.id);
        }
      }
      for (let j = targetIdx + 1; j < out.length; j++) {
        const oid = out[j].a.id;
        if (oid && childNewIds.has(oid)) {
          movableById.set(oid, out[j]);
        }
      }
      if (movableById.size > 0) {
        const needed = new Set();
        const q = Array.from(extractDeclRefs(e, allUpper));
        while (q.length > 0) {
          const r = q.pop();
          if (needed.has(r) || !movableById.has(r)) continue;
          needed.add(r);
          for (const sub of extractDeclRefs(movableById.get(r), allUpper)) {
            if (!needed.has(sub)) q.push(sub);
          }
        }
        if (needed.size > 0) {
          const toSplice = [];
          const keptPending = [];
          for (const p of pendingNew) {
            if (p.id && needed.has(p.id))
              toSplice.push(p.rec);
            else
              keptPending.push(p);
          }
          for (let j = out.length - 1; j > targetIdx; j--) {
            const oid = out[j].a.id;
            if (oid && childNewIds.has(oid) && needed.has(oid)) {
              toSplice.push(out[j]);
              out.splice(j, 1);
            }
          }
          // Every helper in `toSplice` is a child-new declaration, so it has a
          // child order.
          toSplice.sort(
              (a, b) => childOrderOf.get(a.a.id) - childOrderOf.get(b.a.id));
          out.splice(targetIdx, 0, ...toSplice);
          pendingNew = keptPending;
          rebuildSlots();
        }
      }
      const idx = slotOf.get(eid);
      const old = out[idx];
      if (old.tag !== e.tag) {
        errors.push(elemErr(
            e, 'id', 0,
            `"${eid}" in <definitions> cannot change element kind from <${
                old.tag}> to <${e.tag}>`));
      }
      out[idx] = cloneElemRecord(e, old.tag === e.tag ? old : null);
    } else {
      if (eid && parentAllIds.has(eid)) {
        const [oldScope, oldTag] = parentAllIds.get(eid);
        errors.push(elemErr(
            e, 'id', 0,
            `<${e.tag} id="${
                eid}"> in <definitions> collides with inherited <${
                oldTag}> in ${oldScope}`));
      }
      if (eid && !childNewIds.has(eid)) {
        childNewIds.add(eid);
        childOrderOf.set(eid, nextChildOrder++);
      }
      pendingNew.push({
        rec: cloneElemRecord(e),
        id: eid || null,
      });
    }
  }
  for (const p of pendingNew) out.push(p.rec);
  return out;
}

/**
 * Appends the child's rules of one profile block to its parent's, tagging
 * each with the child's inheritance stage: a `<keep>` shields only the later
 * rules of its own stage. With `keepAcceptLast`, a child `<keep>` / `<reject>`
 * goes in ahead of the first `<accept>`, so `<validation>` still reads
 * rejects first and accepts last.
 * @param {!Array<*>} parentElems
 * @param {!Array<*>} childElems
 * @param {number} childStage
 * @param {boolean} keepAcceptLast
 * @return {!Array<*>}
 */
function mergeBlockWithStages(
    parentElems, childElems, childStage, keepAcceptLast) {
  const out = parentElems.map(e => cloneElemRecord(e));
  for (const e of childElems) {
    const cloned = cloneElemRecord(e);
    cloned.stage = childStage;
    if (keepAcceptLast && cloned.tag !== 'accept') {
      const accIdx = out.findIndex(x => x.tag === 'accept');
      if (accIdx >= 0) {
        out.splice(accIdx, 0, cloned);
        continue;
      }
    }
    out.push(cloned);
  }
  return out;
}

/**
 * Inherits a parsed `child` orthography onto its `parent` orthography.
 * @param {*} parent
 * @param {*} child
 * @return {*}
 */
function inheritPair(parent, child) {
  const errors = parent.errors.concat(child.errors);
  // If child.parent is set, parseOrthography already reported the root-only
  // unicodeVersion error in child.errors; avoid reporting it twice.
  if (child.unicodeVersion && !child.parent) {
    const off = (child.metaOffs && child.metaOffs.unicodeVersion !== null) ?
        child.metaOffs.unicodeVersion :
        (child.metaOffs ? child.metaOffs.orth : 0);
    errors.push(mkErr(
        child.src, off,
        'unicodeVersion is only allowed on the root <orthography> element; child locales inherit the parent\'s unicodeVersion'));
  }
  if (child.parent && parent.id && child.parent !== parent.id) {
    const off = (child.metaOffs && child.metaOffs.parent !== null) ?
        child.metaOffs.parent :
        (child.metaOffs ? child.metaOffs.orth : 0);
    errors.push(mkErr(
        child.src, off,
        `<orthography parent="${child.parent}"> does not match parent <orthography id="${
            parent.id}">`));
  }
  const childStage = typeof parent.nextStage === 'number' ? parent.nextStage : 1;
  const parentAllIds = new Map();
  for (const e of parent.names) {
    if (e.a.id) parentAllIds.set(e.a.id, ['<definitions>', e.tag]);
  }

  return {
    id: child.id || null,
    parent: child.parent || null,
    unicodeVersion: parent.unicodeVersion || null,
    metaOffs: child.metaOffs ? Object.assign({}, child.metaOffs) : null,
    script: parent.declaredScript ?
        parent.script :
        (child.declaredScript ? child.script :
                                (parent.script || child.script || null)),
    declaredScript: Boolean(parent.declaredScript || child.declaredScript),
    nextStage: childStage + 1,
    names: mergeNamesInPlace(parent.names, child.names, parentAllIds, errors),
    wf: mergeBlockWithStages(parent.wf, child.wf, childStage, true),
    vn: mergeBlockWithStages(parent.vn, child.vn, childStage, false),
    rn: mergeBlockWithStages(parent.rn, child.rn, childStage, false),
    in: mergeBlockWithStages(parent.in, child.in, childStage, false),
    sk: mergeBlockWithStages(parent.sk || [], child.sk || [], childStage, false),
    declaredBlocks: {
      defs: Boolean(parent.declaredBlocks.defs || child.declaredBlocks.defs),
      wf: parent.declaredBlocks.wf || child.declaredBlocks.wf,
      vn: parent.declaredBlocks.vn || child.declaredBlocks.vn,
      rn: parent.declaredBlocks.rn || child.declaredBlocks.rn,
      in: parent.declaredBlocks.in || child.declaredBlocks.in,
      sk: Boolean(parent.declaredBlocks.sk || child.declaredBlocks.sk),
    },
    errors,
    src: child.src,
  };
}

// ===========================================================================
// 7. Single-EDGE symbolic lowering (EDGE -> START / END in item.low).

const MAX_EDGE_FLAT_BRANCHES = 256;

/**
 * Parses a syntactically validated flat sequence string into a symbolic AST
 * preserving source tokens (`U+XXXX`, `[...]`, `UPPER_SNAKE_CASE`, `<set>` and
 * non-EDGE `<pattern>` ids), while unfolding only `<pattern>` ids listed in
 * `edgePatterns` (including inherited `rec.prev` self-references).
 * @param {string} raw
 * @param {!Set<string>} edgePatterns
 * @param {!Map<string, !Object>} resolved
 * @param {?string=} selfId
 * @param {?Object=} selfPrevRec
 * @return {*}
 */
function parseSymbolicEdgeAst(raw, edgePatterns, resolved, selfId, selfPrevRec) {
  const toks = tokenizePattern(raw);
  const altNodes = [];
  let items = [];
  const flushCat = () => {
    altNodes.push(items.length === 1 ? items[0] : {k: 'cat', items});
    items = [];
  };
  for (const t of toks) {
    if (t.kind === 'op' && t.text === '|') {
      flushCat();
      continue;
    }
    if (t.kind === 'op') {
      const last = items[items.length - 1];
      items[items.length - 1] = {k: 'q', inner: last, op: t.text};
      continue;
    }
    if (t.kind === 'id' && t.text === 'EDGE') {
      items.push({k: 'EDGE', idx: t.idx});
      continue;
    }
    if (t.kind === 'id' && edgePatterns.has(t.text)) {
      if (selfId && t.text === selfId && selfPrevRec) {
        items.push(parseSymbolicEdgeAst(
            selfPrevRec.a.match, edgePatterns, resolved, selfId,
            selfPrevRec.prev));
      } else {
        const entry = resolved.get(t.text);
        if (entry && entry.rec) {
          items.push(parseSymbolicEdgeAst(
              entry.rec.a.match, edgePatterns, resolved, t.text,
              entry.rec.prev));
        }
      }
      continue;
    }
    let maxLen = 1;
    let canEmpty = false;
    if (t.kind === 'id' && resolved.has(t.text)) {
      const entry = resolved.get(t.text);
      if (entry.kind === 'pattern' && entry.ast) {
        maxLen = astMinMaxLen(entry.ast).max;
        canEmpty = canMatchEmpty(entry.ast);
      }
    }
    items.push({k: 'tok', text: t.text, maxLen, canMatchEmpty: canEmpty});
  }
  flushCat();
  return altNodes.length === 1 ? altNodes[0] : {k: 'alt', parts: altNodes};
}

/**
 * Distributes `alt` over `cat` in a resolved symbolic AST (containing only
 * `tok`, `q`, `START`, `END`, `cat`, `alt`) into flat parens-free sequences.
 * @param {*} node
 * @param {string} where
 * @return {!Array<!Array<string>>}
 */
function flattenSymbolicAst(node, where) {
  if (node.k === 'START') return [['START']];
  if (node.k === 'END') return [['END']];
  if (node.k === 'tok') return [[node.text]];
  if (node.k === 'q') {
    const inner = flattenSymbolicAst(node.inner, where);
    if (inner.length !== 1 || inner[0].length !== 1) {
      throw new PatternError(
          `${where}: quantifier '${node.op}' cannot wrap a multi-atom pattern`,
          0);
    }
    return [[inner[0][0] + node.op]];
  }
  if (node.k === 'alt') {
    const out = [];
    for (const p of node.parts) {
      for (const seq of flattenSymbolicAst(p, where)) {
        out.push(seq);
        if (out.length > MAX_EDGE_FLAT_BRANCHES) {
          throw new PatternError(
              `${where}: EDGE expansion exceeds ${MAX_EDGE_FLAT_BRANCHES} branches`,
              0);
        }
      }
    }
    return out;
  }
  if (node.k === 'cat') {
    let acc = [[]];
    for (const it of node.items) {
      const sub = flattenSymbolicAst(it, where);
      const next = [];
      for (const left of acc) {
        for (const right of sub) {
          next.push(left.concat(right));
          if (next.length > MAX_EDGE_FLAT_BRANCHES) {
            throw new PatternError(
                `${where}: EDGE expansion exceeds ${MAX_EDGE_FLAT_BRANCHES} branches`,
                0);
          }
        }
      }
      acc = next;
    }
    return acc;
  }
  return [];
}

/**
 * Lowers a validated rule attribute's `EDGE` anchors (including any referenced
 * `edgePatterns` such as `<pattern id="boundary" match="standalone | EDGE"/>`)
 * into a flat symbolic string using the engine's directed internal anchors
 * `START` and `END`, while preserving every non-`EDGE` `<set>` and `<pattern>`
 * identifier symbolically for Pynini and LGR code generation.
 *
 * Examples:
 * - lookahead `standalone | EDGE`         -> `standalone | END`
 * - lookahead `boundary`                  -> `standalone | END`
 * - reject    `EDGE combining_mark`       -> `START combining_mark`
 * - reject    `boundary VIRAMA boundary`  ->
 *     `standalone VIRAMA standalone | standalone VIRAMA END | START VIRAMA standalone | START VIRAMA END`
 * @param {string} raw
 * @param {string} tag
 * @param {string} attr
 * @param {?Object} rawAttrs
 * @param {!Set<string>} edgePatterns
 * @param {!Map<string, !Object>} resolved
 * @param {string} where
 * @return {string}
 */
function lowerEdgeSymbolic(
    raw, tag, attr, rawAttrs, edgePatterns, resolved, where) {
  const sees = edgesSeenBy(tag, attr, rawAttrs);
  const symAst = parseSymbolicEdgeAst(raw, edgePatterns, resolved);
  if (!astContainsEdge(symAst)) return raw;
  const loweredAst = resolveEdgeAst(
      symAst, sees, where, {tag, attr, rawAttrs});
  const branches = flattenSymbolicAst(loweredAst, where);
  const out = [];
  for (const seq of branches) {
    const text = seq.join(' ');
    if (text && !out.includes(text)) out.push(text);
  }
  return out.join(' | ');
}

/**
 * Builds compiled Do-Not-Emit passes for `rulesetOrObj` or `localeHint`.
 * @param {*} rulesetOrObj
 * @param {?string=} localeHint
 * @return {*}
 */
function buildDoNotEmitSpec(rulesetOrObj, localeHint) {
  const probe = (rulesetOrObj && rulesetOrObj.classes) ?
      rulesetOrObj :
      {classes: rulesetOrObj, script: null};
  const sm = detectRulesetScript(probe, localeHint);
  let body = (sm && sm.code && DNE_RAW[sm.code]) || '';
  if (!body) return null;
  for (const [tok, full] of DNE_SUBS) {
    body = body.split(tok).join(full);
  }
  const rawRules = parseDoNotEmitToOrthography(body).filter(
      r => r.kind !== 'Malayalam_Chillu');
  if (!rawRules.length) return null;
  const entries = rawRules.map((r, idx) => {
    const lhsStr = fromCps(r.from);
    const rhsStr = fromCps(r.to);
    const isPrefId = r.from.length > r.to.length && r.to.length > 0 &&
        r.to.every((c, k) => r.from[k] === c);
    return {
      idx,
      from: r.from,
      to: r.to,
      kind: r.kind || 'DoNotEmit',
      lhsStr,
      rhsStr,
      suffix: isPrefId ? r.from.slice(r.to.length) : null,
      suffixStr: isPrefId ? lhsStr.slice(rhsStr.length) : null,
    };
  });
  // Separate prefix-identity entries (`C + suffix -> C`, e.g. Devanagari
  // right-stem `ख + ्ा -> ख` and `ख + ्\u200Dा -> ख`) into a
  // compact output-tape closure pass so stacked repetitions (`ख्ा्ा्ा`,
  // `ख्\u200Dा्\u200Dा्\u200Dा`, `ख्ा़्ा`) collapse in one
  // pass without creating 1-rule topological cycles.
  const ordered = entries.slice().sort(
      (a, b) => (b.from.length - a.from.length) || (a.idx - b.idx));
  const rawPref = ordered.filter(e => e.suffixStr !== null);
  const allSufs = Array.from(new Set(rawPref.map(e => e.suffixStr)));
  const prefixFreeSufs = allSufs.every(
      (s1, i) => allSufs.every((s2, j) => i === j || !s1.startsWith(s2)));
  const prefEntries = prefixFreeSufs ? rawPref : [];
  const prefSet = new Set(prefEntries);
  const nonPrefOrdered = ordered.filter(e => !prefSet.has(e));

  const nonPrefPasses = [];
  let remaining = nonPrefOrdered.slice();
  while (remaining.length > 0) {
    const pass = [];
    const nextRem = [];
    for (const entry of remaining) {
      const fedByRemaining = remaining.some(
          o => o !== entry &&
              (strOverlapsNonEmpty(o.rhsStr, entry.lhsStr) ||
               (o.rhsStr !== entry.rhsStr &&
                strOverlapsNonEmpty(nfc(o.rhsStr), entry.lhsStr)) ||
               (() => {
                 const maxK =
                     Math.min(entry.lhsStr.length - 1, o.lhsStr.length - 1);
                 for (let k = 1; k <= maxK; k++) {
                   if (entry.lhsStr.endsWith(o.lhsStr.slice(0, k))) {
                     const candLhs = entry.lhsStr.slice(0, -k) + o.rhsStr;
                     if (entries.some(e3 => e3.lhsStr === candLhs)) {
                       return true;
                     }
                   }
                 }
                 return false;
               })()));
      const overlapsPassLhs =
          pass.some(p => strOverlapsNonEmpty(entry.lhsStr, p.lhsStr));
      if (!fedByRemaining && !overlapsPassLhs) {
        pass.push(entry);
      } else {
        nextRem.push(entry);
      }
    }
    nonPrefPasses.push(pass);
    if (nextRem.length === remaining.length) {
      nonPrefPasses[nonPrefPasses.length - 1].push(nextRem.shift());
    }
    remaining = nextRem;
  }

  let passes;
  if (prefEntries.length === 0) {
    passes = nonPrefPasses;
  } else {
    const byPref = new Map();
    for (const e of prefEntries) {
      if (!byPref.has(e.rhsStr)) {
        byPref.set(e.rhsStr, {to: e.to, rhsStr: e.rhsStr, sufs: new Map()});
      }
      byPref.get(e.rhsStr).sufs.set(e.suffixStr, e.suffix);
    }
    const bySufSig = new Map();
    for (const info of byPref.values()) {
      const sKeys =
          Array.from(info.sufs.keys())
              .sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
      const sig = sKeys.join('\0');
      if (!bySufSig.has(sig)) {
        bySufSig.set(sig, {
          prefixes: [],
          suffixes: sKeys.map(k => info.sufs.get(k)),
        });
      }
      bySufSig.get(sig).prefixes.push(info.to);
    }
    const makePrefPass = () => {
      const arr = prefEntries.slice();
      arr.isPrefixClosure = true;
      arr.groups = Array.from(bySufSig.values());
      return arr;
    };
    if (nonPrefPasses.length === 0) {
      passes = [makePrefPass()];
    } else {
      const needsPre = prefEntries.some(
          pe => nonPrefOrdered.some(
              ne => strOverlapsNonEmpty(pe.rhsStr, ne.lhsStr)));
      const needsPost = nonPrefOrdered.some(
          ne => prefEntries.some(
              pe => strOverlapsNonEmpty(ne.rhsStr, pe.lhsStr) ||
                  strOverlapsNonEmpty(nfc(ne.rhsStr), pe.lhsStr)));
      passes = [];
      if (needsPre) passes.push(makePrefPass());
      passes.push(...nonPrefPasses);
      if (needsPost || !needsPre) passes.push(makePrefPass());
    }
  }

  return {
    scriptCode: sm.code,
    scriptName: sm.name,
    entryCount: entries.length,
    entries,
    passes,
  };
}

/**
 * Compiles an inheritance chain `[rootOrth, ..., leafOrth]` into a flattened
 * executable `ruleset`. Implements universal in-place redeclaration and
 * definition-before-usage name resolution.
 * @param {*} chain
 * @param {*=} opts
 * @return {*}
 */
function compile(chain, opts) {
  try {
    return compileImpl(chain, opts);
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;  // stack overflow on deep nesting
    const err = {message: 'the ruleset is nested too deeply', line: 1, col: 1};
    return {ok: false, ruleset: null, errors: [err]};
  }
}

/**
 * Compiles an orthography XML string, parsed object, or inheritance chain.
 * @param {*} chain
 * @param {*=} opts
 * @return {{ok: boolean, ruleset: *, errors: !Array<*>}}
 */
function compileImpl(chain, opts) {
  const items = Array.isArray(chain) ? chain : [chain];
  if (items.length === 0) {
    return {
      ok: false,
      ruleset: null,
      errors: [{
        message: 'compile() requires at least one orthography',
        line: 1,
        col: 1
      }]
    };
  }

  const parsedChain = [];
  for (let i = 0; i < items.length; i++) {
    let item = items[i];
    if (!item) {
      return {
        ok: false,
        ruleset: null,
        errors: [{message: `null orthography at index ${i}`, line: 1, col: 1}]
      };
    }
    if (typeof item === 'string') {
      const inheritedScript =
          (parsedChain.find(x => x.declaredScript) || {}).script || null;
      const p = parseOrthography(
          item,
          i > 0 ? {hasParent: true, script: inheritedScript || undefined} :
                  undefined);
      if (!p.orth) return {ok: false, ruleset: null, errors: p.errors};
      parsedChain.push(cloneOrth(p.orth));
    } else if (
        item && typeof item === 'object' && ('orth' in item || 'ok' in item)) {
      if (!item.ok || !item.orth) {
        return {ok: false, ruleset: null, errors: item.errors || []};
      }
      parsedChain.push(cloneOrth(item.orth));
    } else {
      parsedChain.push(cloneOrth(item));
    }
  }

  const optScript = (opts && opts.script) || null;
  const explicitOptScript =
      optScript || inferIsoScriptFromHint(opts && opts.locale) || null;

  // The script declared first in the chain (normally by the root
  // `<orthography id="Deva">`) governs every later item (see inheritPair): a
  // descendant's own guess or a locale hint (`sd` -> `Arab`) must never restamp
  // its declarations and rules, so `Deva -> sd -> sd_kutch` resolves character
  // names in `Deva` throughout. Items before any declaration keep the script
  // that parseOrthography guessed from their content.
  let chainScript = null;
  for (const orthItem of parsedChain) {
    if (explicitOptScript && !orthItem.declaredScript) {
      orthItem.script = explicitOptScript;
    }
    const stampScript = chainScript || (orthItem && orthItem.script);
    if (stampScript) {
      for (const r of orthItem.names) {
        if (!r.script || !orthItem.declaredScript) r.script = stampScript;
      }
      for (const bKey of ['wf', 'vn', 'rn', 'in', 'sk']) {
        for (const r of orthItem[bKey]) {
          if (!r.script || !orthItem.declaredScript) r.script = stampScript;
        }
      }
    }
    if (!chainScript && orthItem && orthItem.declaredScript) {
      chainScript = orthItem.script;
    }
  }
  let merged = parsedChain[0];
  for (let i = 1; i < parsedChain.length; i++) {
    merged = inheritPair(merged, parsedChain[i]);
  }
  // An explicit `script` option wins; otherwise a script declared in the chain
  // outranks one that is only inferred from the `locale` option.
  const activeScript =
      optScript || chainScript || explicitOptScript || merged.script || null;
  const assignRecScript = rec => {
    let cur = rec;
    while (cur) {
      if (!cur.script) cur.script = activeScript;
      cur = cur.prev;
    }
  };
  for (const r of merged.names) assignRecScript(r);
  for (const bKey of ['wf', 'vn', 'rn', 'in', 'sk']) {
    for (const r of merged[bKey]) assignRecScript(r);
  }

  const errors = merged.errors.slice();
  const mergedIndexById = new Map();
  for (let i = 0; i < merged.names.length; i++) {
    const rec = merged.names[i];
    const eid = rec.a.id;
    const validId = rec.tag === 'char' ?
        (UPPER_CHAR_RE.test(eid || '') && eid !== 'ANY') :
        LOWER_ID_RE.test(eid || '');
    if (!eid || !validId || RESERVED.has(eid) || mergedIndexById.has(eid)) {
      continue;
    }
    mergedIndexById.set(eid, {rec, idx: i});
  }

  const resolved =
      new Map();  // id -> {kind: 'char'|'set'|'pattern', ...}
  const charAliases = new Map();  // UPPER_ID -> cp
  const topoNames = [];

  const formatLaterDeclError = (callerTag, selfName, callerRec, ref, laterRec,
      isChar) => {
    const refLabel = isChar ? `<char id="${ref}">` : `"${ref}"`;
    const sameFileLater =
        laterRec.src && callerRec.src && laterRec.src === callerRec.src &&
        laterRec.off > callerRec.off;
    if (sameFileLater) {
      const ln = laterRec.src.pos(laterRec.off).line;
      return `<${callerTag} id="${selfName}"> references ${
          refLabel} before its definition (on line ${ln}); declare "${
          ref}" before "${selfName}"`;
    }
    let orig = laterRec;
    while (orig.prev) orig = orig.prev;
    let whereOrig = 'the parent';
    if (orig.src) {
      const ln = orig.src.pos(orig.off).line;
      whereOrig = orig.src.label ? `${orig.src.label} (line ${ln})` :
                                   `the parent (line ${ln})`;
    }
    return `<${callerTag} id="${selfName}"> cannot reference ${
        refLabel} because "${ref}" is defined later in ${
        whereOrig}; overrides follow strict parent-slot order`;
  };

  function resolvePriorId(ref, callerIdx, callerTag, selfName, callerRec) {
    if (resolved.has(ref)) return resolved.get(ref);
    if (mergedIndexById.has(ref)) {
      const laterRec = mergedIndexById.get(ref).rec;
      throw new PatternError(
          formatLaterDeclError(
              callerTag, selfName, callerRec, ref, laterRec, false),
          callerIdx);
    }
    throw new PatternError(`unknown reference "${ref}"`, callerIdx);
  }

  const makeForwardCharCheck = (callerTag, selfName, callerRec, curIdx) =>
      (tok, idx) => {
        const entry = mergedIndexById.get(tok);
        if (entry && entry.rec.tag === 'char' && entry.idx > curIdx) {
          throw new PatternError(
              formatLaterDeclError(
                  callerTag, selfName, callerRec, tok, entry.rec, true),
              idx);
        }
      };

  function evalElem(rec, selfName, inhDepth, curIdx) {
    const curDepth = inhDepth || 0;
    if (curDepth >= MAX_DECL_CHAIN_DEPTH) {
      throw new PatternError(
          `inheritance redeclaration chain for "${selfName}" exceeds depth ${
              MAX_DECL_CHAIN_DEPTH}`,
          0);
    }
    let inhVal = null;
    const getInheritedVal = () => {
      if (!inhVal && rec.prev !== null) {
        inhVal = evalElem(rec.prev, selfName, curDepth + 1, curIdx);
      }
      return inhVal;
    };
    const charOpts = {
      unicodeVersion: merged.unicodeVersion || null,
      checkForwardChar:
          makeForwardCharCheck(rec.tag, selfName, rec, curIdx),
    };
    if (rec.tag === 'char') {
      if (!('value' in rec.a)) {
        return {kind: 'char', cp: null, rec, hadEvalError: true};
      }
      const effScript = rec.script || activeScript;
      let shadowedCp = null;
      try {
        shadowedCp =
            resolveUnicodeCharName(selfName, effScript, {allowDefer: false});
      } catch (_) {
        // Unknown, ambiguous, or multi-script names are valid `<char>` ids.
      }
      if (typeof shadowedCp === 'number') {
        const needle = `<char id="${selfName}"> cannot shadow built-in`;
        if (!errors.some(e => e.message.includes(needle))) {
          errors.push(elemErr(
              rec, 'id', 0,
              `<char id="${selfName}"> cannot shadow built-in Unicode character name '${
                  selfName}' [${uPlus(shadowedCp)}]; choose a distinct alias name`));
        }
      }
      const res = parseCharValue(
          rec.a.value, effScript, false, charAliases, charOpts);
      return {
        kind: 'char',
        cp: res.cp,
        rec,
        hadEvalError: res.deferred || res.cp === null,
      };
    }
    if (rec.tag === 'set') {
      if (!('value' in rec.a)) {
        return {kind: 'set', set: [], rec, hadEvalError: true};
      }
      const res = parseCharSetExpr(rec.a.value, (ref, idx) => {
        if (ref === selfName) {
          const iv = getInheritedVal();
          if (!iv) {
            throw new PatternError(
                `self-reference to "${ref}" without an inherited definition`,
                idx);
          }
          if (iv.hadEvalError) return {known: false, set: null};
          return {known: true, set: iv.set};
        }
        const target = resolvePriorId(ref, idx, rec.tag, selfName, rec);
        if (target.kind !== 'set') {
          throw new PatternError(
              `<set id="${selfName}"> cannot reference <pattern id="${ref}">`,
              idx);
        }
        if (target.hadEvalError) return {known: false, set: null};
        return {known: true, set: target.set};
      }, rec.script || activeScript, false, charAliases, charOpts);
      return {
        kind: 'set',
        set: res.known ? res.set : [],
        rec,
        hadEvalError: !res.known,
      };
    }
    if (rec.tag === 'pattern') {
      if (!('match' in rec.a)) {
        return {
          kind: 'pattern',
          ast: {k: 'set', set: [], name: selfName},
          rec,
          hadEvalError: true,
        };
      }
      let refHadError = false;
      const ast = parseSeqPattern(rec.a.match, (ref, idx) => {
        if (ref === selfName) {
          const iv = getInheritedVal();
          if (!iv) {
            throw new PatternError(
                `pattern ${selfName}: self-reference to "${
                    ref}" without an inherited definition`,
                idx);
          }
          if (iv.hadEvalError) refHadError = true;
          return iv.ast;
        }
        const target = resolvePriorId(ref, idx, rec.tag, selfName, rec);
        if (target.hadEvalError) refHadError = true;
        return target.kind === 'set' ? {k: 'set', set: target.set, name: ref} :
                                       target.ast;
      }, `pattern ${selfName}`, rec.script || activeScript, false, false,
          charAliases, charOpts);
      if (!refHadError && canMatchUnanchoredEmpty(ast)) {
        throw new PatternError(
            `<pattern id="${
                selfName}"> can match the empty string; write ? or * at point of use`,
            0);
      }
      if (!refHadError) {
        validatePatternEdge(ast, `pattern ${selfName}`);
      }
      checkPatternSize(ast, `pattern ${selfName}`);
      return {kind: 'pattern', ast, rec, hadEvalError: refHadError};
    }
    throw new PatternError(`unexpected declaration <${rec.tag}>`, 0);
  }

  for (let mIdx = 0; mIdx < merged.names.length; mIdx++) {
    const rec = merged.names[mIdx];
    const eid = rec.a.id;
    if (!eid || !mergedIndexById.has(eid) ||
        mergedIndexById.get(eid).idx !== mIdx) {
      continue;
    }
    const exprAttr =
        (rec.tag === 'set' || rec.tag === 'char') ? 'value' : 'match';
    let out;
    try {
      out = evalElem(rec, eid, 0, mIdx);
    } catch (ex) {
      if (ex instanceof PatternError) {
        errors.push(elemErr(rec, exprAttr, ex.idx, ex.message));
        out = rec.tag === 'char' ?
            {kind: 'char', cp: null, rec, hadEvalError: true} :
            (rec.tag === 'set' ?
                 {kind: 'set', set: [], rec, hadEvalError: true} :
                 {
                   kind: 'pattern',
                   ast: {k: 'set', set: [], name: eid},
                   rec,
                   hadEvalError: true,
                 });
      } else {
        throw ex;
      }
    }
    resolved.set(eid, out);
    if (out.kind === 'char') {
      if (!out.hadEvalError && typeof out.cp === 'number') {
        charAliases.set(eid, out.cp);
      }
    } else {
      topoNames.push({
        kind: out.kind,
        id: eid,
        ord: rec.ord,
        line: rec.line,
        rec,
      });
    }
  }

  // `classes` holds the characters of every <set>; `defs` holds every
  // <pattern> AST; `edgePatterns` tracks <pattern> ids whose AST contains EDGE
  // so rule lowering specializes them to START / END per context direction.
  const classes = new Map();
  const defs = new Map();
  const edgePatterns = new Set();
  for (const [name, entry] of resolved.entries()) {
    if (entry.kind === 'char') continue;
    if (entry.kind === 'set') {
      classes.set(name, entry.set);
    } else {
      defs.set(name, entry.ast);
      if (astContainsEdge(entry.ast)) edgePatterns.add(name);
    }
  }

  const resolveInBlock = (ref, idx) => {
    if (classes.has(ref)) return {k: 'set', set: classes.get(ref), name: ref};
    if (defs.has(ref)) return defs.get(ref);
    throw new PatternError(`unknown reference "${ref}"`, idx);
  };

  const compiledBlocks = {wf: [], vn: [], rn: [], in: [], sk: []};
  for (const bKey of ['wf', 'vn', 'rn', 'in', 'sk']) {
    for (const rec of merged[bKey]) {
      const recScript = rec.script || activeScript;
      const item = {
        tag: rec.tag,
        id: rec.a.id || null,
        ord: rec.ord,
        line: rec.line,
        stage: typeof rec.stage === 'number' ? rec.stage : 0,
        origin: (rec.src && rec.src.label) || null,
        script: recScript,
        redeclared: rec.prev !== null,
        raw: rec.a,
        // `raw` with EDGE anchors specialized to START / END
        // (`lowerEdgeSymbolic`): what the Pynini and LGR lowerings work on.
        low: {},
        beforeAst: null,
        matchAst: null,
        afterAst: null,
        beforeNfa: null,
        matchNfa: null,
        afterRevNfa: null,
        toCps: null,
        keeps: null,
        shields: null,
      };
      const whereBase = `${rec.tag}${item.id ? ' ' + item.id : ''}`;
      for (const attr of ['lookbehind', 'match', 'lookahead']) {
        if (attr in rec.a) {
          try {
            const where = `${whereBase} ${attr}`;
            const srcAst = parseSeqPattern(
                rec.a[attr], resolveInBlock, where, recScript, false, false,
                charAliases);
            checkPatternSize(srcAst, where);
            if (attr === 'match' &&
                (rec.tag === 'replace' || rec.tag === 'keep' ||
                 rec.tag === 'reject')) {
              if (canMatchEmpty(srcAst)) {
                throw new PatternError(
                    `<${rec.tag}${
                        item.id ? ` id="${item.id}"` :
                                  ''}> match cannot match the empty string`,
                    0);
              }
            }
            const hasEdge = astContainsEdge(srcAst);
            const sees = edgesSeenBy(rec.tag, attr, rec.a);
            const ast = hasEdge ?
                resolveEdgeAst(
                    srcAst, sees, where,
                    {tag: rec.tag, attr, rawAttrs: rec.a}) :
                srcAst;
            item.low[attr] = hasEdge ?
                lowerEdgeSymbolic(
                    rec.a[attr], rec.tag, attr, rec.a, edgePatterns, resolved,
                    where) :
                rec.a[attr];
            if (bKey !== 'wf' && attr !== 'match') {
              checkIcuNormPattern(ast, where);
            }
            if (attr === 'lookbehind') {
              item.beforeAst = ast;
              item.beforeNfa = buildNfa(ast, false);
            } else if (attr === 'match') {
              item.matchAst = ast;
              item.matchNfa = buildNfa(ast, false);
            } else {
              item.afterAst = ast;
              item.afterRevNfa = buildNfa(ast, true);
            }
          } catch (ex) {
            if (ex instanceof PatternError)
              errors.push(elemErr(rec, attr, ex.idx, ex.message));
            else
              throw ex;
          }
        }
      }
      if (bKey !== 'wf' && item.matchAst) {
        try {
          const follow = item.afterAst ?
              expandAltsForIcu(item.afterAst)
                  .reduce(
                      (acc, rv) => setUnion(acc, icuSeqFirstChars(rv, [])),
                      []) :
              [];
          checkIcuNormPattern(
              item.matchAst, `${whereBase} match`,
              {follow, unrolled: rec.tag === 'replace'});
          if (rec.tag === 'keep') {
            const mVars = expandAltsForIcu(item.matchAst);
            const lVars =
                item.beforeAst ? expandAltsForIcu(item.beforeAst) : [[]];
            const rVars =
                item.afterAst ? expandAltsForIcu(item.afterAst) : [[]];
            for (const mv of mVars) {
              if (mv.length === 1 && (mv[0].k === 'lit' || mv[0].k === 'set')) {
                continue;
              }
              const marked = markedIcuKeepPositions(mv);
              for (const lv of lVars) {
                for (const rv of rVars) {
                  for (const m of marked) {
                    const anteAlts =
                        commuteIcuBackwardStarVariants(lv.concat(m.ante));
                    const fullPost = m.post.concat(rv);
                    if (anteAlts.some(
                            a => icuGreedyHazard(a, [], true, false)) ||
                        icuGreedyHazard(fullPost, [], false, false)) {
                      throw new PatternError(
                          `${whereBase}: quantified <keep> pattern overlaps adjacent context for single-pass ICU Transliterator lowering; disambiguate the quantifier boundary`,
                          0);
                    }
                  }
                }
              }
            }
          }
        } catch (ex) {
          if (ex instanceof PatternError)
            errors.push(elemErr(rec, 'match', ex.idx, ex.message));
          else
            throw ex;
        }
      }
      if (rec.tag === 'replace') {
        if ('to' in rec.a) {
          try {
            item.toCps = parseReplaceTo(
                             rec.a.to, recScript, false, `${whereBase} to`,
                             charAliases)
                             .cps;
          } catch (ex) {
            if (ex instanceof PatternError)
              errors.push(elemErr(rec, 'to', ex.idx, ex.message));
            else
              throw ex;
          }
        } else {
          item.toCps = [];
        }
        if (item.toCps !== null && item.matchAst && item.matchNfa) {
          const isDel = item.toCps.length === 0;
          const amb = findAmbiguousReplaceWitness(
              item.matchAst, item.matchNfa, item.afterAst, item.beforeAst,
              isDel);
          if (amb) {
            errors.push(elemErr(
                rec, 'match', 0,
                `${whereBase}: ${
                    isDel ? 'deleting' :
                            'replacing'} <replace> match ends ambiguously ([${
                    formatShortCharNames(amb.shortMatch)}] vs [${
                    formatShortCharNames(
                        amb.longMatch)}]); anchor the end in lookahead= (e.g. lookahead="not_x | EDGE") or split into deduplication + fixed-length replacement`));
          }
        }
      }
      item._rec = rec;
      compiledBlocks[bKey].push(item);
    }
    // Attach file-order per-stage <keep> scopes (§6.3): <keep> rules protect
    // only subsequent <reject> / <replace> rules in the same locale stage,
    // clearing protection across parent-to-child stage boundaries.
    const blkItems = compiledBlocks[bKey];
    if (bKey === 'wf') {
      const stageKeepsByStage = new Map();
      for (const it of blkItems) {
        if (it.tag === 'keep' && it.matchAst) {
          if (!stageKeepsByStage.has(it.stage))
            stageKeepsByStage.set(it.stage, []);
          stageKeepsByStage.get(it.stage).push(it);
        } else if (it.tag === 'reject') {
          const priorKeeps = stageKeepsByStage.get(it.stage) || [];
          const rChars = it.matchAst ? astChars(it.matchAst) : [];
          const rLen = it.matchAst ? astMinMaxLen(it.matchAst) : {min: 0, max: 0};
          it.shields = priorKeeps.filter(kp => {
            if (rChars.length === 0) return false;
            if (setIntersect(rChars, astChars(kp.matchAst)).length === 0) {
              return false;
            }
            // A single <keep> span [a, e) shields a <reject> span [c, d) iff
            // a <= c < d <= e, so any <keep> with maxLen < minLen(reject) is
            // vacuously unable to shield it.
            return astMinMaxLen(kp.matchAst).max >= rLen.min;
          });
        }
      }
    } else {
      const stageKeepsByStage = new Map();
      const sharedKeepsByKey = new Map();
      for (const it of blkItems) {
        if (it.tag === 'keep' && it.matchAst) {
          const cur = (stageKeepsByStage.get(it.stage) || []).concat([it]);
          stageKeepsByStage.set(it.stage, cur);
        } else if (it.tag === 'replace') {
          const cur = stageKeepsByStage.get(it.stage) || [];
          const key = `${it.stage}:${cur.length}`;
          if (!sharedKeepsByKey.has(key)) sharedKeepsByKey.set(key, cur);
          it.keeps = sharedKeepsByKey.get(key);
        }
      }
      // Validate <keep> protectable code-point cap per block so toICU() and
      // toPynini() never fail past compile().
      let protUnion = [];
      let lastKeepRec = null;
      for (let i = 0; i < blkItems.length; i++) {
        const it = blkItems[i];
        if (it.tag !== 'keep' || !it.matchAst) continue;
        let rwMatchSet = [];
        for (let j = i + 1; j < blkItems.length; j++) {
          const rj = blkItems[j];
          if (rj.tag === 'replace' && rj.stage === it.stage && rj.matchAst) {
            rwMatchSet = setUnion(rwMatchSet, astChars(rj.matchAst));
          }
        }
        if (rwMatchSet.length === 0) continue;
        const hit = setIntersect(astChars(it.matchAst), rwMatchSet);
        if (hit.length > 0) {
          if (astFixedLength(it.matchAst) !== 1 && setSize(hit) > 256) {
            errors.push(elemErr(
                it._rec, 'match', 0,
                `<keep> match length is not fixed to 1, but overlaps ${
                    setSize(
                        hit)} replaceable code points (limit: 256 for multi-character sweep marking)`));
          }
          protUnion = setUnion(protUnion, hit);
          lastKeepRec = it._rec;
        }
      }
      if (setSize(protUnion) > 4096 && lastKeepRec) {
        errors.push(elemErr(
            lastKeepRec, 'match', 0,
            `<keep> match overlaps ${
                setSize(protUnion)} replaceable code points in <${
                KEY_TO_BLOCK
                    [bKey]}> (limit: 4096 for ICU/Pynini sentinel lowering)`));
      }
    }
  }

  // Deduplicate identical errors (in case single-file check + compile reported
  // the same location).
  const uniqueErrors = [];
  const seenErrKeys = new Set();
  for (const err of errors) {
    const key = `${err.origin || ''}:${err.line}:${err.col}:${err.message}`;
    if (!seenErrKeys.has(key)) {
      seenErrKeys.add(key);
      uniqueErrors.push(err);
    }
  }

  if (uniqueErrors.length > 0) {
    return {ok: false, ruleset: null, errors: uniqueErrors};
  }

  const originHint = (opts && opts.locale) || merged.id ||
      (parsedChain[parsedChain.length - 1].src &&
       parsedChain[parsedChain.length - 1].src.label) ||
      (parsedChain[0].src && parsedChain[0].src.label) || '';
  const includeDoNotEmit = Boolean(opts && opts.includeDoNotEmit);
  const doNotEmit = includeDoNotEmit ?
      buildDoNotEmitSpec({classes, script: activeScript}, originHint) :
      null;

  const ruleset = {
    id: merged.id || null,
    parent: merged.parent || null,
    chainKey: parsedChain.map(x => x && x.id).filter(Boolean).join('/') ||
        merged.id || null,
    unicodeVersion: merged.unicodeVersion || null,
    script: activeScript,
    doNotEmit,
    charAliases,
    classes,
    edgePatterns,
    defs,
    topoNames,
    names: merged.names,
    wf: compiledBlocks.wf,
    vn: compiledBlocks.vn,
    rn: compiledBlocks.rn,
    in: compiledBlocks.in,
    sk: compiledBlocks.sk,
    declaredBlocks: merged.declaredBlocks,
    src: merged.src || null,
    _wrapCache: {},
  };
  return {ok: true, ruleset, errors: []};
}

/**
 * Evaluates `<validation>` on `s` (normalizing `s` to NFC first, §5 / §6.3).
 * Reports all matching `<reject>`s, or the `<accept>` if no `<reject>` and no
 * `<accept>` matches.
 * @param {*} ruleset
 * @param {*} s
 * @param {*} opts
 * @return {*}
 */
function checkWellFormed(ruleset, s, opts) {
  const wantTrace = Boolean(opts && opts.trace);
  if (!profileApplies(ruleset, 'validation')) {
    return {
      applicable: false,
      valid: true,
      rejects: [],
      accepts: [],
      reasons: [],
      steps: wantTrace ? [] : undefined
    };
  }
  const rawStr = String(s);
  const steps = wantTrace ? [] : undefined;
  if (hasUnpairedSurrogate(rawStr)) {
    if (wantTrace) {
      steps.push({
        kind: 'reject',
        id: 'unpaired_surrogate',
        origin: null,
        matched: true,
      });
    }
    return {
      applicable: true,
      valid: false,
      rejects: [{id: 'unpaired_surrogate'}],
      accepts: [],
      reasons: ['unpaired_surrogate'],
      steps,
    };
  }
  const nfcStr = nfc(rawStr);
  const cps = toCps(nfcStr);
  const rejects = [];
  const acceptRules = [];
  if (wantTrace && nfcStr !== rawStr) {
    steps.push({kind: 'nfc', before: rawStr, after: nfcStr});
  }
  for (let i = 0; i < cps.length; i++) {
    if (setHas(NONCHARACTER_SET, cps[i])) {
      if (wantTrace) {
        steps.push({
          kind: 'reject',
          id: 'noncharacter',
          origin: null,
          matched: true,
        });
      }
      return {
        applicable: true,
        valid: false,
        rejects: [{id: 'noncharacter'}],
        accepts: [],
        reasons: ['noncharacter'],
        steps,
      };
    }
  }
  const n = cps.length;
  const usedWfKeeps = new Set();
  for (const item of ruleset.wf) {
    if (item.tag === 'reject' && item.shields) {
      for (const kp of item.shields) usedWfKeeps.add(kp);
    }
  }
  let curStage = -1;
  let maxKeepEndFrom = null;
  for (const item of ruleset.wf) {
    if (item.stage !== curStage) {
      curStage = item.stage;
      if (maxKeepEndFrom) maxKeepEndFrom.fill(-1);
    }
    if (item.tag === 'keep') {
      if (n > 0 && usedWfKeeps.has(item)) {
        if (!maxKeepEndFrom) maxKeepEndFrom = new Int32Array(n).fill(-1);
        const kStarts = minStartsPerEnd(item, cps);
        for (let e = 1; e <= n; e++) {
          const a = kStarts[e];
          if (a < e && e > maxKeepEndFrom[a]) maxKeepEndFrom[a] = e;
        }
        for (let c = 1; c < n; c++) {
          if (maxKeepEndFrom[c - 1] > maxKeepEndFrom[c]) {
            maxKeepEndFrom[c] = maxKeepEndFrom[c - 1];
          }
        }
      }
      continue;
    }
    if (item.tag === 'reject') {
      const hasCtxOrShield = Boolean(
          item.beforeNfa || item.afterRevNfa ||
          (item.shields && item.shields.length > 0));
      let matched = false;
      let unshieldedHit = false;
      if (!hasCtxOrShield) {
        matched = nfaSearch(item.matchNfa, cps);
        unshieldedHit = matched;
      } else if (n > 0) {
        const rStarts = minStartsPerEnd(item, cps);
        for (let d = 1; d <= n; d++) {
          const c = rStarts[d];
          if (c < d) {
            unshieldedHit = true;
            if (!item.shields || item.shields.length === 0 ||
                !maxKeepEndFrom || d > maxKeepEndFrom[c]) {
              matched = true;
              break;
            }
          }
        }
      }
      if (matched) {
        const rec = {
          id: item.id,
          ord: item.ord,
          line: item.line,
          match: item.raw.match,
          lookbehind: item.raw.lookbehind || null,
          lookahead: item.raw.lookahead || null,
        };
        if (item.origin) rec.origin = item.origin;
        rejects.push(rec);
      }
      if (wantTrace) {
        let shieldSpecs;
        if (!matched && unshieldedHit && item.shields && item.shields.length > 0) {
          shieldSpecs = [];
          const rStarts = minStartsPerEnd(item, cps);
          for (const kp of item.shields) {
            const kStarts = minStartsPerEnd(kp, cps);
            const singleMax = new Int32Array(n).fill(-1);
            for (let e = 1; e <= n; e++) {
              const a = kStarts[e];
              if (a < e && e > singleMax[a]) singleMax[a] = e;
            }
            for (let c = 1; c < n; c++) {
              if (singleMax[c - 1] > singleMax[c])
                singleMax[c] = singleMax[c - 1];
            }
            let coversAny = false;
            for (let d = 1; d <= n; d++) {
              const c = rStarts[d];
              if (c < d && d <= singleMax[c]) {
                coversAny = true;
                break;
              }
            }
            if (coversAny) {
              shieldSpecs.push({
                id: kp.id,
                origin: kp.origin || null,
                ord: kp.ord,
                line: kp.line,
                match: kp.raw.match,
              });
            }
          }
        }
        steps.push({
          kind: 'reject',
          id: item.id,
          origin: item.origin || null,
          ord: item.ord,
          line: item.line,
          match: item.raw.match,
          lookbehind: item.raw.lookbehind || null,
          lookahead: item.raw.lookahead || null,
          matched,
          shielded: !matched && unshieldedHit,
          shieldSpecs,
        });
      }
    } else if (item.tag === 'accept') {
      acceptRules.push(item);
    }
  }
  if (rejects.length > 0) {
    return {
      applicable: true,
      valid: false,
      rejects,
      accepts: [],
      reasons: rejects.map(r => r.id || `reject@L${r.line}`),
      steps,
    };
  }
  if (acceptRules.length === 0) {
    return {
      applicable: true,
      valid: true,
      rejects: [],
      accepts: [],
      reasons: [],
      steps,
    };
  }
  const failedAccepts = [];
  for (const acc of acceptRules) {
    const matched = nfaFullMatch(acc.matchNfa, cps);
    if (wantTrace) {
      steps.push({
        kind: 'accept',
        id: acc.id,
        origin: acc.origin || null,
        ord: acc.ord,
        line: acc.line,
        match: acc.raw.match,
        matched,
      });
    }
    if (!matched) {
      failedAccepts.push(acc);
    }
  }
  if (failedAccepts.length === 0) {
    return {
      applicable: true,
      valid: true,
      rejects: [],
      accepts: [],
      reasons: [],
      steps,
    };
  }
  return {
    applicable: true,
    valid: false,
    rejects: [],
    accepts: failedAccepts.map(a => {
      const rec = {
        id: a.id,
        ord: a.ord,
        line: a.line,
        match: a.raw.match,
      };
      if (a.origin) rec.origin = a.origin;
      return rec;
    }),
    reasons: failedAccepts.map(a => a.id || `accept@L${a.line}`),
    steps,
  };
}

/**
 * Returns and memoizes the character set referenced by `rule.matchAst`.
 * @param {*} rule
 * @return {*}
 */
function ruleMatchChars(rule) {
  if (rule._matchChars === undefined)
    rule._matchChars = astChars(rule.matchAst);
  return rule._matchChars;
}

/**
 * Returns whether any code point in `cps` belongs to interval set `set`.
 * @param {!Array<number>} cps
 * @param {!Array<!Array<number>>} set
 * @return {boolean}
 */
function cpsHitSet(cps, set) {
  for (let i = 0; i < cps.length; i++)
    if (setHas(set, cps[i])) return true;
  return false;
}

/**
 * Exact fast path for `applyRewritePass`: reuses `cps` and `prot` across
 * unchanged passes.
 * @param {*} rule
 * @param {*} text
 * @param {*} cps
 * @param {*} prot
 * @return {*}
 */
function applyRewritePassFast(rule, text, cps, prot) {
  const n = cps.length;
  const rightOk =
      rule.afterRevNfa ? computeRightOk(rule.afterRevNfa, cps) : null;
  const lNfa = rule.beforeNfa;
  const mNfa = rule.matchNfa;
  const rep = rule.toCps;
  let lActive = lNfa ? epsClosure(lNfa, [lNfa.start], true, false) : null;
  // Holds e * |NFA| + q when state q, reached after consuming cps[..e), cannot
  // lead to a hit (Reps 1998, "maximal munch in linear time").
  const dead = new Set();
  const out = [];
  const pushOut = cp => {
    out.push(cp);
    if (lNfa) lActive = stepNfa(lNfa, lActive, cp, false, false, lNfa.start);
  };
  let changed = false;
  let p = 0;
  while (p < n) {
    let hit = -1;
    if ((!prot || !prot[p]) &&
        (!lNfa || hasAcceptWithEnd(lNfa, lActive, false))) {
      let active = epsClosure(mNfa, [mNfa.start], p === 0, false);
      const trail = [];  // [e, states] visited since the last hit
      for (let e = p + 1; e <= n && active.length > 0; e++) {
        if (prot && prot[e - 1]) break;
        active = stepNfa(mNfa, active, cps[e - 1], false, e === n)
                     .filter(q => !dead.has(e * mNfa.n + q));
        if (!active.length) break;
        if ((!rightOk || rightOk[e]) && active.includes(mNfa.accept)) {
          hit = e;
          trail.length = 0;
        } else {
          trail.push(e, active);
        }
      }
      // Nothing reached after the last hit can lead to a hit: never rescan it.
      for (let t = 0; t < trail.length; t += 2) {
        for (const q of trail[t + 1]) dead.add(trail[t] * mNfa.n + q);
      }
    }
    if (hit < 0) {
      pushOut(cps[p]);
      p++;
    } else {
      for (let k = 0; k < rep.length; k++) pushOut(rep[k]);
      p = hit;
      changed = true;
    }
  }
  return changed ? fromCps(out) : text;
}

/**
 * Applies a single `<replace>` pass over `text`, honoring `<keep>` spans.
 * @param {*} keeps
 * @param {*} rule
 * @param {string} text
 * @return {string}
 */
function applyRewritePass(keeps, rule, text) {
  const cps = toCps(text);
  const prot = keeps.length > 0 ? keptPositions(keeps, cps) : null;
  return applyRewritePassFast(rule, text, cps, prot);
}

/**
 * Applies compiled Do-Not-Emit rewrite passes to `text` (always normalizing
 * back to Unicode NFC when any pass fires, §2.1 & §5).
 * @param {*} dneSpec
 * @param {string} text
 * @param {boolean=} wantTrace
 * @return {*}
 */
function applyDoNotEmitPasses(dneSpec, text, wantTrace) {
  let cur = text;
  const fired = [];
  const traceSteps = wantTrace ? [] : null;
  for (const pass of dneSpec.passes) {
    const beforePass = cur;
    const hitKinds = [];
    const hitSeqHexes = [];
    let nextCur = '';
    if (pass.isPrefixClosure) {
      let i = 0;
      while (i < cur.length) {
        let matched = null;
        for (let k = 0; k < pass.length; k++) {
          const cand = pass[k];
          if (nextCur.endsWith(cand.rhsStr) &&
              cur.startsWith(cand.suffixStr, i)) {
            matched = cand;
            break;
          }
        }
        if (matched) {
          if (!hitKinds.includes(matched.kind)) hitKinds.push(matched.kind);
          const seqHex = toCps(matched.lhsStr).map(hex4).join(' ');
          if (!hitSeqHexes.includes(seqHex)) hitSeqHexes.push(seqHex);
          i += matched.suffixStr.length;
        } else {
          const cp = cur.codePointAt(i);
          const step = cp > 0xFFFF ? 2 : 1;
          nextCur += cur.slice(i, i + step);
          i += step;
        }
      }
    } else {
      const out = [];
      let i = 0;
      while (i < cur.length) {
        let matched = null;
        for (let k = 0; k < pass.length; k++) {
          const cand = pass[k];
          if (cur.startsWith(cand.lhsStr, i)) {
            matched = cand;
            break;
          }
        }
        if (matched) {
          out.push(matched.rhsStr);
          if (!hitKinds.includes(matched.kind)) hitKinds.push(matched.kind);
          const seqHex = toCps(matched.lhsStr).map(hex4).join(' ');
          if (!hitSeqHexes.includes(seqHex)) hitSeqHexes.push(seqHex);
          i += matched.lhsStr.length;
        } else {
          const cp = cur.codePointAt(i);
          const step = cp > 0xFFFF ? 2 : 1;
          out.push(cur.slice(i, i + step));
          i += step;
        }
      }
      nextCur = out.join('');
    }
    if (hitKinds.length > 0 && nextCur !== beforePass) {
      cur = nextCur;
      const kindLabel = hitKinds.join(', ');
      fired.push({block: 'DoNotEmit.txt', id: kindLabel});
      if (traceSteps) {
        traceSteps.push({
          kind: 'donotemit',
          block: 'DoNotEmit.txt',
          ruleId: kindLabel,
          seqHex: hitSeqHexes[0] || '',
          seqHexes: hitSeqHexes,
          before: beforePass,
          after: cur,
        });
      }
    }
  }
  if (fired.length > 0) {
    const nfcAfter = nfc(cur);
    if (nfcAfter !== cur) {
      if (traceSteps) {
        traceSteps.push({
          kind: 'nfc',
          block: 'NFC',
          ruleId: null,
          before: cur,
          after: nfcAfter,
        });
      }
      cur = nfcAfter;
    }
  }
  return {output: cur, fired, traceSteps};
}

/**
 * Runs the `visual`, `reading`, `matching`, or `skeleton` normalization
 * pipeline (§5, §6.3), always normalizing to Unicode NFC upstream and after
 * every firing rewrite pass.
 * @param {*} ruleset
 * @param {*} s
 * @param {*} profile
 * @param {*} opts
 * @return {*}
 */
function normalize(ruleset, s, profile, opts) {
  const prof = canonicalProfile(profile || 'visual');
  const blks = PROFILE_BLOCKS[prof];
  if (!blks)
    throw new Error(
        `Unknown profile "${
            profile}" (expected visual, reading, matching, or skeleton)`);
  const str = String(s);
  const wantTrace = opts && opts.trace;
  const skipDne = Boolean(opts && opts.skipDoNotEmit);
  const isApplicable = rs => Boolean(
      rs &&
      (skipDne ?
           blks.some(b => rs[b].length > 0 || rs.declaredBlocks[b]) :
           profileApplies(rs, prof)));
  if (hasUnpairedSurrogate(str)) {
    return {
      applicable: isApplicable(ruleset),
      valid: false,
      error: 'unpaired_surrogate',
      output: str,
      fired: [],
      trace: wantTrace ? [] : undefined,
    };
  }
  if (!ruleset)
    return {
      applicable: false,
      output: nfc(str),
      fired: [],
      trace: wantTrace ? [] : undefined
    };

  const applicable = isApplicable(ruleset);
  let cur = nfc(str);
  if (!applicable)
    return {
      applicable: false,
      output: cur,
      fired: [],
      trace: wantTrace ? [] : undefined
    };

  const fired = [];
  const trace = wantTrace ? [] : undefined;
  if (wantTrace && cur !== str) {
    trace.push({
      kind: 'nfc',
      block: 'NFC',
      ruleId: null,
      before: str,
      after: cur,
    });
  }
  // DoNotEmit passes run upstream before <visual> and again after each
  // non-empty normalization block (§2.2, §5), so rules that delete an
  // intervening invisible character inside a DoNotEmit.txt sequence (e.g.
  // अ + ZWJ + ◌ॅ → अॅ → ॲ or अ + ZWJ + ◌ा → अा → आ) remain single-pass
  // idempotent across visual, reading, and matching.
  const hasDne = !skipDne &&
      Boolean(ruleset.doNotEmit && ruleset.doNotEmit.passes.length > 0);
  const runDoNotEmit = () => {
    if (!hasDne) return;
    const dneRes =
        applyDoNotEmitPasses(ruleset.doNotEmit, cur, Boolean(wantTrace));
    cur = dneRes.output;
    for (const f of dneRes.fired) fired.push(f);
    if (wantTrace && dneRes.traceSteps) {
      for (const st of dneRes.traceSteps) trace.push(st);
    }
  };
  runDoNotEmit();
  for (const bKey of blks) {
    const items = ruleset[bKey];
    if (!items.length) continue;
    const blockKeeps = items.filter(x => x.tag === 'keep');
    const rewrites = items.filter(x => x.tag === 'replace');
    let curCps = null;
    let curProt = null;
    let curProtKeeps = null;
    const collectActiveShields = (rule, rKeeps, beforeStr, actualAfterStr) => {
      const shieldSpecs = [];
      const seenShields = new Set();
      const pushShield = kp => {
        if (seenShields.has(kp)) return;
        seenShields.add(kp);
        shieldSpecs.push({
          id: kp.id,
          origin: kp.origin || null,
          ord: kp.ord,
          line: kp.line,
          match: kp.raw.match,
        });
      };
      for (const kp of rKeeps) {
        const withoutKp = rKeeps.filter(x => x !== kp);
        const alt = nfc(applyRewritePass(withoutKp, rule, beforeStr));
        if (alt !== actualAfterStr) {
          pushShield(kp);
        }
      }
      if (shieldSpecs.length === 0) {
        const bCps = toCps(beforeStr);
        const mChars = ruleMatchChars(rule);
        for (const kp of rKeeps) {
          const kpProt = keptPositions([kp], bCps);
          let hitsRuleChars = false;
          for (let pi = 0; pi < bCps.length; pi++) {
            if (kpProt[pi] && setHas(mChars, bCps[pi])) {
              hitsRuleChars = true;
              break;
            }
          }
          if (hitsRuleChars) {
            pushShield(kp);
          }
        }
      }
      return shieldSpecs;
    };
    for (const rule of rewrites) {
      const rKeeps = Array.isArray(rule.keeps) ? rule.keeps : blockKeeps;
      const before = cur;
      let next;
      let cannotMatch = false;
      if (curCps === null) curCps = toCps(cur);
      if (!cpsHitSet(curCps, ruleMatchChars(rule))) {
        next = cur;
        cannotMatch = true;
      } else {
        let protForRule = null;
        if (rKeeps.length > 0) {
          if (curProt === null || curProtKeeps !== rKeeps) {
            curProt = keptPositions(rKeeps, curCps);
            curProtKeeps = rKeeps;
          }
          protForRule = curProt;
        }
        next = applyRewritePassFast(rule, cur, curCps, protForRule);
        if (next !== cur) next = nfc(next);
      }
      if (next !== cur) {
        curCps = null;
        curProt = null;
        curProtKeeps = null;
        const fRec = {
          block: KEY_TO_BLOCK[bKey],
          id: rule.id,
          ord: rule.ord,
          line: rule.line,
          match: rule.raw.match,
          to: rule.raw.to !== undefined ? rule.raw.to : '',
        };
        if (rule.origin) fRec.origin = rule.origin;
        fired.push(fRec);
        if (wantTrace) {
          let shieldSpecs = [];
          if (rKeeps.length > 0) {
            const unshielded = nfc(applyRewritePass([], rule, before));
            if (unshielded !== next) {
              shieldSpecs = collectActiveShields(rule, rKeeps, before, next);
            }
          }
          trace.push({
            kind: 'replace',
            block: KEY_TO_BLOCK[bKey],
            ruleId: rule.id,
            ruleOrd: rule.ord,
            ruleLine: rule.line,
            matchExpr: rule.raw.match,
            toExpr: rule.raw.to !== undefined ? rule.raw.to : '',
            origin: rule.origin || null,
            before,
            after: next,
            shieldSpecs,
          });
        }
      } else if (wantTrace && rKeeps.length > 0 && !cannotMatch) {
        const unshielded = nfc(applyRewritePass([], rule, before));
        if (unshielded !== before) {
          const shieldSpecs =
              collectActiveShields(rule, rKeeps, before, before);
          trace.push({
            kind: 'shielded',
            block: KEY_TO_BLOCK[bKey],
            ruleId: rule.id,
            ruleOrd: rule.ord,
            ruleLine: rule.line,
            matchExpr: rule.raw.match,
            toExpr: rule.raw.to !== undefined ? rule.raw.to : '',
            origin: rule.origin || null,
            before,
            after: before,
            wouldBe: unshielded,
            shieldSpecs,
          });
        }
      }
      cur = next;
    }
    if (rewrites.length > 0) runDoNotEmit();
  }
  return {applicable: true, output: cur, fired, trace};
}

// ===========================================================================
// 9. Exact <keep> wrapping analysis + ICU & Pynini compilers (§6.9).

/**
 * Computes the canonical inheritance-chain key identifying a dataset uniquely
 * across multi-script siblings (e.g. `sd` under `parent="Deva"` -> `"Deva/sd"`
 * vs `sd` under `parent="Arab"` -> `"Arab/sd"`).
 * @param {*} entry
 * @param {?function(string, *): *=} lookupParent
 * @return {string}
 */
function inheritanceChainKey(entry, lookupParent) {
  const chain = [];
  const seen = new Set();
  let cur = entry;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const id = String((cur.orthId || cur.id || '')).trim();
    const par = String((cur.parent || '')).trim();
    if (id) chain.unshift(id);
    if (!par) break;
    const next =
        typeof lookupParent === 'function' ? lookupParent(par, cur) : null;
    if (!next) {
      chain.unshift(par);
      break;
    }
    cur = next;
  }
  return chain.join('/');
}

export {
  applyDoNotEmitPasses,
  buildDoNotEmitSpec,
  checkWellFormed,
  compile,
  inheritPair,
  inheritanceChainKey,
  lowerEdgeSymbolic,
  mergeNamesInPlace,
  normalize,
  parseOrthography,
};
