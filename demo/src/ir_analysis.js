/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * ir_analysis.js: Static IR analyses (<keep> protection, pass coalescing, ambiguity witness, ICU checks).
 */

import {
  astChars,
  astFirstChars,
  astFixedLength,
  astUsesBoundary,
  canMatchEmpty,
  fixedLiteralCps,
  strOverlapsNonEmpty,
  walkAst,
} from './ast.js';
import {
  ANY_SET,
  MAX_ICU_VARIANTS,
  PatternError,
  chr,
  fromCps,
  setDiff,
  setEq,
  setHas,
  setIntersect,
  setSize,
  setUnion,
} from './core.js';
import {
  buildNfa,
  computeLeftOk,
  computeRightOk,
  epsClosure,
  epsClosureFrom,
  hasAcceptWithEnd,
  nfaFullMatch,
  partitionRepresentativeCps,
  stepNfa,
} from './nfa.js';
import {getNfcCompTables, isTrueNonZeroCcc} from './unicode.js';

/**
 * Validates that a resolved AST in `<keep>` / `<replace>` lowers identically to
 * ICU Transliterator and Pynini (§6.9): rejects a quantified `<pattern>` whose
 * body is a choice of multi-character sequences (`link*` with
 * `<pattern id="link" match="VIRAMA consonant | matra matra"/>`), Cartesian
 * alternation/optional blowups, and possessive `*`/`+` quantifiers whose
 * characters overlap what immediately follows (`matra* matra`).
 * @param {*} ast
 * @param {*} where
 * @param {*} opts
 */
function checkIcuNormPattern(ast, where, opts) {
  let baseVars;
  try {
    baseVars = (opts && opts.variants) || expandAltsForIcu(ast);
    if (opts && opts.unrolled) {
      const follow = opts.follow || [];
      let totalUnrolled = 0;
      for (const mv of baseVars) {
        const sub = unrollOptionalsForIcu(mv, follow);
        totalUnrolled += sub.length;
        if (totalUnrolled > MAX_ICU_VARIANTS) {
          throw new Error(`expands to more than ${
              MAX_ICU_VARIANTS} optional/choice variants for ICU Transliterator`);
        }
      }
    }
  } catch (ex) {
    throw new PatternError(`${where}: ${ex.message}`, 0);
  }
  const role = /lookbehind$/.test(where) ?
      'lookbehind' :
      (/lookahead$/.test(where) ? 'lookahead' : 'match');
  const hazard =
      baseVars
          .map(
              v => icuGreedyHazard(
                  v, (opts && opts.follow) || [], role === 'lookbehind',
                  Boolean(opts && opts.unrolled)))
          .find(Boolean);
  if (hazard) {
    throw new PatternError(
        `${where}: greedy '${
            hazard}' quantifier overlaps what ICU Transliterator matches next`,
        0);
  }
}

/**
 * Returns the first characters ICU meets when it continues through
 * `items` (forward: first chars; backward: last chars for lookbehind=).
 * @param {!Array} items Flat sequence from expandAltsForIcu.
 * @param {boolean} backward True for lookbehind= (ICU matches right-to-left).
 * @return {!Array} Sorted set ranges.
 */
function icuEdgeChars(items, backward) {
  let out = [];
  for (const it of backward ? items.slice().reverse() : items) {
    out = setUnion(
        out,
        it.k === 'qItems' ? icuEdgeChars(it.items, backward) :
                            icuItemChars(it));
    if (!icuItemCanEmpty(it)) break;
  }
  return out;
}

/**
 * Returns the operator of the first greedy quantifier in `items` whose
 * character set overlaps what ICU must match next, or null if safe.
 * @param {!Array} items Flat sequence from expandAltsForIcu.
 * @param {!Array} follow First chars after the whole variant.
 * @param {boolean} backward True for lookbehind= (ICU matches right-to-left).
 * @param {boolean} unrolled True when `?` has been unrolled (rewrite match).
 * @return {?string} The problematic operator, or null.
 */
function icuGreedyHazard(items, follow, backward, unrolled) {
  const seq = backward ? items.slice().reverse() : items;
  for (let i = 0; i < seq.length; i++) {
    const it = seq[i];
    if (it.k !== 'qItems') continue;
    let rest = [], j = i + 1;
    for (; j < seq.length; j++) {
      rest = setUnion(
          rest,
          seq[j].k === 'qItems' ? icuEdgeChars(seq[j].items, backward) :
                                  icuItemChars(seq[j]));
      if (!icuItemCanEmpty(seq[j])) break;
    }
    if (j >= seq.length) rest = setUnion(rest, follow);
    const loop = it.op === '?' ? [] : icuEdgeChars(it.items, backward);
    const inner =
        icuGreedyHazard(it.items, setUnion(rest, loop), backward, false);
    if (inner) return inner;
    if (it.op === '?' && unrolled) continue;
    if (setIntersect(icuItemChars(it), rest).length) return it.op;
  }
  return null;
}

/**
 * Checks §6.2 / §6.9 unambiguous match end on a `<replace>` rule (both
 * replacing and deletion): returns a `{shortMatch, longMatch}` witness if
 * `matchAst` can end at both `u` and `u·v` (`|v| >= 1`) from the same start
 * offset with both `v·w` and `w` satisfying `afterAst` (unless `isDeletion` is
 * true and the residual `v` is itself deletable in the post-deletion context),
 * or `null` when unambiguous.
 * @param {*} matchAst
 * @param {*} matchNfa
 * @param {*} afterAst
 * @param {*=} beforeAst
 * @param {boolean=} isDeletion
 * @return {*}
 */
function findAmbiguousReplaceWitness(
    matchAst, matchNfa, afterAst, beforeAst, isDeletion) {
  if (astFixedLength(matchAst) !== null) return null;
  const rNfa = afterAst ?
      buildNfa(
          {
            k: 'cat',
            items: [
              afterAst,
              {k: 'q', op: '*', inner: {k: 'set', set: ANY_SET, name: 'ANY'}}
            ]
          },
          false) :
      null;
  const alpha = partitionRepresentativeCps([matchNfa, rNfa]);
  const rAcceptsEmptyAtEnd = !rNfa ||
      hasAcceptWithEnd(rNfa, epsClosure(rNfa, [rNfa.start], false, true), true);
  const rAcceptsSuffix = sufCps => {
    if (!rNfa) return true;
    let act = epsClosure(rNfa, [rNfa.start], false, sufCps.length === 0);
    for (let i = 0; i < sufCps.length && act.length > 0; i++) {
      act = stepNfa(rNfa, act, sufCps[i], false, i + 1 === sufCps.length);
    }
    return act.length > 0 && hasAcceptWithEnd(rNfa, act, true);
  };
  const canDeleteResidual = (vCps, wCps) => {
    const L = vCps.length;
    if (L === 0) return true;
    const dp = new Uint8Array(L + 1);
    dp[0] = 1;
    for (let s = 0; s < L; s++) {
      if (!dp[s]) continue;
      let mAct = epsClosure(matchNfa, [matchNfa.start], false, false);
      for (let e = s + 1; e <= L && mAct.length > 0; e++) {
        const isFinal = (e === L && wCps.length === 0);
        mAct = stepNfa(matchNfa, mAct, vCps[e - 1], false, isFinal);
        if (!mAct.length) break;
        const mOk = isFinal ? hasAcceptWithEnd(matchNfa, mAct, true) :
                              mAct.includes(matchNfa.accept);
        if (mOk && !dp[e] && rAcceptsSuffix(vCps.slice(e).concat(wCps))) {
          dp[e] = 1;
        }
      }
    }
    return dp[L] === 1;
  };

  // Residual tracker for deletions. When only the short match `u` is deleted,
  // the residual `v` stays behind; the ambiguity is harmless only if `v` can
  // then be deleted as well, i.e. `v` splits into further matches whose
  // lookaheads hold. Instead of capping `|v|` (residuals longer than 4 scalars
  // used to go unchecked), the search carries this as a finite state next to
  // `v`: the subset of `matchNfa` states reachable inside `M+` and, with a
  // lookahead, the lookaheads that are still pending from earlier split points
  // (as sets of states of the determinized lookahead).
  // Example: `KA KHA GA GHA NGA CA CHA | KA` leaves `खगघङचछ` behind, which no
  // further match can delete, so `कखगघङचछ` is reported as a witness; `ZWJ+`
  // leaves `ZWJ…ZWJ`, which the next matches delete, so it is not.
  const sortedStates = states => states.slice().sort((a, b) => a - b);
  const mStartMid = isDeletion ?
      sortedStates(epsClosure(matchNfa, [matchNfa.start], false, false)) :
      null;
  // Union of two NFA state sets as a sorted array (a canonical search key).
  const unionSorted = (a, b) => sortedStates(Array.from(new Set(a.concat(b))));
  let rDet = null;
  if (isDeletion && rNfa) {
    const rInit = epsClosure(rNfa, [rNfa.start], false, false);
    const idByKey = new Map();
    const states = [];
    let capped = false;
    const intern = rawStates => {
      if (!rawStates.length) return -1;
      const arr = sortedStates(rawStates);
      const k = arr.join(',');
      let id = idByKey.get(k);
      if (id === undefined) {
        if (states.length >= 64) {
          capped = true;
          return -1;
        }
        id = states.length;
        idByKey.set(k, id);
        states.push({
          nfa: arr,
          next: new Int32Array(alpha.length).fill(-1),
          endAcc: hasAcceptWithEnd(rNfa, arr, true),
        });
      }
      return id;
    };
    const startId = intern(rInit);
    for (let qi = 0; qi < states.length && !capped; qi++) {
      for (let ai = 0; ai < alpha.length && !capped; ai++) {
        const nxt = stepNfa(rNfa, states[qi].nfa, alpha[ai], false, false);
        states[qi].next[ai] = intern(nxt);
      }
    }
    if (!capped && startId >= 0) {
      const alwaysAcc = states.map(st => st.endAcc);
      let changed = true;
      while (changed) {
        changed = false;
        for (let qi = 0; qi < states.length; qi++) {
          if (!alwaysAcc[qi]) continue;
          for (let ai = 0; ai < alpha.length; ai++) {
            const nx = states[qi].next[ai];
            if (nx < 0 || !alwaysAcc[nx]) {
              alwaysAcc[qi] = false;
              changed = true;
              break;
            }
          }
        }
      }
      rDet = {
        start: startId,
        startBit: alwaysAcc[startId] ? 0n : (1n << BigInt(startId)),
        states,
        alwaysAcc,
      };
    }
  }
  const antichainPush = (arr, ob) => {
    for (let i = 0; i < arr.length; i++) {
      if ((arr[i] & ob) === arr[i]) return;
    }
    for (let i = arr.length - 1; i >= 0; i--) {
      if ((ob & arr[i]) === ob) arr.splice(i, 1);
    }
    arr.push(ob);
  };
  const stepObMask = (ob, ai) => {
    let rem = ob;
    let out = 0n;
    let q = 0;
    while (rem !== 0n) {
      if ((rem & 1n) !== 0n) {
        const nq = rDet.states[q].next[ai];
        if (nq < 0) return null;
        if (!rDet.alwaysAcc[nq]) out |= (1n << BigInt(nq));
      }
      rem >>= 1n;
      q++;
    }
    return out;
  };
  const obMaskAcceptsAtEnd = ob => {
    let rem = ob;
    let q = 0;
    while (rem !== 0n) {
      if ((rem & 1n) !== 0n && !rDet.states[q].endAcc) return false;
      rem >>= 1n;
      q++;
    }
    return true;
  };
  const delInitState = () => {
    if (!isDeletion) return null;
    if (!rNfa) return mStartMid;
    if (!rDet) return null;
    const mp = new Map();
    for (const m of mStartMid) mp.set(m, [0n]);
    return mp;
  };
  const stepDelV = (delSt, ai, cp) => {
    if (!isDeletion) return {endOk: false, next: null, phase3: null};
    if (!rNfa) {
      if (!delSt || !delSt.length) {
        return {endOk: false, next: [], phase3: null};
      }
      const nd = stepNfa(matchNfa, delSt, cp, false, false);
      const endOk = nd.length > 0 && hasAcceptWithEnd(matchNfa, nd, true);
      // A completed match may be followed by the start of the next one.
      const next =
          unionSorted(nd, nd.includes(matchNfa.accept) ? mStartMid : []);
      return {endOk, next, phase3: null};
    }
    if (!rDet) return {endOk: false, next: null, phase3: null};
    const nextMap = new Map();
    const phase3Obs = [];
    let endOk = false;
    const addTo = (m, ob) => {
      let arr = nextMap.get(m);
      if (!arr) {
        arr = [];
        nextMap.set(m, arr);
      }
      antichainPush(arr, ob);
    };
    for (const [m, obs] of delSt.entries()) {
      const mNexts = stepNfa(matchNfa, [m], cp, false, false);
      if (!mNexts.length) continue;
      for (const ob of obs) {
        const newOb = stepObMask(ob, ai);
        if (newOb === null) continue;
        for (const mn of mNexts) {
          addTo(mn, newOb);
          if (!endOk && hasAcceptWithEnd(matchNfa, [mn], true) &&
              obMaskAcceptsAtEnd(newOb)) {
            endOk = true;
          }
          if (mn === matchNfa.accept) {
            antichainPush(phase3Obs, newOb);
            const restartOb = newOb | rDet.startBit;
            for (const m0 of mStartMid) addTo(m0, restartOb);
          }
        }
      }
    }
    return {endOk, next: nextMap, phase3: phase3Obs};
  };
  const stepDelW = (obs, ai) => {
    if (!isDeletion || !rDet) return {endOk: false, next: null};
    const nextObs = [];
    let endOk = false;
    for (const ob of obs) {
      const newOb = stepObMask(ob, ai);
      if (newOb === null) continue;
      antichainPush(nextObs, newOb);
      if (!endOk && obMaskAcceptsAtEnd(newOb)) endOk = true;
    }
    return {endOk, next: nextObs};
  };
  const keyDelState = (phase, delSt, vCps) => {
    if (!isDeletion || phase === 0) return '';
    if (!rNfa) return delSt ? delSt.join(',') : '';
    if (!rDet) return vCps ? vCps.join(',') : '';
    if (phase === 3) {
      return delSt.map(o => o.toString(36)).sort().join('.');
    }
    return Array.from(delSt.keys())
        .sort((a, b) => a - b)
        .map(m => `${m}:${delSt.get(m).map(o => o.toString(36)).sort().join('.')}`)
        .join(';');
  };
  // A deletion's witness stands only if the residual cannot be deleted too.
  // The tracker answers first; the concrete residual is then confirmed by
  // `canDeleteResidual`, which is also the only check when the lookahead is
  // too large to determinize (`rDet === null`).
  const trackerIsExact = !rNfa || rDet !== null;
  const residualStays = (trackerSaysDeletable, vCps, wCps) => !isDeletion ||
      (!(trackerIsExact && trackerSaysDeletable) &&
       !canDeleteResidual(vCps, wCps));

  const seen = new Set();
  const queue = [];
  const push = (phase, mAct, r1Act, r2Act, delSt, uCps, vCps, wCps) => {
    if (isDeletion && rNfa && !rDet && vCps && vCps.length > 16) return;
    const delKey = keyDelState(phase, delSt, vCps);
    const key = `${phase}|${mAct ? mAct.join(',') : ''}|${
        r1Act ? r1Act.join(',') : ''}|${r2Act ? r2Act.join(',') : ''}|${
        delKey}`;
    if (seen.has(key)) return;
    seen.add(key);
    queue.push({phase, mAct, r1Act, r2Act, delSt, uCps, vCps, wCps: wCps || []});
  };
  const startFlags =
      (!beforeAst || canMatchEmpty(beforeAst)) ? [true, false] : [false];
  for (const atStart of startFlags) {
    const initM = epsClosure(matchNfa, [matchNfa.start], atStart, false);
    if (initM.length) push(0, initM, null, null, null, [], [], []);
  }
  let head = 0;
  while (head < queue.length && seen.size < 20000) {
    const cur = queue[head++];
    for (let ai = 0; ai < alpha.length; ai++) {
      const cp = alpha[ai];
      if (cur.phase === 0) {
        const nm = stepNfa(matchNfa, cur.mAct, cp, false, false);
        if (!nm.length) continue;
        const nextU = cur.uCps.concat([cp]);
        push(0, nm, null, null, null, nextU, [], []);
        if (nm.includes(matchNfa.accept)) {
          const r1Init =
              rNfa ? epsClosure(rNfa, [rNfa.start], false, false) : null;
          push(1, nm, r1Init, null, delInitState(), nextU, [], []);
        }
      } else if (cur.phase === 1 || cur.phase === 2) {
        const nm = stepNfa(matchNfa, cur.mAct, cp, false, false);
        if (!nm.length) continue;
        const nr1 = rNfa ? stepNfa(rNfa, cur.r1Act, cp, false, false) : null;
        if (rNfa && !nr1.length) continue;
        const nextV = cur.vCps.concat([cp]);
        const dRes = stepDelV(cur.delSt, ai, cp);
        if (hasAcceptWithEnd(matchNfa, nm, true) && rAcceptsEmptyAtEnd &&
            (!rNfa || hasAcceptWithEnd(rNfa, nr1, true)) &&
            residualStays(dRes.endOk, nextV, [])) {
          return {
            shortMatch: fromCps(cur.uCps),
            longMatch: fromCps(cur.uCps.concat(nextV))
          };
        }
        push(2, nm, nr1, null, dRes.next, cur.uCps, nextV, []);
        if (rNfa && nm.includes(matchNfa.accept)) {
          const r2Init = epsClosure(rNfa, [rNfa.start], false, false);
          push(3, null, nr1, r2Init, dRes.phase3, cur.uCps, nextV, []);
        }
      } else {
        const nr1 = stepNfa(rNfa, cur.r1Act, cp, false, false);
        const nr2 = stepNfa(rNfa, cur.r2Act, cp, false, false);
        if (!nr1.length || !nr2.length) continue;
        const nextW = cur.wCps.concat([cp]);
        const dw = stepDelW(cur.delSt, ai);
        if (hasAcceptWithEnd(rNfa, nr1, true) &&
            hasAcceptWithEnd(rNfa, nr2, true) &&
            residualStays(dw.endOk, cur.vCps, nextW)) {
          return {
            shortMatch: fromCps(cur.uCps),
            longMatch: fromCps(cur.uCps.concat(cur.vCps))
          };
        }
        push(3, null, nr1, nr2, dw.next, cur.uCps, cur.vCps, nextW);
      }
    }
  }
  return null;
}

/**
 * Computes a per-position mask marking scalars protected by any `<keep>` rule
 * across code points `cps`.
 * @param {!Array<*>} keeps
 * @param {!Array<number>} cps
 * @return {!Uint8Array}
 */
function keptPositions(keeps, cps) {
  const n = cps.length;
  const prot = new Uint8Array(n);
  for (const kp of keeps) {
    const leftOk = kp.beforeNfa ? computeLeftOk(kp.beforeNfa, cps) : null;
    const rightOk = kp.afterRevNfa ? computeRightOk(kp.afterRevNfa, cps) : null;
    const mNfa = kp.matchNfa;
    // One left-to-right pass serves every start offset: each live state keeps
    // the leftmost start that reaches it, so a match ending at e protects
    // [from[accept], e). O(|NFA| * n) instead of one scan per start.
    const from = new Int32Array(mNfa.n);
    const delta =
        new Int32Array(n + 1);  // +1 where a kept span starts, -1 where it ends
    let active = [];
    for (let e = 0; e <= n; e++) {
      const threads = [];
      for (let k = 0; k < active.length; k++) {
        const m = mNfa.states[active[k]].match;
        if (m && setHas(m.set, cps[e - 1]))
          threads.push([m.to, from[active[k]]]);
      }
      threads.sort((a, b) => a[1] - b[1]);
      if (e < n && (!leftOk || leftOk[e])) threads.push([mNfa.start, e]);
      active = epsClosureFrom(
          mNfa, threads.map(t => t[0]), threads.map(t => t[1]), e === 0,
          e === n, from);
      if ((!rightOk || rightOk[e]) && active.includes(mNfa.accept) &&
          from[mNfa.accept] < e) {
        delta[from[mNfa.accept]]++;
        delta[e]--;
      }
    }
    for (let q = 0, depth = 0; q < n; q++) {
      depth += delta[q];
      if (depth > 0) prot[q] = 1;
    }
  }
  return prot;
}

/**
 * Returns the intersection of characters matched by `<keep>` rules and
 * `<replace>` rules in block `bKey`.
 * @param {*} ruleset
 * @param {string} bKey
 * @return {!Array<!Array<number>>}
 */
function blockProtectableSet(ruleset, bKey) {
  const items = ruleset[bKey];
  const allKeeps = items.filter(x => x.tag === 'keep');
  let out = [];
  for (const item of items) {
    if (item.tag !== 'replace' || !item.matchAst) continue;
    const rKeeps = Array.isArray(item.keeps) ? item.keeps : allKeeps;
    if (!rKeeps.length) continue;
    const rwChars = astChars(item.matchAst);
    for (const kp of rKeeps) {
      if (kp.matchAst) {
        out = setUnion(out, setIntersect(astChars(kp.matchAst), rwChars));
      }
    }
  }
  return out;
}

/**
 * Returns one representative scalar code point per character equivalence class
 * referenced in block `bKey`.
 * @param {*} ruleset
 * @param {string} bKey
 * @return {!Array<number>}
 */
function blockPartitionReps(ruleset, bKey) {
  const sets = [];
  for (const item of ruleset[bKey]) {
    for (const ast of [item.beforeAst, item.matchAst, item.afterAst]) {
      if (ast) {
        walkAst(ast, n => {
          if (n.k === 'lit')
            sets.push([[n.cp, n.cp]]);
          else if (n.k === 'set')
            sets.push(n.set);
        });
      }
    }
    if (item.toCps) {
      for (const cp of item.toCps) sets.push([[cp, cp]]);
    }
  }
  let parts = [ANY_SET];
  for (const s of sets) {
    const nxt = [];
    for (const p of parts) {
      const a = setIntersect(p, s);
      const b = setDiff(p, s);
      if (a.length) nxt.push(a);
      if (b.length) nxt.push(b);
    }
    parts = nxt;
  }
  return parts.map(p => p[0][0]).sort((a, b) => a - b);
}

/**
 * Finite-automaton intersection check (§6.9): computes both `wrappedMap`
 * (mapping each `<replace>` rule in `bKey` to whether it can modify a character
 * position matched by a `<keep>` in the same block) and `activeKeeps` (the set
 * of `<keep>` rules in `bKey` that contextually overlap at least one
 * `<replace>` rule).
 * @param {*} ruleset
 * @param {*} bKey
 * @return {{wrappedMap: !Map<*, boolean>, activeKeeps: !Set<*>}}
 */
function computeBlockOverlap(ruleset, bKey) {
  if (ruleset._wrapCache[bKey]) return ruleset._wrapCache[bKey];
  const wrappedMap = new Map();
  const activeKeeps = new Set();
  const items = ruleset[bKey];
  const keeps = items.filter(x => x.tag === 'keep');
  const rewrites = items.filter(x => x.tag === 'replace');
  if (!keeps.length || !rewrites.length) {
    for (const r of rewrites) wrappedMap.set(r, false);
    const emptyRes = {wrappedMap, activeKeeps};
    ruleset._wrapCache[bKey] = emptyRes;
    return emptyRes;
  }

  const protSet = blockProtectableSet(ruleset, bKey);
  const reps = blockPartitionReps(ruleset, bKey);
  const SYM_BOS = -1;
  const SYM_EOS = -2;
  const SYM_FOCUS = -3;
  const ALL_TOK = [SYM_BOS, SYM_EOS].concat(reps);

  // Discrete symbol NFA: state = {eps: number[], arcs: Array<[sym, to]>}
  class SymNfa {
    constructor() {
      this.st = [];
    }
    add() {
      const id = this.st.length;
      this.st.push({eps: [], arcs: []});
      return id;
    }
    arc(u, sym, v) {
      this.st[u].arcs.push([sym, v]);
    }
    eps(u, v) {
      this.st[u].eps.push(v);
    }

    fromAst(node) {
      switch (node.k) {
        case 'lit': {
          const s = this.add(), e = this.add();
          if (reps.includes(node.cp)) this.arc(s, node.cp, e);
          return [s, e];
        }
        case 'set': {
          const s = this.add(), e = this.add();
          for (const c of reps)
            if (setHas(node.set, c)) this.arc(s, c, e);
          return [s, e];
        }
        case 'START': {
          const s = this.add(), e = this.add();
          this.arc(s, SYM_BOS, e);
          return [s, e];
        }
        case 'END': {
          const s = this.add(), e = this.add();
          this.arc(s, SYM_EOS, e);
          return [s, e];
        }
        case 'cat': {
          const [s0, e0] = this.fromAst(node.items[0]);
          let prev = e0;
          for (let i = 1; i < node.items.length; i++) {
            const [si, ei] = this.fromAst(node.items[i]);
            this.eps(prev, si);
            prev = ei;
          }
          return [s0, prev];
        }
        case 'alt': {
          const s = this.add(), e = this.add();
          for (const p of node.parts) {
            const [ps, pe] = this.fromAst(p);
            this.eps(s, ps);
            this.eps(pe, e);
          }
          return [s, e];
        }
        case 'q': {
          const s = this.add(), e = this.add();
          const [is, ie] = this.fromAst(node.inner);
          this.eps(s, is);
          this.eps(ie, e);
          if (node.op === '?' || node.op === '*') this.eps(s, e);
          if (node.op === '*' || node.op === '+') this.eps(ie, is);
          return [s, e];
        }
        default:
          throw new Error(node.k);
      }
    }

    anyTokStar() {
      const s = this.add();
      for (const sym of ALL_TOK) this.arc(s, sym, s);
      return [s, s];
    }

    markedMatch(matchAst, candSet) {
      // Builds NFA accepting strings of `matchAst` with SYM_FOCUS inserted
      // right before one char in `candSet`.
      const sub = new SymNfa();
      const [ms, me] = sub.fromAst(matchAst);
      const n = sub.st.length;
      // Copy 0 (before focus) and Copy 1 (after focus) into `this`:
      const base0 = this.st.length;
      for (let i = 0; i < n; i++) this.add();
      const base1 = this.st.length;
      for (let i = 0; i < n; i++) this.add();
      for (let i = 0; i < n; i++) {
        for (const v of sub.st[i].eps) {
          this.eps(base0 + i, base0 + v);
          this.eps(base1 + i, base1 + v);
        }
        for (const [sym, v] of sub.st[i].arcs) {
          this.arc(base0 + i, sym, base0 + v);
          this.arc(base1 + i, sym, base1 + v);
          if (sym >= 0 && setHas(candSet, sym)) {
            const mid = this.add();
            this.arc(base0 + i, SYM_FOCUS, mid);
            this.arc(mid, sym, base1 + v);
          }
        }
      }
      return [base0 + ms, base1 + me];
    }

    closureOf(seeds) {
      const seen = new Set(seeds);
      const stack = seeds.slice();
      while (stack.length) {
        const u = stack.pop();
        for (const v of this.st[u].eps) {
          if (!seen.has(v)) {
            seen.add(v);
            stack.push(v);
          }
        }
      }
      return Array.from(seen);
    }

    reachableAfterSeq(fromState, seq) {
      let cur = this.closureOf([fromState]);
      for (const sym of seq) {
        const next = [];
        for (const u of cur) {
          for (const [a, v] of this.st[u].arcs)
            if (a === sym) next.push(v);
        }
        cur = this.closureOf(next);
        if (!cur.length) break;
      }
      return cur;
    }
  }

  function buildMarkedLang(item, candSet, allowRuleRewrites) {
    const nfa = new SymNfa();
    let lStart, lEnd;
    if (!item.beforeAst) {
      [lStart, lEnd] = nfa.anyTokStar();
    } else {
      const [as, ae] = nfa.anyTokStar();
      const [bs, be] = nfa.fromAst(item.beforeAst);
      nfa.eps(ae, bs);
      lStart = as;
      lEnd = be;
      if (allowRuleRewrites) {
        // Input projection of `(BOS | sig | cross(M, toCps))* @ lTarget`:
        // for every state pair (q, q') connected in lTarget by reading
        // `item.toCps`, splice a copy of `matchAst` from q to q'.
        const origCount = nfa.st.length;
        const pairs = [];
        for (let q = 0; q < origCount; q++) {
          const targets = nfa.reachableAfterSeq(q, item.toCps);
          for (const qp of targets) pairs.push([q, qp]);
        }
        for (const [q, qp] of pairs) {
          const [ms, me] = nfa.fromAst(item.matchAst);
          nfa.eps(q, ms);
          nfa.eps(me, qp);
        }
      }
    }
    const [mStart, mEnd] = nfa.markedMatch(item.matchAst, candSet);
    nfa.eps(lEnd, mStart);

    let rEnd;
    if (!item.afterAst) {
      const [rs, re] = nfa.anyTokStar();
      nfa.eps(mEnd, rs);
      rEnd = re;
    } else {
      const [rs, re] = nfa.fromAst(item.afterAst);
      const [as, ae] = nfa.anyTokStar();
      nfa.eps(mEnd, rs);
      nfa.eps(re, as);
      rEnd = ae;
    }
    nfa.start = lStart;
    nfa.accept = rEnd;
    return nfa;
  }

  // Frame enforces `BOS + reps* + FOCUS + reps* + EOS`: phase 0 -> 1 (on BOS)
  // -> 2 (on FOCUS) -> 3 (on EOS).
  function intersectsInFrame(a, b) {
    const a0 = a.closureOf([a.start]);
    const b0 = b.closureOf([b.start]);
    const seen = new Set();
    const queue = [];
    const push = (ua, ub, phase) => {
      const key = ((ua * b.st.length + ub) * 4) + phase;
      if (!seen.has(key)) {
        seen.add(key);
        queue.push([ua, ub, phase]);
      }
    };
    for (const ua of a0)
      for (const ub of b0) push(ua, ub, 0);

    let head = 0;
    while (head < queue.length) {
      const [ua, ub, phase] = queue[head++];
      if (phase === 3 && ua === a.accept && ub === b.accept) return true;
      for (const [sa, va] of a.st[ua].arcs) {
        let nextPhase = -1;
        if (phase === 0 && sa === SYM_BOS)
          nextPhase = 1;
        else if (phase === 1 && sa >= 0)
          nextPhase = 1;
        else if (phase === 1 && sa === SYM_FOCUS)
          nextPhase = 2;
        else if (phase === 2 && sa >= 0)
          nextPhase = 2;
        else if (phase === 2 && sa === SYM_EOS)
          nextPhase = 3;
        if (nextPhase < 0) continue;
        for (const [sb, vb] of b.st[ub].arcs) {
          if (sa !== sb) continue;
          const ca = a.closureOf([va]);
          const cb = b.closureOf([vb]);
          for (const xa of ca)
            for (const xb of cb) push(xa, xb, nextPhase);
        }
      }
    }
    return false;
  }

  const keepInfos = keeps.map(kp => ({
                                kp,
                                chars: astChars(kp.matchAst),
                                nfa: buildMarkedLang(kp, protSet, false),
                              }));

  for (const rule of rewrites) {
    const rKeeps = Array.isArray(rule.keeps) ? rule.keeps : keeps;
    const cand = setIntersect(astChars(rule.matchAst), protSet);
    if (!cand.length || !rKeeps.length) {
      wrappedMap.set(rule, false);
      continue;
    }
    const rNfa = buildMarkedLang(rule, cand, true);
    let hit = false;
    for (const ki of keepInfos) {
      if (!rKeeps.includes(ki.kp)) continue;
      if (hit && activeKeeps.has(ki.kp)) continue;
      if (!setIntersect(ki.chars, cand).length) continue;
      if (intersectsInFrame(rNfa, ki.nfa)) {
        hit = true;
        activeKeeps.add(ki.kp);
      }
    }
    wrappedMap.set(rule, hit);
  }
  const res = {wrappedMap, activeKeeps};
  ruleset._wrapCache[bKey] = res;
  return res;
}

/**
 * Returns the memoized map of `<replace>` rules requiring sentinel wrapping
 * due to overlapping `<keep>` rules in block `bKey`.
 * @param {*} ruleset
 * @param {string} bKey
 * @return {!Map<*, boolean>}
 */
function computeBlockWrappedMap(ruleset, bKey) {
  return computeBlockOverlap(ruleset, bKey).wrappedMap;
}

/**
 * Merges single-character literal or set branches in `branches` into a single
 * combined set branch.
 * @param {!Array<!Array<*>>} branches
 * @return {!Array<!Array<*>>}
 */
function mergeSingleCharIcuBranches(branches) {
  if (branches.length < 2) return branches;
  const charBranches = [];
  for (const br of branches) {
    if (br.length === 1 && (br[0].k === 'lit' || br[0].k === 'set'))
      charBranches.push(br[0]);
  }
  if (charBranches.length < 2) return branches;

  let mergedSet = [];
  const unionNames = [];
  let allNamed = true;
  for (const it of charBranches) {
    if (it.k === 'lit') {
      mergedSet = setUnion(mergedSet, [[it.cp, it.cp]]);
      allNamed = false;
    } else {
      mergedSet = setUnion(mergedSet, it.set);
      if (it.name && !unionNames.includes(it.name))
        unionNames.push(it.name);
      else if (!it.name)
        allNamed = false;
    }
  }
  const mergedItem = {
    k: 'set',
    set: mergedSet,
    unionNames: allNamed ? unionNames : null
  };
  const out = [];
  let emitted = false;
  for (const br of branches) {
    if (br.length === 1 && (br[0].k === 'lit' || br[0].k === 'set')) {
      if (!emitted) {
        out.push([mergedItem]);
        emitted = true;
      }
    } else {
      out.push(br);
    }
  }
  return out;
}

/**
 * Expands alternation nodes in a pattern AST into flat ICU item sequences.
 * @param {*} node
 * @return {!Array<!Array<*>>}
 */
function expandAltsForIcu(node) {
  switch (node.k) {
    case 'lit':
    case 'set':
    case 'START':
    case 'END':
      return [[node]];
    case 'cat': {
      let acc = [[]];
      for (const item of node.items) {
        const sub = expandAltsForIcu(item);
        if (acc.length * sub.length > MAX_ICU_VARIANTS) {
          throw new Error(`expands to more than ${
              MAX_ICU_VARIANTS} alternation variants for ICU Transliterator`);
        }
        const next = [];
        for (const prefix of acc) {
          for (const choice of sub) next.push(prefix.concat(choice));
        }
        acc = next;
      }
      return acc;
    }
    case 'alt': {
      const raw = [];
      for (const p of node.parts) {
        const sub = expandAltsForIcu(p);
        for (let k = 0; k < sub.length; k++) {
          if (raw.length >= MAX_ICU_VARIANTS) {
            throw new Error(`expands to more than ${
                MAX_ICU_VARIANTS} alternation variants for ICU Transliterator`);
          }
          raw.push(sub[k]);
        }
      }
      return mergeSingleCharIcuBranches(raw);
    }
    case 'q': {
      const inner = expandAltsForIcu(node.inner);
      if (inner.length === 1)
        return [[{k: 'qItems', items: inner[0], op: node.op}]];
      if (inner.every(
              v => v.length === 1 && (v[0].k === 'lit' || v[0].k === 'set'))) {
        return [[{
          k: 'qItems',
          items: mergeSingleCharIcuBranches(inner)[0],
          op: node.op
        }]];
      }
      if (node.op === '?') {
        if (inner.length + 1 > MAX_ICU_VARIANTS) {
          throw new Error(`expands to more than ${
              MAX_ICU_VARIANTS} alternation variants for ICU Transliterator`);
        }
        return inner.concat([[]]);
      }
      throw new Error(`Quantified alternation under '${
          node.op}' cannot be finitely expanded for ICU Transliterator`);
    }
    default:
      throw new Error(node.k);
  }
}

/**
 * Collects the character interval set covered by ICU pattern item `it`.
 * @param {*} it
 * @return {!Array<!Array<number>>}
 */
function icuItemChars(it) {
  if (it.k === 'lit') return [[it.cp, it.cp]];
  if (it.k === 'set') return it.set;
  if (it.k === 'qItems')
    return it.items.reduce((acc, sub) => setUnion(acc, icuItemChars(sub)), []);
  return [];
}

/**
 * Returns whether ICU pattern item `it` can match the empty sequence.
 * @param {*} it
 * @return {boolean}
 */
function icuItemCanEmpty(it) {
  return it.k === 'START' || it.k === 'END' ||
      (it.k === 'qItems' && (it.op === '?' || it.op === '*'));
}

/**
 * Computes the set of scalars that can start ICU item sequence `items`,
 * spilling into `afterFirstSet` when all items can match empty.
 * @param {!Array<*>} items
 * @param {!Array<!Array<number>>=} afterFirstSet
 * @return {!Array<!Array<number>>}
 */
function icuSeqFirstChars(items, afterFirstSet) {
  let out = [];
  for (const it of items) {
    out = setUnion(out, icuItemChars(it));
    if (!icuItemCanEmpty(it)) return out;
  }
  return setUnion(out, afterFirstSet || []);
}

/**
 * Returns `[minLen, maxLen]` code point count bounds matched by `items`.
 * @param {!Array<*>} items
 * @return {!Array<number>}
 */
function icuVariantLenBounds(items) {
  let minL = 0;
  let maxL = 0;
  for (const it of items) {
    if (it.k === 'START' || it.k === 'END') continue;
    if (it.k === 'lit' || it.k === 'set') {
      minL += 1;
      maxL += 1;
    } else if (it.k === 'qItems') {
      const [subMin, subMax] = icuVariantLenBounds(it.items);
      if (it.op === '?') {
        maxL += subMax;
      } else if (it.op === '*') {
        maxL = Infinity;
      } else {
        minL += subMin;
        maxL = Infinity;
      }
    }
  }
  return [minL, maxL];
}

/**
 * Unrolls and sorts ICU match/lookbehind pattern variants longest-first.
 * @param {!Array<!Array<*>>} variants
 * @param {boolean=} isLookbehind
 * @return {!Array<!Array<*>>}
 */
function orderAndUnrollIcuMatchVars(variants, isLookbehind) {
  if (variants.length <= 1) return variants;
  let maxBounded = 0;
  for (const mv of variants) {
    const [, hi] = icuVariantLenBounds(mv);
    if (Number.isFinite(hi) && hi > maxBounded) maxBounded = hi;
  }
  let pool = variants.slice();
  if (maxBounded > 0) {
    let changed = true;
    while (changed && pool.length < MAX_ICU_VARIANTS) {
      changed = false;
      const next = [];
      for (const mv of pool) {
        const [lo, hi] = icuVariantLenBounds(mv);
        if (!Number.isFinite(hi) && lo <= maxBounded &&
            next.length + 2 <= MAX_ICU_VARIANTS) {
          const qIdx = mv.findIndex(
              x => x.k === 'qItems' && (x.op === '+' || x.op === '*'));
          if (qIdx >= 0) {
            const qIt = mv[qIdx];
            const pre = mv.slice(0, qIdx);
            const post = mv.slice(qIdx + 1);
            if (qIt.op === '*') {
              next.push(pre.concat(post));
              // In lookbehind (ante-context), ICU scans right-to-left with
              // greedy, no-backtracking quantifiers: `X X*` fails because `X*`
              // eats all X's, leaving nothing for the mandatory `X`. Unroll as
              // `X* X` instead so the fixed `X` is consumed first (rightmost).
              if (isLookbehind) {
                next.push(pre.concat([qIt], qIt.items, post));
              } else {
                next.push(pre.concat(qIt.items, [qIt], post));
              }
            } else {
              if (isLookbehind) {
                next.push(pre.concat(qIt.items, post));
                next.push(pre.concat([qIt], qIt.items, post));
              } else {
                next.push(pre.concat(qIt.items, post));
                next.push(pre.concat(qIt.items, [qIt], post));
              }
            }
            changed = true;
            continue;
          }
        }
        next.push(mv);
      }
      pool = next;
    }
  }
  return pool.map((mv, idx) => ({mv, idx, bounds: icuVariantLenBounds(mv)}))
      .sort((a, b) => {
        const [aLo, aHi] = a.bounds;
        const [bLo, bHi] = b.bounds;
        if (aHi !== bHi) {
          if (!Number.isFinite(aHi)) return -1;
          if (!Number.isFinite(bHi)) return 1;
          return bHi - aHi;
        }
        return (bLo - aLo) || (b.mv.length - a.mv.length) || (a.idx - b.idx);
      })
      .map(x => x.mv)
      .filter((mv => {
        const seen = new Set();
        return item => {
          const k = JSON.stringify(item);
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        };
      })());
}

/**
 * Selectively unrolls `?` items whose characters overlap following items so
 * non-backtracking ICU quantifiers remain exact.
 * @param {!Array<*>} items
 * @param {!Array<!Array<number>>=} afterFirstSet
 * @return {!Array<!Array<*>>}
 */
function unrollOptionalsForIcu(items, afterFirstSet) {
  let variants = [[]];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.k === 'qItems' && it.op === '?') {
      const optChars = icuItemChars(it);
      const nextFirst = icuSeqFirstChars(items.slice(i + 1), afterFirstSet);
      // Keep `( ... )?` inline when its characters are disjoint from everything
      // that can immediately follow it (so ICU's non-backtracking greedy `?`
      // quantifier is 100% exact without unrolling).
      if (setIntersect(optChars, nextFirst).length === 0) {
        variants = variants.map(v => v.concat([it]));
      } else {
        if (variants.length * 2 > MAX_ICU_VARIANTS) {
          throw new Error(`expands to more than ${
              MAX_ICU_VARIANTS} optional variants for ICU Transliterator`);
        }
        const withIt = variants.map(v => v.concat(it.items));
        variants = withIt.concat(variants);
      }
    } else {
      variants = variants.map(v => v.concat([it]));
    }
  }
  return orderAndUnrollIcuMatchVars(variants);
}

/**
 * Shared sound pass/stage coalescing & NFC-preservation analyzer (§6.9) for
 * `toICU` (`mode="icu"`) and `toPynini` (`mode="pynini"`). Eliminates redundant
 * intermediate NFC passes, shares `protect ... restore` across consecutive
 * `<keep>`-wrapped run deletions, coalesces non-interfering rules, and packs
 * commuting passes into their earliest sound slot (avoiding staircase blowups).
 * @param {*} rewrites
 * @param {*} wrappedMap
 * @param {*} mode
 * @param {*=} activeKeepsList
 * @return {*}
 */
function analyzeRewritePasses(
    rewrites, wrappedMap, mode, activeKeepsList) {
  const canMatchPos = n => !(n.k === 'START' || n.k === 'END');
  const lastChars = n => {
    if (!n) return [];
    if (n.k === 'lit') return [[n.cp, n.cp]];
    if (n.k === 'set') return n.set;
    if (n.k === 'START' || n.k === 'END') return [];
    if (n.k === 'q') return lastChars(n.inner);
    if (n.k === 'alt')
      return n.parts.reduce((acc, p) => setUnion(acc, lastChars(p)), []);
    if (n.k === 'cat') {
      let out = [];
      for (let i = n.items.length - 1; i >= 0; i--) {
        out = setUnion(out, lastChars(n.items[i]));
        if (!canMatchEmpty(n.items[i])) break;
      }
      return out;
    }
    return [];
  };
  const nonInitChars = n => {
    if (n.k === 'lit' || n.k === 'set' || n.k === 'START' || n.k === 'END')
      return [];
    if (n.k === 'alt')
      return n.parts.reduce((acc, p) => setUnion(acc, nonInitChars(p)), []);
    if (n.k === 'q')
      return (n.op === '*' || n.op === '+') ? astChars(n.inner) :
                                              nonInitChars(n.inner);
    if (n.k === 'cat') {
      let out = [];
      let seenPos = false;
      for (const it of n.items) {
        out = setUnion(out, seenPos ? astChars(it) : nonInitChars(it));
        if (canMatchPos(it)) seenPos = true;
      }
      return out;
    }
    return [];
  };
  const canMatchEmptyWithoutEnd = n => {
    if (!n || n.k === 'lit' || n.k === 'set' || n.k === 'ref' || n.k === 'END')
      return false;
    if (n.k === 'START') return true;
    if (n.k === 'q')
      return (n.op === '?' || n.op === '*') ? true :
                                              canMatchEmptyWithoutEnd(n.inner);
    if (n.k === 'alt') return n.parts.some(canMatchEmptyWithoutEnd);
    if (n.k === 'cat') return n.items.every(canMatchEmptyWithoutEnd);
    return true;
  };
  const {
    starters: compStarters,
    seconds: compSeconds,
    startersBySecond,
  } = getNfcCompTables();
  const isHangulScalar = cp =>
      (cp >= 0x1100 && cp <= 0x11FF) || (cp >= 0xAC00 && cp <= 0xD7A3);
  const secondsByStarter = new Map();
  for (const [sec, stSet] of startersBySecond.entries()) {
    for (const st of stSet) {
      let arr = secondsByStarter.get(st);
      if (!arr) {
        arr = [];
        secondsByStarter.set(st, arr);
      }
      arr.push(sec);
    }
  }
  const sameNonZeroCcc = (a, b) => {
    const ca = chr(a);
    const cb = chr(b);
    return (ca + cb).normalize('NFD') === ca + cb &&
        (cb + ca).normalize('NFD') === cb + ca;
  };
  // True iff `chr(cp)` is NFC-normalized and can NEVER compose leftward or
  // canonically reorder across any preceding NFC string (includes CCC=0 marks
  // like ं U+0902 and precomposed starters ऩ, ऱ, ऴ, ऑ, ओ, औ).
  const cannotComposeWithPrev = cp => {
    const s = chr(cp);
    if (s.normalize('NFC') !== s || isTrueNonZeroCcc(cp)) return false;
    return !compSeconds.has(cp);
  };
  // True iff `chr(cp)` neither composes leftward nor composes rightward as the
  // 1st character of any NFC pair.
  const isNfcInertCp = cp => cannotComposeWithPrev(cp) && !compStarters.has(cp);
  // Context variants on already-NFC input: non-NFC singletons (e.g. क़-य़
  // U+0958..U+095F inside `consonant`) cannot occur in NFC input, so they are
  // vacuously safe in `lookbehind` / `lookahead` contexts.
  const cannotComposeWithPrevOnNfc = cp => {
    const s = chr(cp);
    if (s.normalize('NFC') !== s) return true;
    return !isTrueNonZeroCcc(cp) && !compSeconds.has(cp);
  };
  const isNfcInertOnNfc = cp => {
    const s = chr(cp);
    if (s.normalize('NFC') !== s) return true;
    return !isTrueNonZeroCcc(cp) && !compSeconds.has(cp) &&
        !compStarters.has(cp);
  };
  // True iff `cp` is unreachable on NFC input OR is a bare non-decomposing
  // CCC=0 starter that cannot compose leftward/rightward (nor via Hangul Jamo).
  // Deleting ANY substring immediately after such a starter preserves NFC.
  const isNfcBareStarterOnNfc = cp => {
    const s = chr(cp);
    if (s.normalize('NFC') !== s) return true;
    if (s.normalize('NFD') !== s || isHangulScalar(cp)) return false;
    return !isTrueNonZeroCcc(cp) && !compStarters.has(cp) &&
        !compSeconds.has(cp);
  };
  // Collects the interval set of CCC=0 starters that can immediately precede
  // the end of `node` (skipping backward across trailing non-zero-CCC marks).
  // `canBeAllMarks` is true iff `node` can match a string with no CCC=0 starter.
  const trailingStarters = node => {
    if (!node || node.k === 'START' || node.k === 'END') {
      return {starters: [], canBeAllMarks: true};
    }
    if (node.k === 'lit') {
      return isTrueNonZeroCcc(node.cp) ?
          {starters: [], canBeAllMarks: true} :
          {starters: [[node.cp, node.cp]], canBeAllMarks: false};
    }
    if (node.k === 'set') {
      const starters = [];
      let canBeAllMarks = false;
      for (const [lo, hi] of node.set) {
        if (hi - lo > 512) return {starters: [], canBeAllMarks: true};
        for (let cp = lo; cp <= hi; cp++) {
          if (isTrueNonZeroCcc(cp)) {
            canBeAllMarks = true;
          } else {
            starters.push([cp, cp]);
          }
        }
      }
      return {
        starters: starters.reduce((acc, r) => setUnion(acc, [r]), []),
        canBeAllMarks,
      };
    }
    if (node.k === 'q') {
      const sub = trailingStarters(node.inner);
      return {
        starters: sub.starters,
        canBeAllMarks:
            (node.op === '?' || node.op === '*') ? true : sub.canBeAllMarks,
      };
    }
    if (node.k === 'alt') {
      let starters = [];
      let canBeAllMarks = false;
      for (const p of node.parts) {
        const sub = trailingStarters(p);
        starters = setUnion(starters, sub.starters);
        if (sub.canBeAllMarks) canBeAllMarks = true;
      }
      return {starters, canBeAllMarks};
    }
    if (node.k === 'cat') {
      let starters = [];
      let allMarks = true;
      for (let i = node.items.length - 1; i >= 0 && allMarks; i--) {
        const sub = trailingStarters(node.items[i]);
        starters = setUnion(starters, sub.starters);
        allMarks = sub.canBeAllMarks;
      }
      return {starters, canBeAllMarks: allMarks};
    }
    return {starters: [], canBeAllMarks: true};
  };
  const setEveryCp = (ranges, maxSpan, pred) => {
    for (const [lo, hi] of ranges) {
      if (hi - lo > maxSpan) return false;
      for (let cp = lo; cp <= hi; cp++) {
        if (!pred(cp)) return false;
      }
    }
    return true;
  };
  const setAllSafeRight = ranges =>
      setEveryCp(ranges, 512, cannotComposeWithPrevOnNfc);
  const afterGuaranteesSafeRight = afterAst =>
      (Boolean(afterAst) && !canMatchEmptyWithoutEnd(afterAst) &&
       setAllSafeRight(astFirstChars(afterAst)));
  const singleCpOfAst = n => !n ?
      null :
      (n.k === 'lit' ?
           n.cp :
           (n.k === 'set' && setSize(n.set) === 1 ? n.set[0][0] : null));
  const isSingleDedupRule = r => {
    const bCp = singleCpOfAst(r.beforeAst);
    return !r.afterAst && r.toCps.length === 0 && bCp !== null &&
        r.matchAst.k === 'q' && r.matchAst.op === '+' &&
        singleCpOfAst(r.matchAst.inner) === bCp;
  };
  const isRuleNfcPreserving = r => {
    if (r.toCps.length === 0) {
      if (isSingleDedupRule(r)) {
        const s = chr(singleCpOfAst(r.beforeAst));
        return s.normalize('NFD') === s;
      }
      if (afterGuaranteesSafeRight(r.afterAst)) return true;
      if (r.beforeAst && !canMatchEmptyWithoutEnd(r.beforeAst)) {
        // Case A: Deleting any substring immediately after a bare non-decomposing
        // NFC-inert starter (e.g. `[GGA JJA BBA] { (VIRAMA SIGN_AA)+ } > ;`)
        // cannot trigger leftward composition or cross-starter reordering.
        const bLast = lastChars(r.beforeAst);
        if (bLast.length > 0 && setEveryCp(bLast, 512, isNfcBareStarterOnNfc)) {
          return true;
        }
        // Case B: Deleting non-zero-CCC combining marks preserves ascending CCC
        // order and cannot unblock any starter+second NFC composition when no
        // reachable preceding starter in `beforeAst` composes with a CCC=0
        // second or with a mark sharing any deleted mark's CCC (e.g. `sd_Deva`
        // deleting `ANUDATTA+` [CCC=220] after `RA` [composes only with NUKTA
        // CCC=7] or `VIRAMA` [CCC=9]).
        const mSet = astChars(r.matchAst);
        if (mSet.length > 0 && setEveryCp(mSet, 256, isTrueNonZeroCcc)) {
          const mCps = [];
          for (const [lo, hi] of mSet) {
            for (let cp = lo; cp <= hi; cp++) mCps.push(cp);
          }
          const ts = trailingStarters(r.beforeAst);
          if (!ts.canBeAllMarks && ts.starters.length > 0) {
            const safeStarter = cp => {
              const s = chr(cp);
              if (s.normalize('NFC') !== s) return true;
              if (s.normalize('NFD') !== s || isHangulScalar(cp)) return false;
              const secs = secondsByStarter.get(cp);
              if (!secs) return true;
              return secs.every(
                  sec => isTrueNonZeroCcc(sec) &&
                      mCps.every(m => !sameNonZeroCcc(m, sec)));
            };
            if (setEveryCp(ts.starters, 512, safeStarter)) return true;
          }
        }
      }
      return false;
    }
    const outStr = fromCps(r.toCps);
    if (outStr.normalize('NFC') !== outStr ||
        !r.toCps.every(c => chr(c).normalize('NFC') === chr(c)))
      return false;
    if (!cannotComposeWithPrev(r.toCps[0])) return false;
    return isNfcInertCp(r.toCps[r.toCps.length - 1]) ||
        afterGuaranteesSafeRight(r.afterAst);
  };

  const ruleMeta = r => {
    const bndB = astUsesBoundary(r.beforeAst);
    const bndM = astUsesBoundary(r.matchAst);
    const bndA = astUsesBoundary(r.afterAst);
    let outSet = [];
    for (const c of r.toCps) outSet = setUnion(outSet, [[c, c]]);
    const bAll = r.beforeAst ? astChars(r.beforeAst) : [];
    const mAll = astChars(r.matchAst);
    const aAll = r.afterAst ? astChars(r.afterAst) : [];
    const fixedCps = fixedLiteralCps(r.matchAst);
    const runStrip = r.toCps.length === 0 && r.matchAst.k === 'q' &&
        r.matchAst.op === '+' &&
        (r.matchAst.inner.k === 'set' || r.matchAst.inner.k === 'lit') &&
        !setIntersect(bAll, mAll).length && !setIntersect(aAll, mAll).length;
    return {
      rule: r,
      wrapped: Boolean(wrappedMap.get(r)),
      hasBound: bndB.start || bndB.end || bndM.start || bndM.end ||
          bndA.start || bndA.end,
      dedup: isSingleDedupRule(r),
      runStrip,
      isDel: r.toCps.length === 0,
      nfcPreserving: isRuleNfcPreserving(r),
      fixedLhs: fixedCps ? fromCps(fixedCps) : null,
      fixedRhs: r.toCps.length > 0 ? fromCps(r.toCps) : '',
      outSet,
      bAll,
      mAll,
      aAll,
      allRead: setUnion(setUnion(bAll, mAll), aAll),
      firstM: astFirstChars(r.matchAst),
      nonInitM: nonInitChars(r.matchAst),
      firstA: astFirstChars(r.afterAst),
      nonEmptyA: Boolean(r.afterAst) && !canMatchEmptyWithoutEnd(r.afterAst),
    };
  };

  // True when `cand`'s mandatory right context separates `cand`'s match from
  // any future `prev` match and independently satisfies `prev`'s left context
  // (e.g., homorganic nasal rules before stop classes).
  const rightContextShieldsLeft = (cand, prev) => {
    if (!cand.nonEmptyA || !prev.rule.beforeNfa ||
        astFixedLength(prev.rule.beforeAst) !== 1) {
      return false;
    }
    if (setIntersect(cand.firstA, prev.firstM).length > 0) return false;
    if (setIntersect(cand.outSet, prev.bAll).length > 0) return false;
    return cand.firstA.length > 0 &&
        setEveryCp(
               cand.firstA, 256, cp => nfaFullMatch(prev.rule.beforeNfa, [cp]));
  };

  const nonDelNoInterference = (prev, cand, strictUnion) => {
    const pureFixed = !prev.bAll.length && !prev.aAll.length &&
        !cand.bAll.length && !cand.aAll.length && prev.fixedLhs !== null &&
        cand.fixedLhs !== null && prev.fixedRhs.length > 0;
    if (pureFixed) {
      if (strOverlapsNonEmpty(prev.fixedRhs, cand.fixedLhs)) return false;
      return !strOverlapsNonEmpty(prev.fixedLhs, cand.fixedLhs);
    }
    if (setIntersect(prev.outSet, cand.allRead).length > 0) return false;
    if (prev.bAll.length > 0 &&
        setIntersect(setUnion(cand.mAll, cand.outSet), prev.bAll).length > 0) {
      if (!rightContextShieldsLeft(cand, prev)) return false;
    }
    if (cand.aAll.length > 0 &&
        setIntersect(setUnion(prev.mAll, prev.outSet), cand.aAll).length > 0)
      return false;
    if (cand.bAll.length > 0 && setIntersect(prev.mAll, cand.bAll).length > 0) {
      if (!rightContextShieldsLeft(prev, cand)) return false;
    }
    if (prev.fixedLhs !== null && cand.fixedLhs !== null) {
      return !strOverlapsNonEmpty(prev.fixedLhs, cand.fixedLhs);
    }
    if (strictUnion) {
      return setIntersect(prev.mAll, cand.mAll).length === 0;
    }
    return setIntersect(prev.firstM, cand.firstM).length === 0 &&
        setIntersect(cand.nonInitM, prev.firstM).length === 0 &&
        setIntersect(prev.nonInitM, cand.firstM).length === 0;
  };

  const canJoinOrdered = (prev, cand) => {
    if (prev.hasBound || cand.hasBound) return false;
    if (prev.wrapped || cand.wrapped) {
      if (!(prev.wrapped && cand.wrapped &&
            prev.rule.keeps === cand.rule.keeps && prev.runStrip &&
            cand.runStrip && prev.nfcPreserving && cand.nfcPreserving &&
            setEq(prev.mAll, cand.mAll))) {
        return false;
      }
      const kList = Array.isArray(prev.rule.keeps) ?
          prev.rule.keeps :
          (activeKeepsList || []);
      return kList.every(kp => {
        const kb = kp.beforeAst ? astChars(kp.beforeAst) : [];
        const ka = kp.afterAst ? astChars(kp.afterAst) : [];
        if (setIntersect(prev.mAll, setUnion(kb, ka)).length > 0) return false;
        if (astFixedLength(kp.matchAst) !== 1) return false;
        if (kp.afterAst && astFixedLength(kp.afterAst) !== 1) return false;
        if (kp.beforeAst && astFixedLength(kp.beforeAst) !== 1) {
          // Multi-character <keep> lookbehind is invariant across `prev` only
          // when `prev` already deletes every unprotected `M+` after the final
          // character of `kp.beforeAst` (e.g. `consonant VIRAMA` vs
          // `deva_char`).
          if (kp.afterAst || prev.aAll.length > 0 || !prev.rule.beforeNfa ||
              canMatchEmptyWithoutEnd(kp.beforeAst)) {
            return false;
          }
          const bLast = lastChars(kp.beforeAst);
          if (!bLast.length ||
              !setEveryCp(
                  bLast, 512, cp => nfaFullMatch(prev.rule.beforeNfa, [cp]))) {
            return false;
          }
        }
        return true;
      });
    }
    if (mode === 'pynini') {
      const sameCtx = (prev.rule.raw.lookbehind || '') ===
              (cand.rule.raw.lookbehind || '') &&
          (prev.rule.raw.lookahead || '') === (cand.rule.raw.lookahead || '');
      if (!sameCtx) return false;
      if (prev.isDel || cand.isDel) {
        return prev.isDel && cand.isDel && prev.nfcPreserving &&
            cand.nfcPreserving && !setIntersect(prev.mAll, cand.mAll).length;
      }
      if (!prev.nfcPreserving || !cand.nfcPreserving) return false;
      return nonDelNoInterference(prev, cand, true);
    }
    if (prev.isDel || cand.isDel) {
      if (!prev.isDel || !cand.isDel) return false;
      if (prev.dedup && cand.dedup) {
        return prev.nfcPreserving && cand.nfcPreserving &&
            !setIntersect(prev.mAll, cand.mAll).length;
      }
      if (prev.runStrip && cand.runStrip) {
        return prev.nfcPreserving && cand.nfcPreserving &&
            setEq(prev.mAll, cand.mAll);
      }
      // Only strip-then-dedup (not dedup-then-strip) may share a single ICU
      // pass, and the dedup character must be fully NFC-inert (neither a
      // composition second nor a starter that could compose with a preceding
      // mark exposed by the strip).
      if (prev.runStrip && cand.dedup) {
        const sRule = prev;
        const dRule = cand;
        return dRule.nfcPreserving &&
            !setIntersect(sRule.mAll, dRule.mAll).length &&
            !setIntersect(setUnion(sRule.bAll, sRule.aAll), dRule.mAll)
                 .length &&
            setEveryCp(dRule.mAll, 512, isNfcInertOnNfc);
      }
      return false;
    }
    if (!prev.nfcPreserving || !cand.nfcPreserving) return false;
    return nonDelNoInterference(prev, cand, false);
  };

  const canCommute = (a, b) =>
      (!a.wrapped && !b.wrapped && !a.hasBound && !b.hasBound && !a.isDel &&
       !b.isDel && a.nfcPreserving && b.nfcPreserving &&
       nonDelNoInterference(a, b, true) && nonDelNoInterference(b, a, true));

  // Place each rule into the EARLIEST compatible pass reachable across trailing
  // commuting passes so interleaved independent pairs (e.g., C+्+ा and C+्+ZWJ+ा)
  // pack into 2 flat passes instead of N stairs.
  const metas = rewrites.map(ruleMeta);
  const passes = [];
  for (const m of metas) {
    let bestIdx = -1;
    for (let pIdx = passes.length - 1; pIdx >= 0; pIdx--) {
      if (passes[pIdx].every(prev => canJoinOrdered(prev, m))) {
        bestIdx = pIdx;
      }
      if (!passes[pIdx].every(prev => canCommute(prev, m))) {
        break;
      }
    }
    if (bestIdx >= 0)
      passes[bestIdx].push(m);
    else
      passes.push([m]);
  }
  return passes;
}

/**
 * Returns whether re-running UCD `DoNotEmit.txt` after a normalization block
 * is provably a no-op, so that `toICU` and `toPynini` may leave the post-block
 * pass (§5) out.
 *
 * The block's input has already been through `DoNotEmit.txt`, so it holds none
 * of its sequences. A rule that replaces its match with a non-empty output made
 * only of characters that occur in no `DoNotEmit.txt` sequence cannot complete
 * one: the output stays between its two neighbours and is part of none. That
 * needs every rule to write something (a deletion would join its neighbours)
 * and every pass to preserve NFC (a recomposition could produce or move a
 * `DoNotEmit.txt` character).
 *
 * Example:
 * - `hi_Deva` `<reading>` only writes ANUSVARA [U+0902], which no Devanagari
 *   `DoNotEmit.txt` sequence contains -> `true`.
 * @param {*} doNotEmit Compiled `ruleset.doNotEmit`, or null.
 * @param {!Array<*>} rewrites The block's `<replace>` rules.
 * @param {!Array<!Array<*>>} passes Result of `analyzeRewritePasses`.
 * @return {boolean}
 */
function canElidePostBlockDoNotEmit(doNotEmit, rewrites, passes) {
  if (!doNotEmit || doNotEmit.passes.length === 0) return true;
  if (!rewrites.every(r => r.toCps.length > 0)) return false;
  if (!passes.every(pass => pass.every(pm => pm.nfcPreserving))) {
    return false;
  }
  let dneChars = [];
  for (const pass of doNotEmit.passes) {
    for (const entry of pass) {
      for (const cp of entry.from) dneChars = setUnion(dneChars, [[cp, cp]]);
    }
  }
  return rewrites.every(r => r.toCps.every(cp => !setHas(dneChars, cp)));
}

/**
 * Decomposes an ICU item sequence into `{ante, focus, post}` triples for each
 * position matched by a `<keep>` pattern.
 * @param {!Array<*>} items
 * @return {!Array<{ante: !Array<*>, focus: !Array<!Array<number>>, post: !Array<*>}>}
 */
function markedIcuKeepPositions(items) {
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const pre = items.slice(0, i);
    const suf = items.slice(i + 1);
    if (it.k === 'lit') {
      out.push({ante: pre, focus: [[it.cp, it.cp]], post: suf});
    } else if (it.k === 'set') {
      out.push({ante: pre, focus: it.set, post: suf});
    } else if (it.k === 'qItems') {
      const innerMarks = markedIcuKeepPositions(it.items);
      if (it.op === '?') {
        for (const m of innerMarks) {
          out.push({
            ante: pre.concat(m.ante),
            focus: m.focus,
            post: m.post.concat(suf),
          });
        }
      } else {
        const star = [{k: 'qItems', items: it.items, op: '*'}];
        for (const m of innerMarks) {
          out.push({
            ante: pre.concat(star, m.ante),
            focus: m.focus,
            post: m.post.concat(star, suf),
          });
        }
      }
    }
  }
  return out;
}

/**
 * Generates equivalent reorderings of adjacent disjoint `*` / `?` items in a
 * lookbehind suffix for deterministic ICU matching.
 * @param {!Array<*>} seq
 * @return {!Array<!Array<*>>}
 */
function commuteIcuBackwardStarVariants(seq) {
  const itemAsSet = it => {
    if (it.k === 'lit') return [[it.cp, it.cp]];
    if (it.k === 'set') return it.set;
    return null;
  };
  const stepOnce = arr => {
    for (let i = 0; i + 1 < arr.length; i++) {
      const a = arr[i];
      const b = arr[i + 1];
      const aStar = a.k === 'qItems' && a.op === '*' && a.items.length === 1 ?
          a.items[0] :
          null;
      const bStar = b.k === 'qItems' && b.op === '*' && b.items.length === 1 ?
          b.items[0] :
          null;
      const aOpt = a.k === 'qItems' && a.op === '?' && a.items.length === 1 ?
          a.items[0] :
          null;
      const bOpt = b.k === 'qItems' && b.op === '?' && b.items.length === 1 ?
          b.items[0] :
          null;
      if (bStar) {
        const bKey = JSON.stringify(bStar);
        if (JSON.stringify(a) === bKey) {
          const next = arr.slice();
          next[i] = b;
          next[i + 1] = a;
          return [next];
        }
        if ((aOpt && JSON.stringify(aOpt) === bKey) ||
            (aStar && JSON.stringify(aStar) === bKey)) {
          const next = arr.slice(0, i).concat([b], arr.slice(i + 2));
          return [next];
        }
        const aSet = itemAsSet(a);
        const bSet = itemAsSet(bStar);
        if (aSet && bSet && setDiff(bSet, aSet).length === 0 &&
            setDiff(aSet, bSet).length > 0) {
          // `[S] B*` with `B ⊂ S` equals `[S - B] B* | B* B`.
          const remSet = setDiff(aSet, bSet);
          const v1 = arr.slice(0, i).concat(
              [{k: 'set', set: remSet, name: null}, b], arr.slice(i + 2));
          const v2 = arr.slice(0, i).concat([b, bStar], arr.slice(i + 2));
          return [v1, v2];
        }
      }
      if (aStar && bOpt && JSON.stringify(aStar) === JSON.stringify(bOpt)) {
        const next = arr.slice(0, i).concat([a], arr.slice(i + 2));
        return [next];
      }
    }
    return null;
  };
  let pool = [seq.slice()];
  let guard = 0;
  while (guard++ < 32) {
    let anyChanged = false;
    const nextPool = [];
    for (const cur of pool) {
      const stepped = stepOnce(cur);
      if (stepped && nextPool.length + stepped.length <= 16) {
        nextPool.push(...stepped);
        anyChanged = true;
      } else {
        nextPool.push(cur);
      }
    }
    pool = nextPool;
    if (!anyChanged) break;
  }
  const seen = new Set();
  return pool.filter(v => {
    const k = JSON.stringify(v);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export {
  analyzeRewritePasses,
  blockProtectableSet,
  canElidePostBlockDoNotEmit,
  checkIcuNormPattern,
  commuteIcuBackwardStarVariants,
  computeBlockOverlap,
  computeBlockWrappedMap,
  expandAltsForIcu,
  findAmbiguousReplaceWitness,
  icuGreedyHazard,
  icuSeqFirstChars,
  keptPositions,
  markedIcuKeepPositions,
  mergeSingleCharIcuBranches,
  orderAndUnrollIcuMatchVars,
  unrollOptionalsForIcu,
};
