/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * provers.js: Partition alphabet, DFA subset and visual-stability provers, idempotence fuzzer, and dead-rule analyzer.
 */

import {
  astChars,
  astFixedLength,
  fixedLiteralCps,
  parseCharSetAst,
  parseCharSetExpr,
  parseSeqPattern,
  resolveCharToken,
  walkAst,
} from './ast.js';
import {checkWellFormed, normalize} from './compiler.js';
import {
  ANY_SET,
  KEY_TO_BLOCK,
  NONCHARACTER_SET,
  PROFILE_BLOCKS,
  canonicalProfile,
  chr,
  createPrng,
  fromCps,
  hex4,
  isMark,
  nfc,
  profileApplies,
  setDiff,
  setHas,
  setIntersect,
  setSize,
  setUnion,
  toCps,
} from './core.js';
import {SCRIPT_META} from './data/ucd_names.js';
import {computeBlockOverlap} from './ir_analysis.js';
import {
  buildNfa,
  epsClosure,
  hasAcceptWithEnd,
  partitionRepresentativeCps,
  stepNfa,
} from './nfa.js';
import {
  formatShortCharTokens,
  getNfcCompTables,
  isTrueNonZeroCcc,
  shortCharToken,
} from './unicode.js';

const _subsetCache = new WeakMap();

const _visualStabCache = new WeakMap();

const _fuzzCache = new WeakMap();

/**
 * Partitions Unicode scalar values into finite equivalence classes for exact
 * NFC-aware automata proofs over `nfas` (splitting on NFA range boundaries, NFC
 * composition starters/seconds in active sets, non-zero CCC classes,
 * `extraCps`, and optional `roleMap` stem roles).
 * @param {*} nfas
 * @param {*} extraCps
 * @param {*=} roleMap
 * @return {*}
 */
function buildProverAlphabet(nfas, extraCps, roleMap) {
  const {starters: compStarters, seconds: compSeconds} = getNfcCompTables();
  const sets = [];
  const seenSet = new Set();
  for (const nfa of nfas) {
    if (!nfa) continue;
    for (const st of nfa.states) {
      if (!st.match) continue;
      const k = JSON.stringify(st.match.set);
      if (!seenSet.has(k)) {
        seenSet.add(k);
        sets.push(st.match.set);
      }
    }
  }
  const extraSet = new Set(extraCps || []);
  const bounds = new Set([0, 0x110000]);
  for (const s of sets) {
    for (const [lo, hi] of s) {
      bounds.add(lo);
      bounds.add(hi + 1);
    }
  }
  for (const cp of extraSet) {
    bounds.add(cp);
    bounds.add(cp + 1);
  }
  const pts = Array.from(bounds).sort((a, b) => a - b);
  const pairStable = (a, b) => {
    const s = chr(a) + chr(b);
    return s.normalize('NFC') === s;
  };
  // Pass 1: enumerate every NFC-stable code point of the small intervals.
  const candidates = [];
  const bigIntervals = [];
  const markSet = new Set();
  for (let i = 0; i + 1 < pts.length; i++) {
    const lo = pts[i];
    const hi = pts[i + 1];
    const inAnySet = sets.some(s => setHas(s, lo));
    if (hi - lo > 256) {
      bigIntervals.push([lo, hi]);
      if (inAnySet) {
        for (let cp = lo; cp < hi; cp++) {
          if ((cp >= 0xD800 && cp <= 0xDFFF) || setHas(NONCHARACTER_SET, cp))
            continue;
          const ch = chr(cp);
          const nonZeroCcc = isTrueNonZeroCcc(cp);
          if (nonZeroCcc || isMark(cp) || /\p{M}/u.test(ch)) {
            if (nonZeroCcc) markSet.add(cp);
            candidates.push({cp, nonZeroCcc});
          }
        }
      }
      continue;
    }
    for (let cp = lo; cp < hi; cp++) {
      if ((cp >= 0xD800 && cp <= 0xDFFF) || setHas(NONCHARACTER_SET, cp))
        continue;
      const ch = chr(cp);
      if (ch.normalize('NFC') !== ch) continue;
      const nonZeroCcc = isTrueNonZeroCcc(cp);
      if (nonZeroCcc) markSet.add(cp);
      candidates.push({cp, nonZeroCcc});
    }
  }
  // Only a mark or a composition second can make `x + y` NFC-unstable as y.
  const seconds = candidates.filter(c => c.nonZeroCcc || compSeconds.has(c.cp));
  const starters = candidates.filter(c => !c.nonZeroCcc);
  // Pass 2: one representative per complement / ANY interval that is inert
  // against every enumerated mark / second (so it never reorders or composes).
  for (const [lo, hi] of bigIntervals) {
    let fallback = -1;
    let chosen = -1;
    for (let cp = lo; cp < hi && chosen < 0; cp++) {
      if (cp >= 0xD800 && cp <= 0xDFFF) {
        cp = 0xDFFF;
        continue;
      }
      if (setHas(NONCHARACTER_SET, cp)) continue;
      const ch = chr(cp);
      if (ch.normalize('NFC') !== ch) continue;
      if (isTrueNonZeroCcc(cp) || compSeconds.has(cp)) continue;
      if (!seconds.every(m => pairStable(cp, m.cp))) continue;
      // Prefer a code point without a canonical decomposition; keep the
      // first merely pair-stable one for intervals that have none (Hangul).
      if (ch.normalize('NFD') === ch) {
        chosen = cp;
      } else if (fallback < 0) {
        fallback = cp;
      }
      if (fallback >= 0 && cp - fallback > 4096) break;
    }
    if (chosen < 0) chosen = fallback;
    if (chosen >= 0)
      candidates.push({cp: chosen, nonZeroCcc: false, inert: true});
  }
  const sortedMarks = Array.from(markSet).sort((a, b) => {
    const ca = chr(a);
    const cb = chr(b);
    if ((ca + cb).normalize('NFD') !== ca + cb) return 1;
    if ((cb + ca).normalize('NFD') !== cb + ca) return -1;
    return 0;
  });
  const cccRankMap = new Map();
  let curRank = 0;
  for (let i = 0; i < sortedMarks.length; i++) {
    if (i === 0) {
      curRank = 1;
    } else {
      const prev = chr(sortedMarks[i - 1]);
      const cur = chr(sortedMarks[i]);
      if ((prev + cur).normalize('NFD') !== prev + cur ||
          (cur + prev).normalize('NFD') !== cur + prev) {
        curRank++;
      }
    }
    cccRankMap.set(sortedMarks[i], curRank);
  }

  const classes = new Map();
  for (const cand of candidates) {
    const cp = cand.cp;
    const cccRank = cand.nonZeroCcc ? (cccRankMap.get(cp) || 1) : 0;
    // NFC interaction profile: which enumerated partners this code point is
    // NFC-unstable with (direct composition or decompose-reorder-recompose).
    let nfcSig = '';
    if (!cand.inert) {
      if (!cand.nonZeroCcc) {
        nfcSig +=
            seconds.filter(m => !pairStable(cp, m.cp)).map(m => m.cp).join(',');
      }
      if (cand.nonZeroCcc || compSeconds.has(cp)) {
        nfcSig += '/' +
            starters.filter(x => !pairStable(x.cp, cp))
                .map(x => x.cp)
                .join(',');
      }
    }
    const repTag =
        roleMap ? (roleMap.get(cp) || 0) : (extraSet.has(cp) ? cp : 0);
    const sig = sets.map(s => (setHas(s, cp) ? '1' : '0')).join('') +
        `|${cccRank}|${nfcSig}|${repTag}`;
    const sc =
        (cp >= 0x0900 && cp <= 0x0DFF) || (cp >= 0x0600 && cp <= 0x06FF) ? 4 :
        (cp >= 0x200B && cp <= 0x200D)                                   ? 3 :
        (cp >= 0x20 && cp <= 0x7E)                                       ? 2 :
                                                                           1;
    const prev = classes.get(sig);
    if (!prev || sc > prev.sc) {
      classes.set(sig, {cp, sc, cccRank});
    }
  }
  return Array.from(classes.values()).sort((a, b) => a.cp - b.cp);
}

/**
 * Builds a stateful NFC-order and primary-composition stability stepper over
 * representative alphabet `alpha`.
 * @param {!Array<{cp: number, cccRank: number}>} alpha
 * @return {function(number, number, number): ?{starter: number, cccRank: number}}
 */
function buildNfcStepper(alpha) {
  const A = alpha.length;
  const pairOk = new Uint8Array(A * A);
  for (let i = 0; i < A; i++) {
    const ci = chr(alpha[i].cp);
    for (let j = 0; j < A; j++) {
      const pair = ci + chr(alpha[j].cp);
      pairOk[i * A + j] = pair.normalize('NFC') === pair ? 1 : 0;
    }
  }
  // Track every ccc=0 symbol that is NFC-unstable before some alphabet symbol
  // (index 0 = last ccc=0 symbol is inert), coalescing starters with identical
  // pair-stability rows and resetting to 0 once `lastCccRank` passes the
  // starter's highest unstable mark rank.
  const starterIdx = new Int32Array(A);
  const starterAi = [-1];
  const maxUnstableRank = [0];
  const sigToId = new Map();
  for (let i = 0; i < A; i++) {
    if (alpha[i].cccRank > 0) continue;
    let hasUnstable = false;
    let maxR = 0;
    let sig = '';
    for (let j = 0; j < A; j++) {
      const ok = pairOk[i * A + j];
      if (!ok) {
        hasUnstable = true;
        if (alpha[j].cccRank > maxR) maxR = alpha[j].cccRank;
      }
      sig += ok ? '1' : '0';
    }
    if (!hasUnstable) continue;
    let id = sigToId.get(sig);
    if (id === undefined) {
      id = starterAi.length;
      sigToId.set(sig, id);
      starterAi.push(i);
      maxUnstableRank.push(maxR);
    }
    starterIdx[i] = id;
  }
  const nfcOut = {starter: 0, cccRank: 0};
  return (lastStarterIdx, lastCccRank, ai) => {
    const rank = alpha[ai].cccRank;
    if (lastCccRank > 0 && rank > 0 && lastCccRank > rank) return null;
    // Adjacent to the tracked starter, or a mark not blocked by an
    // intervening mark of the same combining class.
    if (lastStarterIdx > 0 &&
        (lastCccRank === 0 || (rank > 0 && lastCccRank < rank)) &&
        !pairOk[starterAi[lastStarterIdx] * A + ai])
      return null;
    if (rank === 0) {
      nfcOut.starter = starterIdx[ai];
      nfcOut.cccRank = 0;
      return nfcOut;
    }
    nfcOut.starter =
        (lastStarterIdx > 0 && rank < maxUnstableRank[lastStarterIdx]) ?
        lastStarterIdx :
        0;
    nfcOut.cccRank = rank;
    return nfcOut;
  };
}

/**
 * Returns a sorted, deduplicated copy of NFA state ID array `arr`.
 * @param {!Array<number>} arr
 * @return {!Array<number>}
 */
function canonNfaSet(arr) {
  if (arr.length <= 1) return arr;
  const copy = arr.slice().sort((a, b) => a - b);
  const out = [copy[0]];
  for (let i = 1; i < copy.length; i++) {
    if (copy[i] !== copy[i - 1]) out.push(copy[i]);
  }
  return out;
}

const MAX_PROVER_DFA_STATES = 25000;

const MAX_PROVER_STEPS = 250000;

const _wfCoreDfaCache = new WeakMap();

/**
 * Lists the `lookbehind`, `match` and `lookahead` NFAs of `wfItems`, the
 * input from which a prover alphabet is partitioned.
 * @param {!Array<*>} wfItems
 * @return {!Array<*>}
 */
function collectWfItemNfas(wfItems) {
  const out = [];
  for (const it of wfItems) {
    if (it.beforeNfa) out.push(it.beforeNfa);
    if (it.matchNfa) out.push(it.matchNfa);
    if (it.afterRevNfa) out.push(it.afterRevNfa);
  }
  return out;
}

/**
 * Partitions non-noncharacter Unicode scalars into equivalence columns over
 * the NFAs of `item` and its active `<keep>` `shields`, returning column
 * signatures, representative scalars, and exact interval sets.
 * @param {*} item
 * @return {{
 *   allSets: !Array<!Array<!Array<number>>>,
 *   colBySig: !Map<string, number>,
 *   repCpOfCol: !Array<number>,
 *   colRanges: !Array<!Array<!Array<number>>>,
 * }}
 */
function partitionContextualRejectCols(item) {
  const nfas = collectWfItemNfas((item.shields || []).concat([item]));
  const baseReps = partitionRepresentativeCps(nfas);
  const allSets = [];
  const seenSets = new Set();
  for (const nfa of nfas) {
    for (const st of nfa.states) {
      if (st.match) {
        const k = JSON.stringify(st.match.set);
        if (!seenSets.has(k)) {
          seenSets.add(k);
          allSets.push(st.match.set);
        }
      }
    }
  }
  const repCpOfCol = [];
  const colRanges = [];
  const colBySig = new Map();
  const validUniv = setDiff(ANY_SET, NONCHARACTER_SET);
  for (const cp of baseReps) {
    if (setHas(NONCHARACTER_SET, cp)) continue;
    let sig = '';
    for (let si = 0; si < allSets.length; si++) {
      sig += setHas(allSets[si], cp) ? '1' : '0';
    }
    if (!colBySig.has(sig)) {
      let cSet = validUniv;
      for (let si = 0; si < allSets.length; si++) {
        cSet = setHas(allSets[si], cp) ? setIntersect(cSet, allSets[si]) :
                                         setDiff(cSet, allSets[si]);
      }
      if (cSet.length > 0) {
        colBySig.set(sig, repCpOfCol.length);
        repCpOfCol.push(cp);
        colRanges.push(cSet);
      }
    }
  }
  return {allSets, colBySig, repCpOfCol, colRanges};
}

/**
 * Compiles a single `<reject>` item (with optional `lookbehind`, `lookahead`,
 * and active `<keep>` `shields`) to a minimal column-indexed DFA `{states,
 * start, capped}` matching `compileSingleItemDfa(nfa, true)` semantics:
 *   - `q < 0` means the string has irreversibly failed this `<reject>` on all
 *     possible continuations `w · z`;
 *   - `states[q].endAcc === true` means the current string `w` fails this
 *     `<reject>` if it ends here (though a continuation `w · z` may satisfy a
 *     `<keep>`'s `lookahead` and become valid again).
 * @param {*} r
 * @param {!Array<number>} repCpOfCol
 * @return {{states: !Array, start: number, capped: boolean}}
 */
function compileContextualRejectDfa(r, repCpOfCol) {
  const C = repCpOfCol.length;
  const SYM_BOS = -1;
  const SYM_EOS = -2;
  const SYM_OPEN = -3;
  const SYM_CLOSE = -4;
  const MARKED_SYMS = [];
  for (let ci = 0; ci < C; ci++) MARKED_SYMS.push(ci);
  MARKED_SYMS.push(SYM_BOS, SYM_EOS, SYM_OPEN, SYM_CLOSE);

  class MarkedNfa {
    constructor() {
      this.st = [];
      this.start = -1;
      this.accept = -1;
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
          for (let ci = 0; ci < C; ci++) {
            if (repCpOfCol[ci] === node.cp) this.arc(s, ci, e);
          }
          return [s, e];
        }
        case 'set': {
          const s = this.add(), e = this.add();
          for (let ci = 0; ci < C; ci++) {
            if (setHas(node.set, repCpOfCol[ci])) this.arc(s, ci, e);
          }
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
  }

  const buildRejectMarkedNfa = item => {
    const nfa = new MarkedNfa();
    const start = nfa.add();
    const accept = nfa.add();
    const bosLoop = nfa.add();
    const eosLoop = nfa.add();
    nfa.arc(start, SYM_BOS, bosLoop);
    for (let ci = 0; ci < C; ci++) {
      nfa.arc(bosLoop, ci, bosLoop);
      nfa.arc(eosLoop, ci, eosLoop);
    }
    nfa.arc(eosLoop, SYM_EOS, accept);

    let lGate = null;
    if (item.beforeAst) {
      const [bs, be] = nfa.fromAst(item.beforeAst);
      nfa.eps(start, bs);
      nfa.eps(bosLoop, bs);
      lGate = be;
    }
    let rGate = null;
    if (item.afterAst) {
      const [as, ae] = nfa.fromAst(item.afterAst);
      nfa.eps(ae, accept);
      nfa.eps(ae, eosLoop);
      rGate = as;
    }

    const branches =
        item.matchAst.k === 'alt' ? item.matchAst.parts : [item.matchAst];
    for (let br of branches) {
      let needStart = false;
      let needEnd = false;
      if (!item.beforeAst && br.k === 'cat' && br.items.length >= 2 &&
          br.items[0].k === 'START') {
        needStart = true;
        br = br.items.length === 2 ? br.items[1] :
                                     {k: 'cat', items: br.items.slice(1)};
      }
      if (!item.afterAst && br.k === 'cat' && br.items.length >= 2 &&
          br.items[br.items.length - 1].k === 'END') {
        needEnd = true;
        br = br.items.length === 2 ? br.items[0] :
                                     {k: 'cat', items: br.items.slice(0, -1)};
      }
      const [ms, me] = nfa.fromAst(br);
      const openPre = nfa.add();
      const closePost = nfa.add();
      nfa.arc(openPre, SYM_OPEN, ms);
      nfa.arc(me, SYM_CLOSE, closePost);
      if (lGate !== null) {
        nfa.eps(lGate, openPre);
      } else if (needStart) {
        const bosOnly = nfa.add();
        nfa.arc(start, SYM_BOS, bosOnly);
        nfa.eps(bosOnly, openPre);
      } else {
        nfa.eps(bosLoop, openPre);
      }
      if (rGate !== null) {
        nfa.eps(closePost, rGate);
      } else if (needEnd) {
        nfa.arc(closePost, SYM_EOS, accept);
      } else {
        nfa.eps(closePost, eosLoop);
      }
    }
    nfa.start = start;
    nfa.accept = accept;
    return nfa;
  };

  const buildKeepSubSpanUnionNfa = shields => {
    const nfa = new MarkedNfa();
    const uStart = nfa.add();
    const uAccept = nfa.add();
    for (const kp of shields) {
      const start = nfa.add();
      const accept = nfa.add();
      nfa.eps(uStart, start);
      nfa.eps(accept, uAccept);
      const bosLoop = nfa.add();
      const eosLoop = nfa.add();
      nfa.arc(start, SYM_BOS, bosLoop);
      for (let ci = 0; ci < C; ci++) {
        nfa.arc(bosLoop, ci, bosLoop);
        nfa.arc(eosLoop, ci, eosLoop);
      }
      nfa.arc(eosLoop, SYM_EOS, accept);

      let lEnd = bosLoop;
      if (kp.beforeAst) {
        const [bs, be] = nfa.fromAst(kp.beforeAst);
        nfa.eps(start, bs);
        nfa.eps(bosLoop, bs);
        lEnd = be;
      }

      const sub = new MarkedNfa();
      const [ms, me] = sub.fromAst(kp.matchAst);
      const nSub = sub.st.length;
      const base0 = nfa.st.length;
      for (let i = 0; i < nSub; i++) nfa.add();
      const base1 = nfa.st.length;
      for (let i = 0; i < nSub; i++) nfa.add();
      const base2 = nfa.st.length;
      for (let i = 0; i < nSub; i++) nfa.add();
      const base3 = nfa.st.length;
      for (let i = 0; i < nSub; i++) nfa.add();
      for (let i = 0; i < nSub; i++) {
        nfa.arc(base0 + i, SYM_OPEN, base1 + i);
        nfa.arc(base2 + i, SYM_CLOSE, base3 + i);
        for (const v of sub.st[i].eps) {
          nfa.eps(base0 + i, base0 + v);
          nfa.eps(base1 + i, base1 + v);
          nfa.eps(base2 + i, base2 + v);
          nfa.eps(base3 + i, base3 + v);
        }
        for (const [sym, v] of sub.st[i].arcs) {
          nfa.arc(base0 + i, sym, base0 + v);
          if (sym >= 0) {
            nfa.arc(base1 + i, sym, base2 + v);
            nfa.arc(base2 + i, sym, base2 + v);
          }
          nfa.arc(base3 + i, sym, base3 + v);
        }
      }
      nfa.eps(lEnd, base0 + ms);
      const rStart = base3 + me;
      if (kp.afterAst) {
        const [as, ae] = nfa.fromAst(kp.afterAst);
        nfa.eps(rStart, as);
        nfa.eps(ae, accept);
        nfa.eps(ae, eosLoop);
      } else {
        nfa.eps(rStart, eosLoop);
      }
    }
    nfa.start = uStart;
    nfa.accept = uAccept;
    return nfa;
  };

  // Determinize a MarkedNfa enforcing 6-phase frame:
  // 0 --BOS--> 1 --ci*--> 1 --OPEN--> 2 --ci--> 3 --ci*--> 3 --CLOSE--> 4
  // --ci*--> 4 --EOS--> 5.
  const determinizeMarked = nfa => {
    const epsCache = nfa.st.map((_, u) => {
      const seen = new Set([u]);
      const stack = [u];
      while (stack.length) {
        const x = stack.pop();
        for (const y of nfa.st[x].eps) {
          if (!seen.has(y)) {
            seen.add(y);
            stack.push(y);
          }
        }
      }
      return Array.from(seen).sort((a, b) => a - b);
    });
    const nextPhase = (ph, sym) => {
      if (ph === 0 && sym === SYM_BOS) return 1;
      if (ph === 1 && sym >= 0) return 1;
      if (ph === 1 && sym === SYM_OPEN) return 2;
      if (ph === 2 && sym >= 0) return 3;
      if (ph === 3 && sym >= 0) return 3;
      if (ph === 3 && sym === SYM_CLOSE) return 4;
      if (ph === 4 && sym >= 0) return 4;
      if (ph === 4 && sym === SYM_EOS) return 5;
      return -1;
    };
    const initPairs = epsCache[nfa.start].map(u => u * 6 + 0);
    const dfaStates = [];
    const dfaMap = new Map();
    let dfaCapped = false;
    const accTag = nfa.accept * 6 + 5;
    const internDfa = pairs => {
      if (pairs.length === 0) return -1;
      const k = pairs.join(',');
      let idx = dfaMap.get(k);
      if (idx === undefined) {
        if (dfaStates.length >= MAX_PROVER_DFA_STATES) {
          dfaCapped = true;
          return -1;
        }
        idx = dfaStates.length;
        dfaMap.set(k, idx);
        dfaStates.push({
          pairs,
          acc: pairs.includes(accTag),
          colNext: new Int32Array(C).fill(-1),
          bos: -1,
          eos: -1,
          open: -1,
          close: -1,
        });
      }
      return idx;
    };
    const startIdx = internDfa(initPairs);
    for (let qi = 0; qi < dfaStates.length; qi++) {
      const curPairs = dfaStates[qi].pairs;
      for (const sym of MARKED_SYMS) {
        const destSet = new Set();
        for (let pi = 0; pi < curPairs.length; pi++) {
          const code = curPairs[pi];
          const u = (code / 6) | 0;
          const ph = code % 6;
          const nph = nextPhase(ph, sym);
          if (nph < 0) continue;
          const arcs = nfa.st[u].arcs;
          for (let ai = 0; ai < arcs.length; ai++) {
            if (arcs[ai][0] !== sym) continue;
            const cl = epsCache[arcs[ai][1]];
            for (let k = 0; k < cl.length; k++) destSet.add(cl[k] * 6 + nph);
          }
        }
        const sorted = Array.from(destSet).sort((a, b) => a - b);
        const dst = internDfa(sorted);
        if (sym >= 0)
          dfaStates[qi].colNext[sym] = dst;
        else if (sym === SYM_BOS)
          dfaStates[qi].bos = dst;
        else if (sym === SYM_EOS)
          dfaStates[qi].eos = dst;
        else if (sym === SYM_OPEN)
          dfaStates[qi].open = dst;
        else if (sym === SYM_CLOSE)
          dfaStates[qi].close = dst;
      }
    }
    return {states: dfaStates, start: startIdx, capped: dfaCapped};
  };

  const dfaR = determinizeMarked(buildRejectMarkedNfa(r));
  const hasShields = Boolean(r.shields && r.shields.length > 0);
  const dfaK = hasShields ?
      determinizeMarked(buildKeepSubSpanUnionNfa(r.shields)) :
      null;
  let capped = dfaR.capped || Boolean(dfaK && dfaK.capped);
  if (dfaR.start < 0) {
    return {
      states: [{next: new Int32Array(C).fill(0), endAcc: false}],
      start: 0,
      capped,
    };
  }

  const K_BASE = dfaK ? dfaK.states.length + 1 : 1;
  const packPair = (qR, qK) => qR * K_BASE + (dfaK ? (qK + 1) : 0);
  const unpackR = code => (code / K_BASE) | 0;
  const unpackK = code => dfaK ? (code % K_BASE) - 1 : -1;

  // Treat SYM_OPEN and SYM_CLOSE as epsilon edges on product pairs (qR, qK).
  const epsOpenClose = seedCodes => {
    const seen = new Set(seedCodes);
    const stack = seedCodes.slice();
    while (stack.length) {
      const code = stack.pop();
      const qR = unpackR(code);
      const qK = unpackK(code);
      const stR = dfaR.states[qR];
      if (stR.open >= 0) {
        const nK = (dfaK && qK >= 0) ? dfaK.states[qK].open : -1;
        const nc = packPair(stR.open, nK);
        if (!seen.has(nc)) {
          seen.add(nc);
          stack.push(nc);
        }
      }
      if (stR.close >= 0) {
        const nK = (dfaK && qK >= 0) ? dfaK.states[qK].close : -1;
        const nc = packPair(stR.close, nK);
        if (!seen.has(nc)) {
          seen.add(nc);
          stack.push(nc);
        }
      }
    }
    return Array.from(seen).sort((a, b) => a - b);
  };

  const pairHitsUnshieldedEos = codes => {
    for (let i = 0; i < codes.length; i++) {
      const qR = unpackR(codes[i]);
      const qK = unpackK(codes[i]);
      const eR = dfaR.states[qR].eos;
      if (eR >= 0 && dfaR.states[eR].acc) {
        const eK = (dfaK && qK >= 0) ? dfaK.states[qK].eos : -1;
        const kAcc = Boolean(dfaK && eK >= 0 && dfaK.states[eK].acc);
        if (!kAcc) return true;
      }
    }
    return false;
  };

  const bosR = dfaR.states[dfaR.start].bos;
  if (bosR < 0) {
    return {
      states: [{next: new Int32Array(C).fill(0), endAcc: false}],
      start: 0,
      capped,
    };
  }
  const bosK = (dfaK && dfaK.start >= 0) ? dfaK.states[dfaK.start].bos : -1;
  const initCodes = epsOpenClose([packPair(bosR, bosK)]);

  const projStates = [];
  const projMap = new Map();
  const internProj = codes => {
    const k = codes.join(',');
    let idx = projMap.get(k);
    if (idx === undefined) {
      if (projStates.length >= MAX_PROVER_DFA_STATES) {
        capped = true;
        return -1;
      }
      idx = projStates.length;
      projMap.set(k, idx);
      projStates.push({
        codes,
        next: new Int32Array(C).fill(0),
        endAcc: pairHitsUnshieldedEos(codes),
      });
    }
    return idx;
  };
  let pStart = internProj(initCodes);
  for (let qi = 0; qi < projStates.length; qi++) {
    const codes = projStates[qi].codes;
    const row = projStates[qi].next;
    for (let ci = 0; ci < C; ci++) {
      const nextSeeds = [];
      for (let i = 0; i < codes.length; i++) {
        const qR = unpackR(codes[i]);
        const qK = unpackK(codes[i]);
        const nR = dfaR.states[qR].colNext[ci];
        if (nR < 0) continue;
        const nK = (dfaK && qK >= 0) ? dfaK.states[qK].colNext[ci] : -1;
        nextSeeds.push(packPair(nR, nK));
      }
      const cl = epsOpenClose(nextSeeds);
      const dst = internProj(cl);
      row[ci] = dst < 0 ? -1 : dst;
    }
  }

  // Prune states that can NEVER reach `endAcc === false` (permanent dead sinks
  // -> `-1`) and minimize remaining states.
  if (!capped && pStart >= 0 && projStates.length > 0) {
    const N = projStates.length;
    const rev = Array.from({length: N}, () => []);
    const canSurvive = new Uint8Array(N);
    const bfs = [];
    for (let q = 0; q < N; q++) {
      if (!projStates[q].endAcc) {
        canSurvive[q] = 1;
        bfs.push(q);
      }
      for (let ci = 0; ci < C; ci++) {
        const dst = projStates[q].next[ci];
        if (dst >= 0) rev[dst].push(q);
      }
    }
    for (let h = 0; h < bfs.length; h++) {
      const u = bfs[h];
      for (const p of rev[u]) {
        if (!canSurvive[p]) {
          canSurvive[p] = 1;
          bfs.push(p);
        }
      }
    }
    if (!canSurvive[pStart]) {
      return {states: [], start: -1, capped};
    }
    let cls = new Int32Array(N).fill(-1);
    for (let q = 0; q < N; q++) {
      if (canSurvive[q]) cls[q] = projStates[q].endAcc ? 1 : 0;
    }
    let numCls = -1;
    while (true) {
      const nextCls = new Int32Array(N).fill(-1);
      const sigMap = new Map();
      let nextCount = 0;
      for (let q = 0; q < N; q++) {
        if (cls[q] < 0) continue;
        const row = projStates[q].next;
        let sig = String(cls[q]);
        for (let ci = 0; ci < C; ci++) {
          const dst = row[ci];
          sig += ',' + (dst >= 0 ? cls[dst] : -1);
        }
        let cid = sigMap.get(sig);
        if (cid === undefined) {
          cid = nextCount++;
          sigMap.set(sig, cid);
        }
        nextCls[q] = cid;
      }
      cls = nextCls;
      if (nextCount === numCls) break;
      numCls = nextCount;
    }
    const repOf = new Int32Array(numCls).fill(-1);
    for (let q = 0; q < N; q++) {
      if (cls[q] >= 0 && repOf[cls[q]] < 0) repOf[cls[q]] = q;
    }
    const minStates = new Array(numCls);
    for (let cid = 0; cid < numCls; cid++) {
      const rep = projStates[repOf[cid]];
      const next = new Int32Array(C);
      for (let ci = 0; ci < C; ci++) {
        const dst = rep.next[ci];
        next[ci] = dst >= 0 ? cls[dst] : -1;
      }
      minStates[cid] = {next, endAcc: rep.endAcc};
    }
    return {states: minStates, start: cls[pStart], capped};
  }
  return {states: projStates, start: pStart, capped};
}

/**
 * Compiles a `<validation>` item list into a cached deterministic finite
 * automaton over alphabet `alpha`.
 * @param {!Array<*>} wfItems
 * @param {!Array<*>} alpha
 * @return {*}
 */
function compileWfDfa(wfItems, alpha) {
  let core = _wfCoreDfaCache.get(wfItems);
  if (!core) {
    const rejects = wfItems.filter(x => x.tag === 'reject');
    const accepts = wfItems.filter(x => x.tag === 'accept');
    const itemNfas = collectWfItemNfas(wfItems);
    const allSets = [];
    const collectSetMap = new Map();
    for (const nfa of itemNfas) {
      for (const st of nfa.states) {
        if (st.match) {
          const k = JSON.stringify(st.match.set);
          if (!collectSetMap.has(k)) {
            collectSetMap.set(k, allSets.length);
            allSets.push(st.match.set);
          }
        }
      }
    }
    const baseReps = partitionRepresentativeCps(itemNfas);
    const repCpOfCol = [];
    const colBySig = new Map();
    for (let i = 0; i < baseReps.length; i++) {
      const cp = baseReps[i];
      // The representative only supplies set membership; noncharacters within
      // an interval are already excluded at test sites (L10632, L11096).
      let sig = '';
      for (let si = 0; si < allSets.length; si++) {
        sig += setHas(allSets[si], cp) ? '1' : '0';
      }
      if (!colBySig.has(sig)) {
        colBySig.set(sig, repCpOfCol.length);
        repCpOfCol.push(cp);
      }
    }
    const C = repCpOfCol.length;
    const compileSingleItemDfa = (nfa, isReject) => {
      const S = nfa.states.length;
      const W = Math.max(1, (S + 31) >>> 5);
      const toBits = arr => {
        const b = new Uint32Array(W);
        for (let i = 0; i < arr.length; i++) {
          const s = arr[i];
          b[s >>> 5] |= (1 << (s & 31));
        }
        return b;
      };
      const epsMid = new Array(S);
      const endAcceptMask = new Uint32Array(W);
      for (let s = 0; s < S; s++) {
        epsMid[s] = toBits(epsClosure(nfa, [s], false, false));
        if (epsClosure(nfa, [s], false, true).includes(nfa.accept)) {
          endAcceptMask[s >>> 5] |= (1 << (s & 31));
        }
      }
      const restartBits = isReject ? epsMid[nfa.start] : new Uint32Array(W);
      const scratch = new Uint32Array(W);
      const trans = new Array(S * C);
      for (let u = 0; u < S; u++) {
        const m = nfa.states[u].match;
        if (!m) continue;
        const dstBits = epsMid[m.to];
        for (let ci = 0; ci < C; ci++) {
          if (setHas(m.set, repCpOfCol[ci])) trans[u * C + ci] = dstBits;
        }
      }
      const initBits = toBits(epsClosure(nfa, [nfa.start], true, false));
      const accW = nfa.accept >>> 5;
      const accBit = 1 << (nfa.accept & 31);
      const hasAcc = b => (b[accW] & accBit) !== 0;
      const hasAccEnd = b => {
        for (let w = 0; w < W; w++) {
          if ((b[w] & endAcceptMask[w]) !== 0) return true;
        }
        return false;
      };
      const isEmpty = b => {
        for (let w = 0; w < W; w++) {
          if (b[w] !== 0) return false;
        }
        return true;
      };
      const keyBits = b => {
        if (W === 1) return String(b[0]);
        let s = String(b[0]);
        for (let w = 1; w < W; w++) s += '.' + b[w];
        return s;
      };
      const subMap = new Map();
      const subStates = [];
      let subCapped = false;
      const internSub = b => {
        if (isReject ? hasAcc(b) : isEmpty(b)) return -1;
        const k = keyBits(b);
        let idx = subMap.get(k);
        if (idx === undefined) {
          if (subStates.length >= MAX_PROVER_DFA_STATES) {
            subCapped = true;
            return -1;
          }
          idx = subStates.length;
          subMap.set(k, idx);
          const copy = new Uint32Array(b);
          subStates.push({
            bits: copy,
            next: new Int32Array(C).fill(-1),
            endAcc: hasAccEnd(copy),
          });
        }
        return idx;
      };
      const start = internSub(initBits);
      for (let qi = 0; qi < subStates.length; qi++) {
        const curBits = subStates[qi].bits;
        const row = subStates[qi].next;
        for (let ci = 0; ci < C; ci++) {
          scratch.set(restartBits);
          for (let w = 0; w < W; w++) {
            let word = curBits[w];
            const base = w << 5;
            while (word !== 0) {
              const bit = 31 - Math.clz32(word & -word);
              const t = trans[(base + bit) * C + ci];
              if (t) {
                for (let kw = 0; kw < W; kw++) scratch[kw] |= t[kw];
              }
              word &= word - 1;
            }
          }
          row[ci] = internSub(scratch);
        }
      }
      return {states: subStates, start, capped: subCapped};
    };

    const rDfas = rejects.map(it => {
      if (it.beforeAst || it.afterAst || (it.shields && it.shields.length > 0)) {
        return compileContextualRejectDfa(it, repCpOfCol);
      }
      return compileSingleItemDfa(it.matchNfa, true);
    });
    const aDfas = accepts.map(it => compileSingleItemDfa(it.matchNfa, false));
    let capped = rDfas.some(d => d.capped) || aDfas.some(d => d.capped);

    const R = rDfas.length;
    const A = aDfas.length;
    const tupleLen = R + A;
    const initTuple = new Int32Array(tupleLen);
    let initDead = false;
    for (let i = 0; i < R; i++) {
      initTuple[i] = rDfas[i].start;
      if (initTuple[i] < 0) initDead = true;
    }
    for (let i = 0; i < A; i++) {
      initTuple[R + i] = aDfas[i].start;
      if (initTuple[R + i] < 0) initDead = true;
    }

    const tupleKey = tup => {
      let s = '';
      for (let i = 0; i < tupleLen; i++) {
        if (i > 0) s += ',';
        s += tup[i];
      }
      return s;
    };
    const tupleValid = tup => {
      for (let i = 0; i < R; i++) {
        if (tup[i] < 0 || rDfas[i].states[tup[i]].endAcc) return false;
      }
      for (let i = 0; i < A; i++) {
        if (tup[R + i] < 0 || !aDfas[i].states[tup[R + i]].endAcc) return false;
      }
      return true;
    };

    const stateMap = new Map();
    let coreStates = [];
    const internTuple = (tup, copy) => {
      const k = tupleKey(tup);
      let idx = stateMap.get(k);
      if (idx === undefined) {
        if (coreStates.length >= MAX_PROVER_DFA_STATES) {
          capped = true;
          return -1;
        }
        idx = coreStates.length;
        stateMap.set(k, idx);
        const saved = copy ? new Int32Array(tup) : tup;
        coreStates.push({
          tup: saved,
          colNext: new Int32Array(C).fill(-1),
          valid: tupleValid(saved),
        });
      }
      return idx;
    };

    let startIdx = initDead ? -1 : internTuple(initTuple, true);
    const scratchTup = new Int32Array(tupleLen);
    for (let qi = 0; qi < coreStates.length; qi++) {
      const cur = coreStates[qi].tup;
      const colNext = coreStates[qi].colNext;
      for (let ci = 0; ci < C; ci++) {
        let dead = false;
        for (let i = 0; i < R; i++) {
          const nq = rDfas[i].states[cur[i]].next[ci];
          if (nq < 0) {
            dead = true;
            break;
          }
          scratchTup[i] = nq;
        }
        if (dead) {
          colNext[ci] = -1;
          continue;
        }
        for (let i = 0; i < A; i++) {
          const nq = aDfas[i].states[cur[R + i]].next[ci];
          if (nq < 0) {
            dead = true;
            break;
          }
          scratchTup[R + i] = nq;
        }
        colNext[ci] = dead ? -1 : internTuple(scratchTup, true);
      }
    }

    // Minimize `coreStates` via dead-state pruning + partition refinement when
    // uncapped so downstream product BFS explores the minimal validation DFA.
    if (!capped && startIdx >= 0 && coreStates.length > 1) {
      const N = coreStates.length;
      const revEdges = Array.from({length: N}, () => []);
      const canReachValid = new Uint8Array(N);
      const qValid = [];
      for (let q = 0; q < N; q++) {
        if (coreStates[q].valid) {
          canReachValid[q] = 1;
          qValid.push(q);
        }
        const cn = coreStates[q].colNext;
        for (let ci = 0; ci < C; ci++) {
          if (cn[ci] >= 0) revEdges[cn[ci]].push(q);
        }
      }
      for (let h = 0; h < qValid.length; h++) {
        const u = qValid[h];
        for (const p of revEdges[u]) {
          if (!canReachValid[p]) {
            canReachValid[p] = 1;
            qValid.push(p);
          }
        }
      }
      if (!canReachValid[startIdx]) {
        coreStates = [];
        startIdx = -1;
      } else {
        let cls = new Int32Array(N).fill(-1);
        for (let q = 0; q < N; q++) {
          if (canReachValid[q]) cls[q] = coreStates[q].valid ? 1 : 0;
        }
        let numCls = -1;
        while (true) {
          const nextCls = new Int32Array(N).fill(-1);
          const sigMap = new Map();
          let nextCount = 0;
          for (let q = 0; q < N; q++) {
            if (cls[q] < 0) continue;
            const cn = coreStates[q].colNext;
            let sig = String(cls[q]);
            for (let ci = 0; ci < C; ci++) {
              const dst = cn[ci];
              sig += ',' + (dst >= 0 ? cls[dst] : -1);
            }
            let cid = sigMap.get(sig);
            if (cid === undefined) {
              cid = nextCount++;
              sigMap.set(sig, cid);
            }
            nextCls[q] = cid;
          }
          cls = nextCls;
          if (nextCount === numCls) break;
          numCls = nextCount;
        }
        const repOfCls = new Int32Array(numCls).fill(-1);
        for (let q = 0; q < N; q++) {
          if (cls[q] >= 0 && repOfCls[cls[q]] < 0) repOfCls[cls[q]] = q;
        }
        const minStates = new Array(numCls);
        for (let cid = 0; cid < numCls; cid++) {
          const rep = coreStates[repOfCls[cid]];
          const colNext = new Int32Array(C);
          for (let ci = 0; ci < C; ci++) {
            const dst = rep.colNext[ci];
            colNext[ci] = dst >= 0 ? cls[dst] : -1;
          }
          minStates[cid] = {colNext, valid: rep.valid};
        }
        startIdx = cls[startIdx];
        coreStates = minStates;
      }
    }
    core = {allSets, colBySig, coreStates, startIdx, capped};
    _wfCoreDfaCache.set(wfItems, core);
  }
  const {allSets, colBySig, coreStates, startIdx, capped} = core;
  const colOfAi = new Int32Array(alpha.length);
  for (let ai = 0; ai < alpha.length; ai++) {
    const cp = alpha[ai].cp;
    if (setHas(NONCHARACTER_SET, cp)) {
      colOfAi[ai] = -1;
      continue;
    }
    let sig = '';
    for (let si = 0; si < allSets.length; si++) {
      sig += setHas(allSets[si], cp) ? '1' : '0';
    }
    const col = colBySig.get(sig);
    colOfAi[ai] = col === undefined ? -1 : col;
  }
  const states = coreStates.map(cs => {
    const next = new Int32Array(alpha.length);
    for (let ai = 0; ai < alpha.length; ai++) {
      const col = colOfAi[ai];
      next[ai] = col < 0 ? -1 : cs.colNext[col];
    }
    return {next, valid: cs.valid, colNext: cs.colNext};
  });
  return {states, startIdx, capped, allSets, colBySig, C: colBySig.size, coreStates};
}

/**
 * Exact finite-state subset prover for `<validation>` (`validation` profile):
 * constructs DFAs for `parentRuleset.wf` and `childRuleset.wf` over an
 * NFC-partitioned alphabet and searches the product automaton
 * `L_NFC(child.wf) \ L_NFC(parent.wf)` for a shortest NFC witness. Returns
 * `{isSubset: bool, proven: bool, counterexample: string|null, reason?: string,
 * parentStates, childStates}`.
 * @param {*} parentRuleset
 * @param {*} childRuleset
 * @param {*} profile
 * @return {*}
 */
function checkSubset(parentRuleset, childRuleset, profile) {
  const prof = canonicalProfile(profile || 'validation');
  if (prof !== 'validation') {
    throw new Error(
        `checkSubset only supports profile "validation" (got "${profile}")`);
  }
  if (!parentRuleset || !childRuleset) {
    return {
      isSubset: true,
      proven: true,
      counterexample: null,
      parentStates: 0,
      childStates: 0
    };
  }
  let byChild = _subsetCache.get(parentRuleset);
  if (!byChild) {
    byChild = new WeakMap();
    _subsetCache.set(parentRuleset, byChild);
  }
  let byProf = byChild.get(childRuleset);
  if (!byProf) {
    byProf = new Map();
    byChild.set(childRuleset, byProf);
  }
  if (byProf.has(prof)) return byProf.get(prof);

  if (prof === 'validation') {
    const nfas = collectWfItemNfas(parentRuleset.wf)
                     .concat(collectWfItemNfas(childRuleset.wf));
    // <validation> evaluates on NFC input (§6.3 / checkWellFormed), so the
    // prover alphabet and BFS stepper always enforce NFC.
    const alpha = buildProverAlphabet(nfas, [], null);
    const dfaP = compileWfDfa(parentRuleset.wf, alpha);
    const dfaC = compileWfDfa(childRuleset.wf, alpha);
    if (dfaC.startIdx < 0 && !dfaC.capped) {
      const okEmpty = {
        isSubset: true,
        proven: !dfaP.capped,
        counterexample: null,
        parentStates: dfaP.states.length,
        childStates: 0
      };
      byProf.set(prof, okEmpty);
      return okEmpty;
    }
    const validP = qi => qi >= 0 && dfaP.states[qi].valid;
    const validC = qi => qi >= 0 && dfaC.states[qi].valid;
    if (validC(dfaC.startIdx) && !validP(dfaP.startIdx)) {
      const bad0 = {
        isSubset: false,
        proven: true,
        counterexample: '',
        reason: 'child accepts empty string but parent refuses',
        parentStates: dfaP.states.length,
        childStates: dfaC.states.length,
      };
      byProf.set(prof, bad0);
      return bad0;
    }
    const stepNfc = buildNfcStepper(alpha);
    let hadSkippedWitness = Boolean(dfaP.capped || dfaC.capped);
    const seen = new Set();
    const queue = dfaC.startIdx >= 0 ? [{
      qc: dfaC.startIdx,
      qp: dfaP.startIdx,
      starter: 0,
      cccRank: 0,
      path: []
    }] :
                                       [];
    if (dfaC.startIdx >= 0) seen.add(`${dfaC.startIdx},${dfaP.startIdx},0,0`);
    let head = 0;
    while (head < queue.length) {
      if (seen.size >= MAX_PROVER_STEPS) {
        hadSkippedWitness = true;
        break;
      }
      const cur = queue[head++];
      for (let ai = 0; ai < alpha.length; ai++) {
        const sym = alpha[ai];
        const nfcSt = stepNfc(cur.starter, cur.cccRank, ai);
        if (!nfcSt) continue;
        const nc = cur.qc >= 0 ? dfaC.states[cur.qc].next[ai] : -1;
        if (nc < 0) continue;
        const np = cur.qp >= 0 ? dfaP.states[cur.qp].next[ai] : -1;
        const nextPath = cur.path.concat([sym.cp]);
        if (validC(nc) && !validP(np)) {
          const witness = fromCps(nextPath);
          if (nfc(witness) === witness &&
              checkWellFormed(childRuleset, witness).valid &&
              !checkWellFormed(parentRuleset, witness).valid) {
            const res = {
              isSubset: false,
              proven: true,
              counterexample: witness,
              reason: 'child accepts but parent refuses',
              parentStates: dfaP.states.length,
              childStates: dfaC.states.length,
            };
            byProf.set(prof, res);
            return res;
          } else {
            hadSkippedWitness = true;
          }
        }
        const key = `${nc},${np},${nfcSt.starter},${nfcSt.cccRank}`;
        if (!seen.has(key)) {
          seen.add(key);
          queue.push({
            qc: nc,
            qp: np,
            starter: nfcSt.starter,
            cccRank: nfcSt.cccRank,
            path: nextPath
          });
        }
      }
    }
    const res = {
      isSubset: true,
      proven: !hadSkippedWitness,
      counterexample: null,
      parentStates: dfaP.states.length,
      childStates: dfaC.states.length
    };
    byProf.set(prof, res);
    return res;
  }
}

/**
 * Exact finite-state prover for Visual Stability:
 * proves whether every NFC string accepted by `<validation>` (`validation`)
 * is left unchanged by `<visual>` (`visual`), i.e., `s in
 * L_NFC(validation) => visual(s) === s`. Returns `{stable: bool,
 * counterexample: string|null, after?: string, ruleId?: string, states:
 * number}`.
 * @param {*} ruleset
 * @return {*}
 */
function checkVisualStability(ruleset) {
  const hasDne = Boolean(
      ruleset && ruleset.doNotEmit && ruleset.doNotEmit.entries.length > 0);
  if (!ruleset || (!ruleset.vn.length && !hasDne)) {
    return {stable: true, proven: true, counterexample: null, states: 0};
  }
  if (!profileApplies(ruleset, 'validation') || ruleset.wf.length === 0) {
    return {
      stable: true,
      proven: true,
      vacuous: true,
      counterexample: null,
      states: 0,
    };
  }
  if (_visualStabCache.has(ruleset)) return _visualStabCache.get(ruleset);

  const activeDneEntries = hasDne ?
      ruleset.doNotEmit.entries.filter(e => nfc(e.rhsStr) !== e.lhsStr) :
      [];

  const wfNfas = collectWfItemNfas(ruleset.wf);

  // Phase 1: Single Aho-Corasick automaton over all upstream UCD DoNotEmit.txt
  // literal sequences intersected with L_NFC(validation), using its own compact
  // wf + DoNotEmit alphabet so Phase 2's <visual> alphabet is not
  // fragmented by 108 DoNotEmit sequences (~15ms vs ~18s).
  let dneStatesVisited = 0;
  let hadSelfCancellingDne = false;
  let capped = false;
  if (activeDneEntries.length > 0) {
    const dneCps = [];
    const internalDne = new Set();
    const headSufsByCp = new Map();
    for (const e of activeDneEntries) {
      for (let i = 0; i < e.from.length; i++) {
        const c = e.from[i];
        dneCps.push(c);
        if (i > 0) internalDne.add(c);
      }
      if (e.from.length > 0) {
        const c0 = e.from[0];
        if (!headSufsByCp.has(c0)) headSufsByCp.set(c0, []);
        headSufsByCp.get(c0).push(
            `${e.from.slice(1).join(',')}=>${e.to.slice(1).join(',')}`);
      }
    }
    const vnSets = [];
    for (const it of ruleset.vn) {
      for (const nfa of [it.beforeNfa, it.matchNfa, it.afterRevNfa]) {
        if (!nfa) continue;
        for (const st of nfa.states) {
          if (st.match) vnSets.push(st.match.set);
        }
      }
    }
    const dneRoleMap = new Map();
    const roleIdBySig = new Map();
    let nextRoleId = 0x200000;
    for (const cp of new Set(dneCps)) {
      const sufs = headSufsByCp.get(cp);
      const allIdHead = !internalDne.has(cp) && sufs &&
          activeDneEntries.every(
              e => e.from[0] !== cp || (e.to.length >= 1 && e.to[0] === cp));
      if (!allIdHead) {
        dneRoleMap.set(cp, cp);
        continue;
      }
      let vnSig = '';
      for (let si = 0; si < vnSets.length; si++) {
        vnSig += setHas(vnSets[si], cp) ? '1' : '0';
      }
      const rSig = sufs.slice().sort().join('|') + '#' + vnSig;
      let rid = roleIdBySig.get(rSig);
      if (rid === undefined) {
        rid = nextRoleId++;
        roleIdBySig.set(rSig, rid);
      }
      dneRoleMap.set(cp, rid);
    }
    const dneAlpha = buildProverAlphabet(wfNfas, dneCps, dneRoleMap);
    const dneDfaWf = compileWfDfa(ruleset.wf, dneAlpha);
    if (dneDfaWf.capped) capped = true;
    if (dneDfaWf.startIdx < 0 && !dneDfaWf.capped) {
      const emptyOk =
          {stable: true, proven: true, counterexample: null, states: 0};
      _visualStabCache.set(ruleset, emptyOk);
      return emptyOk;
    }
    const dneStepNfc = buildNfcStepper(dneAlpha);

    const acNodes = [{next: new Map(), fail: 0, hit: false}];
    for (const e of activeDneEntries) {
      let cur = 0;
      for (const cp of e.from) {
        let nxt = acNodes[cur].next.get(cp);
        if (nxt === undefined) {
          nxt = acNodes.length;
          acNodes.push({next: new Map(), fail: 0, hit: false});
          acNodes[cur].next.set(cp, nxt);
        }
        cur = nxt;
      }
      acNodes[cur].hit = true;
    }
    const bfsFail = [];
    for (const [, child] of acNodes[0].next) {
      acNodes[child].fail = 0;
      bfsFail.push(child);
    }
    for (let qi = 0; qi < bfsFail.length; qi++) {
      const u = bfsFail[qi];
      for (const [cp, v] of acNodes[u].next) {
        let f = acNodes[u].fail;
        while (f > 0 && !acNodes[f].next.has(cp)) f = acNodes[f].fail;
        const nf = acNodes[f].next.get(cp) || 0;
        acNodes[v].fail = nf;
        if (acNodes[nf].hit) acNodes[v].hit = true;
        bfsFail.push(v);
      }
    }
    const acStep = acNodes.map((_, u) => {
      const row = new Int32Array(dneAlpha.length);
      for (let ai = 0; ai < dneAlpha.length; ai++) {
        const cp = dneAlpha[ai].cp;
        let f = u;
        while (f > 0 && !acNodes[f].next.has(cp)) f = acNodes[f].fail;
        const nxt = acNodes[f].next.get(cp) || 0;
        row[ai] = acNodes[nxt].hit ? -1 : nxt;
      }
      return row;
    });

    const acMod = acNodes.length + 2;
    const stMod = dneAlpha.length + 2;
    const dneSeen = new Set();
    const dneQueue = [];
    const buildDnePath = idx => {
      const rev = [];
      let curI = idx;
      while (curI > 0) {
        rev.push(dneQueue[curI].cp);
        curI = dneQueue[curI].parent;
      }
      rev.reverse();
      return rev;
    };
    const pushDne = (qWf, acSt, starter, cccRank, parent, cp) => {
      const k = (((qWf * acMod + (acSt + 1)) * stMod + starter) * 64) + cccRank;
      if (dneSeen.has(k)) return;
      dneSeen.add(k);
      dneQueue.push({qWf, acSt, starter, cccRank, parent, cp});
    };
    if (dneDfaWf.startIdx >= 0) pushDne(dneDfaWf.startIdx, 0, 0, 0, -1, -1);
    for (let h = 0; h < dneQueue.length; h++) {
      if (dneSeen.size >= MAX_PROVER_STEPS) {
        capped = true;
        break;
      }
      const cur = dneQueue[h];
      if (cur.acSt === -1 && dneDfaWf.states[cur.qWf].valid) {
        const s = fromCps(buildDnePath(h));
        if (nfc(s) === s && checkWellFormed(ruleset, s).valid) {
          const vRes = normalize(ruleset, s, 'visual');
          if (vRes.output !== s) {
            const f0 = vRes.fired.length ? vRes.fired[0] : null;
            const bad = {
              stable: false,
              proven: true,
              counterexample: s,
              after: vRes.output,
              ruleId: f0 ? f0.id : 'DoNotEmit.txt',
              ruleOrigin: f0 ? (f0.origin || null) : null,
              ruleOrd: f0 ? f0.ord : null,
              ruleLine: f0 ? f0.line : null,
              ruleMatch: f0 ? f0.match : null,
              states: dneSeen.size,
            };
            _visualStabCache.set(ruleset, bad);
            return bad;
          }
          hadSelfCancellingDne = true;
        }
      }
      for (let ai = 0; ai < dneAlpha.length; ai++) {
        const nfcSt = dneStepNfc(cur.starter, cur.cccRank, ai);
        if (!nfcSt) continue;
        const nWf = dneDfaWf.states[cur.qWf].next[ai];
        if (nWf < 0) continue;
        const nAc = cur.acSt === -1 ? -1 : acStep[cur.acSt][ai];
        pushDne(nWf, nAc, nfcSt.starter, nfcSt.cccRank, h, dneAlpha[ai].cp);
      }
    }
    dneStatesVisited = dneSeen.size;
    if (!ruleset.vn.length && !hadSelfCancellingDne) {
      const dneOk = {
        stable: true,
        proven: !capped,
        counterexample: null,
        states: dneStatesVisited
      };
      _visualStabCache.set(ruleset, dneOk);
      return dneOk;
    }
  }

  const fallbackDneRewrites = hadSelfCancellingDne ?
      activeDneEntries.map(e => {
        const mAst = e.from.length === 1 ?
            {k: 'lit', cp: e.from[0]} :
            {k: 'cat', items: e.from.map(cp => ({k: 'lit', cp}))};
        return {
          tag: 'replace',
          id: `DoNotEmit:${e.kind}`,
          beforeNfa: null,
          matchAst: mAst,
          matchNfa: buildNfa(mAst, false),
          afterRevNfa: null,
          toCps: toCps(nfc(e.rhsStr)),
          unshielded: true,
        };
      }) :
      [];

  const nfas = wfNfas.slice();
  const repCps = [];
  for (const it of fallbackDneRewrites) {
    nfas.push(it.matchNfa);
    if (it.toCps) repCps.push(...it.toCps);
  }
  for (const it of ruleset.vn) {
    if (it.beforeNfa) nfas.push(it.beforeNfa);
    if (it.matchNfa) nfas.push(it.matchNfa);
    if (it.afterRevNfa) nfas.push(it.afterRevNfa);
    if (it.toCps) repCps.push(...it.toCps);
  }
  const alpha = buildProverAlphabet(nfas, repCps, null);
  const dfaWf = compileWfDfa(ruleset.wf, alpha);
  if (dfaWf.capped) capped = true;
  if (dfaWf.startIdx < 0 && !dfaWf.capped) {
    const emptyOk = {
      stable: true,
      proven: !capped,
      counterexample: null,
      states: dneStatesVisited,
    };
    _visualStabCache.set(ruleset, emptyOk);
    return emptyOk;
  }
  if (dfaWf.startIdx < 0) {
    const cappedRes = {
      stable: true,
      proven: false,
      counterexample: null,
      states: dneStatesVisited,
    };
    _visualStabCache.set(ruleset, cappedRes);
    return cappedRes;
  }

  const stepNfc = buildNfcStepper(alpha);

  const keeps = ruleset.vn.filter(x => x.tag === 'keep');
  const rewrites =
      fallbackDneRewrites.concat(ruleset.vn.filter(x => x.tag === 'replace'));

  // Backward right-context & keep-completion DFAs from end-of-string, factored
  // per `(aIdx, keepIdxs)` signature so rules without `<keep>` overlap or
  // distinct `lookahead` NFAs explore tiny per-rule DFAs instead of a global
  // Cartesian product.
  const allAfterNfas = [];
  const afterByKey = new Map();
  const itemAfterIdx = new Map();
  for (const it of ruleset.vn) {
    if (!it.afterRevNfa) {
      itemAfterIdx.set(it, -1);
    } else {
      const ak = `${it.script || ''}\0${
          (it.low && it.low.lookahead) || (it.raw && it.raw.lookahead) || ''}`;
      let idx = ak !== '\0' ? afterByKey.get(ak) : undefined;
      if (idx === undefined) {
        idx = allAfterNfas.indexOf(it.afterRevNfa);
        if (idx < 0) {
          idx = allAfterNfas.length;
          allAfterNfas.push(it.afterRevNfa);
        }
        if (ak !== '\0') afterByKey.set(ak, idx);
      }
      itemAfterIdx.set(it, idx);
    }
  }

  const precompStepNfa = (nfa, withRestart) => {
    const S = nfa.states.length;
    const A = alpha.length;
    const epsMid = nfa.states.map((_, s) => epsClosure(nfa, [s], false, false));
    const restart = withRestart ? epsMid[nfa.start] : [];
    const bySA = new Array(S * A);
    for (let u = 0; u < S; u++) {
      const m = nfa.states[u].match;
      if (!m) continue;
      const dst = epsMid[m.to];
      for (let ai = 0; ai < A; ai++) {
        if (setHas(m.set, alpha[ai].cp)) bySA[u * A + ai] = dst;
      }
    }
    return (act, ai) => {
      if (!act.length && !restart.length) return [];
      const acc = restart.slice();
      for (let i = 0; i < act.length; i++) {
        const d = bySA[act[i] * A + ai];
        if (d) {
          for (let j = 0; j < d.length; j++) acc.push(d[j]);
        }
      }
      return canonNfaSet(acc);
    };
  };
  const stepAfterByIdx = allAfterNfas.map(nfa => precompStepNfa(nfa, true));
  const kEpsMid = keeps.map(
      k => k.matchNfa.states.map(
          (_, s) => epsClosure(k.matchNfa, [s], false, false)));
  const kAccMid = keeps.map(
      (k, ki) => kEpsMid[ki].map(cl => cl.includes(k.matchNfa.accept)));
  const kEndGood = keeps.map(k => {
    const good = [];
    for (let s = 0; s < k.matchNfa.states.length; s++) {
      if (hasAcceptWithEnd(
              k.matchNfa, epsClosure(k.matchNfa, [s], false, true), true))
        good.push(s);
    }
    return good;
  });

  const buildSubRDfa = (ruleAIdx, keepIdxs, includeAllAfters) => {
    const aSet = new Set();
    if (includeAllAfters) {
      for (let i = 0; i < allAfterNfas.length; i++) aSet.add(i);
    } else {
      if (ruleAIdx >= 0) aSet.add(ruleAIdx);
      for (const ki of keepIdxs) {
        const ka = itemAfterIdx.get(keeps[ki]);
        if (ka >= 0) aSet.add(ka);
      }
    }
    const neededAIdxs = Array.from(aSet).sort((a, b) => a - b);
    const posOfA = new Map(neededAIdxs.map((id, pos) => [id, pos]));
    const subAfterHolds = (targetAIdx, rSt) => {
      if (targetAIdx < 0) return true;
      const pos = posOfA.get(targetAIdx);
      return pos !== undefined &&
          rSt.afters[pos].includes(allAfterNfas[targetAIdx].accept);
    };
    const rKey = rSt => rSt.afters.map(a => a.join(',')).join('|') + '#' +
        rSt.keepBack.map(b => b.join(',')).join('|');
    const rInitObj = {
      afters: neededAIdxs.map(
          id => canonNfaSet(epsClosure(
              allAfterNfas[id], [allAfterNfas[id].start], false, true))),
      keepBack: [],
    };
    rInitObj.keepBack = keepIdxs.map(
        ki => subAfterHolds(itemAfterIdx.get(keeps[ki]), rInitObj) ?
            kEndGood[ki] :
            []);
    const rMap = new Map();
    const states = [];
    const internSubR = st => {
      const k = rKey(st);
      let idx = rMap.get(k);
      if (idx === undefined) {
        if (states.length >= MAX_PROVER_DFA_STATES) {
          capped = true;
          return 0;
        }
        idx = states.length;
        rMap.set(k, idx);
        states.push({st, prevBySym: new Int32Array(alpha.length).fill(-1)});
      }
      return idx;
    };
    const endIdx = internSubR(rInitObj);
    for (let ri = 0; ri < states.length; ri++) {
      const cur = states[ri].st;
      for (let ai = 0; ai < alpha.length; ai++) {
        const cp = alpha[ai].cp;
        const prevAfters = neededAIdxs.map(
            (id, pos) => stepAfterByIdx[id](cur.afters[pos], ai));
        const prevObj = {afters: prevAfters, keepBack: []};
        prevObj.keepBack = keepIdxs.map((ki, j) => {
          const k = keeps[ki];
          const nfa = k.matchNfa;
          const epsArr = kEpsMid[ki];
          const accArr = kAccMid[ki];
          const nextGood = new Set(cur.keepBack[j]);
          const holdsHere = subAfterHolds(itemAfterIdx.get(k), prevObj);
          const goodAtI = [];
          for (let s = 0; s < nfa.states.length; s++) {
            if (holdsHere && accArr[s]) {
              goodAtI.push(s);
              continue;
            }
            const cl = epsArr[s];
            for (let ci = 0; ci < cl.length; ci++) {
              const m = nfa.states[cl[ci]].match;
              if (m && setHas(m.set, cp) && nextGood.has(m.to)) {
                goodAtI.push(s);
                break;
              }
            }
          }
          return goodAtI;
        });
        states[ri].prevBySym[ai] = internSubR(prevObj);
      }
    }
    const fwdR = Array.from(
        {length: states.length},
        () => Array.from({length: alpha.length}, () => []));
    for (let rNext = 0; rNext < states.length; rNext++) {
      for (let ai = 0; ai < alpha.length; ai++) {
        fwdR[states[rNext].prevBySym[ai]][ai].push(rNext);
      }
    }
    return {states, endIdx, fwdR, keepIdxs, afterHolds: subAfterHolds};
  };

  const rDfaList = [];
  const rDfaByKey = new Map();
  const getRuleRDfaIdx = (aIdx, keepIdxs) => {
    const key = `${aIdx}|${keepIdxs.join(',')}`;
    let dIdx = rDfaByKey.get(key);
    if (dIdx === undefined) {
      dIdx = rDfaList.length;
      rDfaByKey.set(key, dIdx);
      rDfaList.push(buildSubRDfa(aIdx, keepIdxs, false));
    }
    return dIdx;
  };

  // Forward left-context & keep-prefix DFA.
  const allBeforeNfas = [];
  const beforeByKey = new Map();
  const itemBeforeIdx = new Map();
  for (const it of ruleset.vn) {
    if (!it.beforeNfa) {
      itemBeforeIdx.set(it, -1);
    } else {
      const bk = `${it.script || ''}\0${
          (it.low && it.low.lookbehind) || (it.raw && it.raw.lookbehind) ||
          ''}`;
      let idx = bk !== '\0' ? beforeByKey.get(bk) : undefined;
      if (idx === undefined) {
        idx = allBeforeNfas.indexOf(it.beforeNfa);
        if (idx < 0) {
          idx = allBeforeNfas.length;
          allBeforeNfas.push(it.beforeNfa);
        }
        if (bk !== '\0') beforeByKey.set(bk, idx);
      }
      itemBeforeIdx.set(it, idx);
    }
  }
  const beforeHolds = (bIdx, befores) =>
      bIdx < 0 || hasAcceptWithEnd(allBeforeNfas[bIdx], befores[bIdx], true);
  const lInitBefores = allBeforeNfas.map(
      nfa => canonNfaSet(epsClosure(nfa, [nfa.start], true, false)));
  const lInitKeeps = keeps.map(
      k =>
          (beforeHolds(itemBeforeIdx.get(k), lInitBefores) ?
               canonNfaSet(
                   epsClosure(k.matchNfa, [k.matchNfa.start], true, false)) :
               []));
  const lKey = st => st.b.map(x => x.join(',')).join('|') + '#' +
      st.kf.map(x => x.join(',')).join('|');
  const lMap = new Map();
  const lStates = [];
  function internL(st) {
    const k = lKey(st);
    let idx = lMap.get(k);
    if (idx === undefined) {
      if (lStates.length >= MAX_PROVER_DFA_STATES) {
        capped = true;
        return 0;
      }
      idx = lStates.length;
      lMap.set(k, idx);
      lStates.push({st, next: new Int32Array(alpha.length).fill(-1)});
    }
    return idx;
  }
  const stepBeforeByIdx = allBeforeNfas.map(nfa => precompStepNfa(nfa, true));
  const stepKeepByIdx = keeps.map(k => precompStepNfa(k.matchNfa, false));
  const lStartIdx = internL({b: lInitBefores, kf: lInitKeeps});
  for (let li = 0; li < lStates.length; li++) {
    const cur = lStates[li].st;
    for (let ai = 0; ai < alpha.length; ai++) {
      const nb =
          allBeforeNfas.map((_, idx) => stepBeforeByIdx[idx](cur.b[idx], ai));
      const nkf = keeps.map((k, ki) => {
        const stepped =
            cur.kf[ki].length ? stepKeepByIdx[ki](cur.kf[ki], ai) : [];
        if (beforeHolds(itemBeforeIdx.get(k), nb)) {
          return canonNfaSet(stepped.concat(kEpsMid[ki][k.matchNfa.start]));
        }
        return stepped;
      });
      lStates[li].next[ai] = internL({b: nb, kf: nkf});
    }
  }

  const kStepToByKSA = keeps.map(k => {
    const nfa = k.matchNfa;
    const A = alpha.length;
    const arr = new Int32Array(nfa.states.length * A).fill(-1);
    for (let u = 0; u < nfa.states.length; u++) {
      const m = nfa.states[u].match;
      if (!m) continue;
      for (let ai = 0; ai < A; ai++) {
        if (setHas(m.set, alpha[ai].cp)) arr[u * A + ai] = m.to;
      }
    }
    return arr;
  });
  const isShieldedForDfa = (rDfa, li, ai, rNext) => {
    const A = alpha.length;
    const kfList = lStates[li].st.kf;
    const kbList = rDfa.states[rNext].st.keepBack;
    for (let j = 0; j < rDfa.keepIdxs.length; j++) {
      const ki = rDfa.keepIdxs[j];
      const kf = kfList[ki];
      const kb = kbList[j];
      if (!kf.length || !kb.length) continue;
      const stepArr = kStepToByKSA[ki];
      for (let ui = 0; ui < kf.length; ui++) {
        const to = stepArr[kf[ui] * A + ai];
        if (to >= 0 && kb.includes(to)) return true;
      }
    }
    return false;
  };

  const keepCharSets = keeps.map(k => astChars(k.matchAst));
  const numBefores = allBeforeNfas.length;
  const lBeforeHolds = new Uint8Array(lStates.length * Math.max(1, numBefores));
  for (let li = 0; li < lStates.length; li++) {
    const bs = lStates[li].st.b;
    for (let bi = 0; bi < numBefores; bi++) {
      if (beforeHolds(bi, bs)) lBeforeHolds[li * numBefores + bi] = 1;
    }
  }

  const ruleInfos = rewrites.map(rule => {
    const mNfa = rule.matchNfa;
    const unshielded = Boolean(rule.unshielded);
    const aIdx = unshielded ? -1 : itemAfterIdx.get(rule);
    const accMid = mNfa.states.map(
        (_, s) => epsClosure(mNfa, [s], false, false).includes(mNfa.accept));
    const accEnd = mNfa.states.map(
        (_, s) => epsClosure(mNfa, [s], false, true).includes(mNfa.accept));
    const rChars = rule.matchAst ? astChars(rule.matchAst) : [];
    const keepIdxs = [];
    if (!unshielded && rChars.length > 0) {
      for (let ki = 0; ki < keeps.length; ki++) {
        if (Array.isArray(rule.keeps) && !rule.keeps.includes(keeps[ki]))
          continue;
        if (setIntersect(rChars, keepCharSets[ki]).length > 0)
          keepIdxs.push(ki);
      }
    }
    const usesKeep = keepIdxs.length > 0;
    const needsR =
        usesKeep || aIdx >= 0 || accEnd.some((v, s) => v !== accMid[s]);
    const dIdx = needsR ? getRuleRDfaIdx(aIdx, keepIdxs) : -1;
    const hasMatchEdge = s => Boolean(mNfa.states[s].match);
    const startAt0 =
        epsClosure(mNfa, [mNfa.start], true, false).filter(hasMatchEdge);
    const startMid =
        epsClosure(mNfa, [mNfa.start], false, false).filter(hasMatchEdge);
    const A = alpha.length;
    const stepToBySA = new Int32Array(mNfa.states.length * A).fill(-1);
    for (let s = 0; s < mNfa.states.length; s++) {
      const m = mNfa.states[s].match;
      if (!m) continue;
      for (let ai = 0; ai < A; ai++) {
        if (setHas(m.set, alpha[ai].cp)) stepToBySA[s * A + ai] = m.to;
      }
    }
    const buildStartTos = starts => alpha.map((_, ai) => {
      const tos = [];
      for (let si = 0; si < starts.length; si++) {
        const to = stepToBySA[starts[si] * A + ai];
        if (to >= 0 && !tos.includes(to)) tos.push(to);
      }
      return tos;
    });
    return {
      rule,
      unshielded,
      usesKeep,
      bIdx: unshielded ? -1 : itemBeforeIdx.get(rule),
      aIdx,
      needsR,
      dIdx,
      mNfa,
      rep: rule.toCps || [],
      startAt0,
      startMid,
      startTosAt0: buildStartTos(startAt0),
      startTosMid: buildStartTos(startMid),
      stepToBySA,
      nextMid: mNfa.states.map(
          (_, s) => epsClosure(mNfa, [s], false, false).filter(hasMatchEdge)),
      accMid,
      accEnd,
    };
  });

  // Single combined BFS across all <replace> rules, consuming the first symbol
  // of a rule's `match` directly on `0 -> 1 / 2` transitions (avoiding eager
  // `rStart x uStart` cross-products on non-matching symbols) and
  // reconstructing witness paths lazily via parent pointers.
  const seenByHi = new Map();
  let seenCount = 0;
  const lMod = lStates.length + 2;
  const dMod = rDfaList.length + 2;
  let maxRLen = 2;
  for (let i = 0; i < rDfaList.length; i++) {
    if (rDfaList[i].states.length + 2 > maxRLen) {
      maxRLen = rDfaList[i].states.length + 2;
    }
  }
  const rkMod = ruleInfos.length + 2;
  let maxULen = 2;
  let maxEqLen = 2;
  for (let i = 0; i < ruleInfos.length; i++) {
    if (ruleInfos[i].mNfa.states.length + 2 > maxULen) {
      maxULen = ruleInfos[i].mNfa.states.length + 2;
    }
    if (ruleInfos[i].rep.length + 3 > maxEqLen) {
      maxEqLen = ruleInfos[i].rep.length + 3;
    }
  }
  const stMod2 = alpha.length + 2;
  const queue = [];
  const pushCpRev = (arr, val) => {
    if (Array.isArray(val)) {
      for (let k = val.length - 1; k >= 0; k--) arr.push(val[k]);
    } else if (val >= 0) {
      arr.push(val);
    }
  };
  const buildPath = (parentIdx, lastCp) => {
    const rev = [];
    if (lastCp !== null && lastCp !== -1) pushCpRev(rev, lastCp);
    let idx = parentIdx;
    while (idx > 0) {
      pushCpRev(rev, queue[idx].cp);
      idx = queue[idx].parent;
    }
    rev.reverse();
    return rev;
  };
  const push =
      (qWf, li, dIdx, ri, mode, rIdx, u, eqIdx, starter, cccRank, parent,
       cp) => {
        const pLi = mode === 0 ?
            li :
            (mode === 1 && ruleInfos[rIdx].usesKeep ? li : -1);
        const pD = mode === 0 ? -1 : dIdx;
        const pRi = mode === 0 ? -1 : ri;
        const kHi = (((qWf * lMod + (pLi + 1)) * dMod + (pD + 1)) * maxRLen) +
            (pRi + 1);
        const kLo =
            (((((mode * rkMod + (rIdx + 1)) * maxULen + (u + 1)) * maxEqLen +
               (eqIdx + 1)) *
              stMod2) +
             starter) *
                64 +
            cccRank;
        let sub = seenByHi.get(kHi);
        if (!sub) {
          sub = new Set();
          seenByHi.set(kHi, sub);
        } else if (sub.has(kLo)) {
          return;
        }
        sub.add(kLo);
        seenCount++;
        queue.push({
          qWf,
          li: pLi,
          dIdx: pD,
          ri: pRi,
          mode,
          rIdx,
          u,
          eqIdx,
          starter,
          cccRank,
          parent,
          cp,
        });
      };
  push(dfaWf.startIdx, lStartIdx, -1, -1, 0, -1, -1, 0, 0, 0, -1, -1);
  let hadCancellingRewrite = false;

  const tryCheckCandidate = (cps, fallbackRule) => {
    const s = fromCps(cps);
    if (nfc(s) === s && checkWellFormed(ruleset, s).valid) {
      const vRes = normalize(ruleset, s, 'visual');
      if (vRes.output !== s) {
        const f0 = vRes.fired.length ? vRes.fired[0] : fallbackRule;
        const bad = {
          stable: false,
          proven: true,
          counterexample: s,
          after: vRes.output,
          ruleId: f0 ? f0.id : null,
          ruleOrigin: f0 ? (f0.origin || null) : null,
          ruleOrd: f0 ? f0.ord : null,
          ruleLine: f0 ? f0.line : null,
          ruleMatch: f0 ? (f0.match || (f0.raw && f0.raw.match)) : null,
          states: seenCount,
        };
        _visualStabCache.set(ruleset, bad);
        return bad;
      }
      hadCancellingRewrite = true;
    }
    return null;
  };

  const expand = (st, ai, subCp, isAt0, isLast, nWf, addFn, checkHitFn) => {
    if (st.mode === 0) {
      const nL = lStates[st.li].next[ai];
      addFn(nL, -1, -1, 0, -1, -1, 0);
      for (let rk = 0; rk < ruleInfos.length; rk++) {
        const riObj = ruleInfos[rk];
        const startTos = isAt0 ? riObj.startTosAt0[ai] : riObj.startTosMid[ai];
        if (!startTos.length) continue;
        if (riObj.bIdx >= 0 && !lBeforeHolds[st.li * numBefores + riObj.bIdx]) {
          continue;
        }
        const rDfa = riObj.needsR ? rDfaList[riObj.dIdx] : null;
        const rCount = rDfa ? rDfa.states.length : 1;
        const rep = riObj.rep;
        const nextEq = (rep.length > 0 && subCp === rep[0]) ? 1 : -1;
        const isIdenticalToRep = (nextEq === rep.length);
        const nextLi = riObj.usesKeep ? nL : -1;
        for (let si = 0; si < startTos.length; si++) {
          const mTo = startTos[si];
          const reachesAccMid = riObj.accMid[mTo];
          const nextUs = riObj.nextMid[mTo];
          for (let rx = 0; rx < rCount; rx++) {
            const rNext = rDfa ? rx : -1;
            if (rNext >= 0 && riObj.usesKeep &&
                isShieldedForDfa(rDfa, st.li, ai, rNext))
              continue;
            for (let ui = 0; ui < nextUs.length; ui++) {
              addFn(nextLi, riObj.dIdx, rNext, 1, rk, nextUs[ui], nextEq);
            }
            const atEnd = isLast && (rNext < 0 || rNext === rDfa.endIdx);
            const reachesAccEnd = atEnd && riObj.accEnd[mTo];
            if (!isIdenticalToRep && (reachesAccMid || reachesAccEnd) &&
                (rNext < 0 ||
                 rDfa.afterHolds(riObj.aIdx, rDfa.states[rNext].st))) {
              if (isLast && atEnd && dfaWf.states[nWf].valid) {
                const hit = checkHitFn(riObj.rule);
                if (hit) return hit;
              }
              if (reachesAccMid) {
                addFn(-1, riObj.dIdx, rNext, 2, -1, -1, 0);
              }
            }
          }
        }
      }
    } else if (st.mode === 1) {
      const riObj = ruleInfos[st.rIdx];
      const mTo = riObj.stepToBySA[st.u * alpha.length + ai];
      if (mTo >= 0) {
        const stRDfa = st.dIdx >= 0 ? rDfaList[st.dIdx] : null;
        const rNextList = st.ri < 0 ? [-1] : stRDfa.fwdR[st.ri][ai];
        if (rNextList.length > 0) {
          const nL = riObj.usesKeep ? lStates[st.li].next[ai] : -1;
          const rep = riObj.rep;
          const nextEq = (st.eqIdx >= 0 && st.eqIdx < rep.length &&
                          subCp === rep[st.eqIdx]) ?
              st.eqIdx + 1 :
              -1;
          const reachesAccMid = riObj.accMid[mTo];
          const isIdenticalToRep = (nextEq === rep.length);
          const nextUs = riObj.nextMid[mTo];
          for (const rNext of rNextList) {
            if (rNext >= 0 && riObj.usesKeep &&
                isShieldedForDfa(stRDfa, st.li, ai, rNext))
              continue;
            for (let ui = 0; ui < nextUs.length; ui++) {
              addFn(nL, st.dIdx, rNext, 1, st.rIdx, nextUs[ui], nextEq);
            }
            const atEnd = isLast && (rNext < 0 || rNext === stRDfa.endIdx);
            const reachesAccEnd = atEnd && riObj.accEnd[mTo];
            if (!isIdenticalToRep && (reachesAccMid || reachesAccEnd) &&
                (rNext < 0 ||
                 stRDfa.afterHolds(riObj.aIdx, stRDfa.states[rNext].st))) {
              if (isLast && atEnd && dfaWf.states[nWf].valid) {
                const hit = checkHitFn(riObj.rule);
                if (hit) return hit;
              }
              if (reachesAccMid) {
                addFn(-1, st.dIdx, rNext, 2, -1, -1, 0);
              }
            }
          }
        }
      }
    } else {
      const stRDfa = st.dIdx >= 0 ? rDfaList[st.dIdx] : null;
      const rNextList = st.ri < 0 ? [-1] : stRDfa.fwdR[st.ri][ai];
      for (const rNext of rNextList) {
        addFn(-1, st.dIdx, rNext, 2, -1, -1, 0);
      }
    }
    return null;
  };

  let head = 0;
  while (head < queue.length) {
    if (seenCount >= MAX_PROVER_STEPS) {
      capped = true;
      break;
    }
    const curIdx = head++;
    const cur = queue[curIdx];
    const curRDfa = cur.dIdx >= 0 ? rDfaList[cur.dIdx] : null;
    if ((cur.ri === -1 || (curRDfa && cur.ri === curRDfa.endIdx)) &&
        cur.mode === 2 && dfaWf.states[cur.qWf].valid) {
      const hit = tryCheckCandidate(buildPath(curIdx, -1), null);
      if (hit) return hit;
    }
    for (let ai = 0; ai < alpha.length; ai++) {
      const sym = alpha[ai];
      const nfcSt = stepNfc(cur.starter, cur.cccRank, ai);
      if (!nfcSt) continue;
      const nWf = dfaWf.states[cur.qWf].next[ai];
      if (nWf < 0) continue;
      const hit = expand(
          cur, ai, sym.cp, curIdx === 0, true,
          nWf, (fLi, fDIdx, fRi, fMode, fRIdx, fU, fEq) => {
            push(
                nWf, fLi, fDIdx, fRi, fMode, fRIdx, fU, fEq, nfcSt.starter,
                nfcSt.cccRank, curIdx, sym.cp);
          }, rule => tryCheckCandidate(buildPath(curIdx, sym.cp), rule));
      if (hit) return hit;
    }
  }

  // Refinement pass when a candidate witness fired a rewrite that was cancelled
  // or preempted by another rule/match on that specific string: track per-rule
  // `rIdx` and downstream `matchNfa` states so non-cancelling siblings are
  // never shadowed in `mode = 2`.
  let refineStates = 0;
  if (hadCancellingRewrite || hadSelfCancellingDne) {
    const fullRDfa =
        buildSubRDfa(-1, keeps.map((_, ki) => ki), /*includeAllAfters=*/ true);
    const rStates = fullRDfa.states;
    const rEndIdx = fullRDfa.endIdx;
    const fwdR = fullRDfa.fwdR;
    const afterHoldsAt = fullRDfa.afterHolds;
    const isShielded = (li, ai, rNext) =>
        isShieldedForDfa(fullRDfa, li, ai, rNext);
    const mInit = ruleInfos.map(
        ri => canonNfaSet(epsClosure(ri.mNfa, [ri.mNfa.start], true, false)));
    const stepAllMatches = (curM, cp) => ruleInfos.map(
        (ri, idx) => canonNfaSet(
            stepNfa(ri.mNfa, curM[idx], cp, false, false, ri.mNfa.start)));
    const mKey = mArr => mArr.map(a => a.join('.')).join(';');

    const refCounts = new Map();
    let refVisited = 0;
    const refQ = [];
    const pushRef =
        (qWf, li, ri, mode, rIdx, u, eqIdx, mArr, starter, cccRank, path) => {
          const pLi = mode === 2 ? -1 : li;
          const pRi = mode === 0 ? -1 : ri;
          const mk = mode === 2 ? mKey(mArr) : '';
          const k = `${qWf},${pLi},${pRi},${mode},${rIdx},${u},${eqIdx},${mk},${
              starter},${cccRank}`;
          const prevCnt = refCounts.get(k) || 0;
          if (prevCnt >= 8) { capped = true; return; }
          refCounts.set(k, prevCnt + 1);
          refVisited++;
          refQ.push({
            qWf,
            li: pLi,
            ri: pRi,
            mode,
            rIdx,
            u,
            eqIdx,
            mArr,
            starter,
            cccRank,
            path
          });
        };
    pushRef(dfaWf.startIdx, lStartIdx, -1, 0, -1, -1, 0, mInit, 0, 0, []);
    for (let rk = 0; rk < ruleInfos.length; rk++) {
      if (beforeHolds(ruleInfos[rk].bIdx, lInitBefores)) {
        for (let r0 = 0; r0 < rStates.length; r0++) {
          for (const u0 of ruleInfos[rk].startAt0) {
            pushRef(
                dfaWf.startIdx, lStartIdx, r0, 1, rk, u0, 0, mInit, 0, 0, []);
          }
        }
      }
    }
    for (let rh = 0; rh < refQ.length && refVisited <= 100000; rh++) {
      const cur = refQ[rh];
      if (cur.ri === rEndIdx && cur.mode === 2 && dfaWf.states[cur.qWf].valid) {
        const s = fromCps(cur.path);
        if (nfc(s) === s && checkWellFormed(ruleset, s).valid) {
          const vRes = normalize(ruleset, s, 'visual');
          if (vRes.output !== s) {
            const f0 = vRes.fired.length ? vRes.fired[0] : null;
            const bad = {
              stable: false,
              proven: true,
              counterexample: s,
              after: vRes.output,
              ruleId: f0 ? f0.id : null,
              ruleOrigin: f0 ? (f0.origin || null) : null,
              ruleOrd: f0 ? f0.ord : null,
              ruleLine: f0 ? f0.line : null,
              ruleMatch: f0 ? f0.match : null,
              states: dneStatesVisited + seenCount + refVisited,
            };
            _visualStabCache.set(ruleset, bad);
            return bad;
          }
        }
      }
      for (let ai = 0; ai < alpha.length; ai++) {
        const sym = alpha[ai];
        const nfcSt = stepNfc(cur.starter, cur.cccRank, ai);
        if (!nfcSt) continue;
        const nWf = dfaWf.states[cur.qWf].next[ai];
        if (nWf < 0) continue;
        const nextM =
            cur.mode === 1 ? cur.mArr : stepAllMatches(cur.mArr, sym.cp);
        const nextPath = cur.path.concat([sym.cp]);
        if (cur.mode === 0) {
          const nL = lStates[cur.li].next[ai];
          pushRef(
              nWf, nL, -1, 0, -1, -1, 0, nextM, nfcSt.starter, nfcSt.cccRank,
              nextPath);
          for (let rk = 0; rk < ruleInfos.length; rk++) {
            if (beforeHolds(ruleInfos[rk].bIdx, lStates[nL].st.b)) {
              for (let rStart = 0; rStart < rStates.length; rStart++) {
                for (const uStart of ruleInfos[rk].startMid) {
                  pushRef(
                      nWf, nL, rStart, 1, rk, uStart, 0, nextM, nfcSt.starter,
                      nfcSt.cccRank, nextPath);
                }
              }
            }
          }
          continue;
        }
        if (cur.mode === 2) {
          for (const rNext of fwdR[cur.ri][ai]) {
            pushRef(
                nWf, -1, rNext, 2, cur.rIdx, -1, 0, nextM, nfcSt.starter,
                nfcSt.cccRank, nextPath);
          }
          continue;
        }
        const nL = lStates[cur.li].next[ai];
        const rNextList = fwdR[cur.ri][ai];
        if (!rNextList.length) continue;
        for (const rNext of rNextList) {
          if (cur.mode === 1) {
            const riObj = ruleInfos[cur.rIdx];
            if (!riObj.unshielded && isShielded(cur.li, ai, rNext)) continue;
            const m = riObj.mNfa.states[cur.u].match;
            if (!m || !setHas(m.set, sym.cp)) continue;
            const rep = riObj.rep;
            const nextEq = (cur.eqIdx >= 0 && cur.eqIdx < rep.length &&
                            sym.cp === rep[cur.eqIdx]) ?
                cur.eqIdx + 1 :
                -1;
            for (const uNext of riObj.nextMid[m.to]) {
              pushRef(
                  nWf, nL, rNext, 1, cur.rIdx, uNext, nextEq, cur.mArr,
                  nfcSt.starter, nfcSt.cccRank, nextPath);
            }
            const reachesAccMid = riObj.accMid[m.to];
            const reachesAccEnd = (rNext === rEndIdx) && riObj.accEnd[m.to];
            const isIdenticalToRep = (nextEq === rep.length);
            if (!isIdenticalToRep && (reachesAccMid || reachesAccEnd) &&
                afterHoldsAt(riObj.aIdx, rStates[rNext].st)) {
              if (rNext === rEndIdx && dfaWf.states[nWf].valid) {
                const s = fromCps(nextPath);
                if (nfc(s) === s && checkWellFormed(ruleset, s).valid) {
                  const vRes = normalize(ruleset, s, 'visual');
                  if (vRes.output !== s) {
                    const f0 = vRes.fired.length ? vRes.fired[0] : riObj.rule;
                    const bad = {
                      stable: false,
                      proven: true,
                      counterexample: s,
                      after: vRes.output,
                      ruleId: f0 ? f0.id : null,
                      ruleOrigin: f0 ? (f0.origin || null) : null,
                      ruleOrd: f0 ? f0.ord : null,
                      ruleLine: f0 ? f0.line : null,
                      ruleMatch: f0 ? (f0.match || (f0.raw && f0.raw.match)) :
                                      null,
                      states: dneStatesVisited + seenCount + refVisited,
                    };
                    _visualStabCache.set(ruleset, bad);
                    return bad;
                  }
                }
              }
              if (reachesAccMid) {
                let repM = cur.mArr;
                for (const rcp of rep) repM = stepAllMatches(repM, rcp);
                pushRef(
                    nWf, nL, rNext, 2, cur.rIdx, -1, 0, repM, nfcSt.starter,
                    nfcSt.cccRank, nextPath);
              }
            }
          } else {
            pushRef(
                nWf, nL, rNext, 2, cur.rIdx, -1, 0, nextM, nfcSt.starter,
                nfcSt.cccRank, nextPath);
          }
        }
      }
    }
    if (refVisited >= 100000 && refQ.length > 100000) capped = true;
    refineStates = refVisited;
  }

  const okRes = {
    stable: true,
    proven: !(capped || hadCancellingRewrite || hadSelfCancellingDne),
    counterexample: null,
    states: dneStatesVisited + seenCount + refineStates,
  };
  _visualStabCache.set(ruleset, okRes);
  return okRes;
}

/**
 * Deterministic idempotence & NFC checker (`mulberry32` PRNG + `WeakMap`
 * cache) — checks `T(T(S)) == T(S)` and `NFC(T(S)) == T(S)` without
 * non-deterministic `Math.random()`.
 * @param {*} ruleset
 * @param {*} profile
 * @param {*} count
 * @return {*}
 */
function fuzzIdempotence(ruleset, profile, count) {
  const prof = canonicalProfile(profile || 'visual');
  if (!PROFILE_BLOCKS[prof]) {
    throw new Error(
        `Unknown profile "${
            profile}" (expected visual, reading, matching, or skeleton)`);
  }
  if (!ruleset) {
    return {
      idempotent: true,
      orthIdempotent: true,
      failures: [],
      dneExposures: [],
      tested: 0,
    };
  }
  const n =
      count === undefined ? 500 : Math.max(0, Math.floor(Number(count) || 0));
  let byKey = _fuzzCache.get(ruleset);
  if (!byKey) {
    byKey = new Map();
    _fuzzCache.set(ruleset, byKey);
  }
  const cacheKey = `${prof}:${n}`;
  if (byKey.has(cacheKey)) return byKey.get(cacheKey);

  const hardFailures = [];
  const dneExposures = [];
  const pool = new Set();
  const hot = new Set();
  if (ruleset.classes) {
    for (const [, set] of ruleset.classes) {
      if (setSize(set) > 2000) continue;
      for (const [lo, hi] of set) {
        for (let c = lo; c <= hi; c++) pool.add(c);
      }
    }
  }
  // Draw half of each sample's positions from code points referenced by the
  // profile's own rules (e.g. VIRAMA), so the fuzzer can exercise every rule.
  for (const bKey of (PROFILE_BLOCKS[prof] || [])) {
    for (const item of ruleset[bKey]) {
      for (const ast of [item.beforeAst, item.matchAst, item.afterAst]) {
        if (!ast) continue;
        walkAst(ast, n => {
          if (n.k === 'lit') {
            pool.add(n.cp);
            hot.add(n.cp);
          } else if (n.k === 'set') {
            const sz = setSize(n.set);
            if (sz <= 8) {
              for (const [lo, hi] of n.set) {
                for (let c = lo; c <= hi; c++) {
                  pool.add(c);
                  hot.add(c);
                }
              }
            } else {
              if (sz <= 2000) {
                for (const [lo, hi] of n.set) {
                  for (let c = lo; c <= hi; c++) pool.add(c);
                  hot.add(lo);
                  hot.add(hi);
                }
              } else {
                for (const [lo, hi] of n.set) {
                  pool.add(lo);
                  pool.add(hi);
                  hot.add(lo);
                  hot.add(hi);
                }
              }
            }
          }
        });
      }
      if (item.toCps) {
        for (const c of item.toCps) pool.add(c);
      }
    }
  }
  if (ruleset.doNotEmit && ruleset.doNotEmit.entries) {
    const seedHotFromDne = hot.size === 0;
    for (const e of ruleset.doNotEmit.entries) {
      for (const c of e.from) {
        pool.add(c);
        if (seedHotFromDne) hot.add(c);
      }
      for (const c of e.to) pool.add(c);
    }
  }
  const allCps = Array.from(pool).sort((a, b) => a - b);
  const hotCps = Array.from(hot).sort((a, b) => a - b);
  if (allCps.length === 0) {
    const emptyRes = {
      idempotent: true,
      orthIdempotent: true,
      failures: [],
      dneExposures: [],
      tested: 0,
    };
    byKey.set(cacheKey, emptyRes);
    return emptyRes;
  }

  const nextRand = createPrng();

  const orthOpts = {skipDoNotEmit: true};

  // Deterministic cascade seeds: test every rule's contextual samples,
  // post-replacement splice candidates (`before + to + after`), known
  // multi-mark edge cases (`ग्॒ा॒`), and each `DoNotEmit` sequence
  // (stacked and split by `ZWSP`/`ZWNJ`/`ZWJ`) before PRNG sampling.
  const seedInputs = [];
  const seenSeeds = new Set();
  const pushSeed = (s, maxLimit = 16384) => {
    if (s && !seenSeeds.has(s) && seedInputs.length < maxLimit) {
      seenSeeds.add(s);
      seedInputs.push(s);
    }
  };
  const pushRuleSeed = s => pushSeed(s, 1024);
  if (ruleset.script === 'Deva' || pool.has(0x0917) || pool.has(0x097B)) {
    pushSeed('\u0917\u094D\u0952\u093E\u0952');
    pushSeed('\u0921\u094D\u0952\u093E\u0952');
    pushSeed('\u092C\u094D\u0952\u093E\u0952');
    pushSeed('\u0930\u094D\u200B\u0907\u0901');
  }
  for (const bKey of (PROFILE_BLOCKS[prof] || [])) {
    for (const item of ruleset[bKey]) {
      if (!item.matchAst) continue;
      const parts =
          [item.beforeAst, item.matchAst, item.afterAst].filter(Boolean);
      const fullAst = parts.length === 1 ? parts[0] : {k: 'cat', items: parts};
      for (const s of generatePatternSamples(fullAst, 4)) pushRuleSeed(s);
      if (item.tag === 'replace' && item.toCps && item.toCps.length > 0) {
        const toLits = item.toCps.map(cp => ({k: 'lit', cp}));
        const rhsAst =
            toLits.length === 1 ? toLits[0] : {k: 'cat', items: toLits};
        const postParts =
            [item.beforeAst, rhsAst, item.afterAst].filter(Boolean);
        const postAst = postParts.length === 1 ? postParts[0] :
                                                 {k: 'cat', items: postParts};
        for (const s of generatePatternSamples(postAst, 4)) pushRuleSeed(s);
      }
    }
  }
  if (ruleset.doNotEmit && ruleset.doNotEmit.entries) {
    const invisibles = [0x200B, 0x200C, 0x200D];
    for (const e of ruleset.doNotEmit.entries) {
      pushSeed(e.lhsStr);
      if (e.suffixStr) {
        pushSeed(e.lhsStr + e.suffixStr + e.suffixStr);
      }
      if (e.from.length >= 2) {
        for (let pos = 1; pos < e.from.length; pos++) {
          const pre = e.from.slice(0, pos);
          const suf = e.from.slice(pos);
          for (const inv of invisibles) {
            const splitStr = fromCps(pre.concat([inv], suf));
            pushSeed(splitStr);
            if (ruleset.script === 'Deva') pushSeed(splitStr + '\u092A');
          }
        }
      }
    }
  }

  let tested = 0;
  const totalIters = seedInputs.length + n;
  for (let i = 0; i < totalIters && hardFailures.length < 10; i++) {
    let input;
    if (i < seedInputs.length) {
      input = seedInputs[i];
    } else {
      const len = 1 + Math.floor(nextRand() * 6);
      const cps = [];
      for (let j = 0; j < len; j++) {
        const src = hotCps.length && nextRand() < 0.5 ? hotCps : allCps;
        cps.push(src[Math.floor(nextRand() * src.length)]);
      }
      input = fromCps(cps);
    }
    tested++;

    {
      const r1 = normalize(ruleset, input, prof);
      const r2 = normalize(ruleset, r1.output, prof);

      const o2 = normalize(ruleset, r1.output, prof, orthOpts);
      const o1 = normalize(ruleset, input, prof, orthOpts);
      const o1b = normalize(ruleset, o1.output, prof, orthOpts);

      if (o2.output !== r1.output) {
        hardFailures.push({
          input,
          firstPass: r1.output,
          secondPass: o2.output,
          kind: 'idempotence',
        });
      } else if (o1b.output !== o1.output) {
        hardFailures.push({
          input,
          firstPass: o1.output,
          secondPass: o1b.output,
          kind: 'idempotence',
        });
      } else if (r2.output !== r1.output) {
        hardFailures.push({
          input,
          firstPass: r1.output,
          secondPass: r2.output,
          kind: 'idempotence',
        });
      }

      const nfcOut = nfc(r1.output);
      if (nfcOut !== r1.output && hardFailures.length < 10) {
        hardFailures.push({
          input,
          firstPass: r1.output,
          secondPass: nfcOut,
          kind: 'nfc-stability',
        });
      }
    }
  }
  const failures = hardFailures;
  const res = {
    idempotent: failures.length === 0,
    orthIdempotent: hardFailures.length === 0,
    failures,
    dneExposures,
    tested,
  };
  byKey.set(cacheKey, res);
  return res;
}

/**
 * Checks whether `ast` can match at least one NFC-normalized string (`nfc(w)
 * === w`). Returns `{ok: true}` or `{ok: false, sample, nfcSample}` when every
 * matching string is canonically non-NFC (making the pattern unreachable under
 * NFC).
 * @param {*} ast
 * @return {*}
 */
function checkAstMatchesSomeNfcString(ast) {
  if (!ast) return {ok: true};
  const samples = generatePatternSamples(ast, 24);
  for (const s of samples) {
    if (nfc(s) === s) return {ok: true};
  }
  // Exact NFA x NFC-stepper product BFS over an NFC-partitioned alphabet
  // (no fixed length cap; handles patterns of arbitrary length and full set
  // ranges).
  const nfa = buildNfa(ast, false);
  const alpha = buildProverAlphabet([nfa], [], null);
  if (alpha.length === 0) return {ok: true};
  const stepNfc = buildNfcStepper(alpha);
  const queue = [];
  const seen = new Set();
  for (const atStart of [true, false]) {
    const init = canonNfaSet(epsClosure(nfa, [nfa.start], atStart, false));
    if (init.length) {
      if (init.includes(nfa.accept) || hasAcceptWithEnd(nfa, init, true)) {
        return {ok: true};
      }
      const key = `${init.join(',')}|0|0`;
      if (!seen.has(key)) {
        seen.add(key);
        queue.push({states: init, starter: 0, cccRank: 0, cps: []});
      }
    }
  }
  let head = 0;
  while (head < queue.length && seen.size < MAX_PROVER_DFA_STATES) {
    const cur = queue[head++];
    for (let ai = 0; ai < alpha.length; ai++) {
      const nfcSt = stepNfc(cur.starter, cur.cccRank, ai);
      if (!nfcSt) continue;
      const cp = alpha[ai].cp;
      const ns = canonNfaSet(stepNfa(nfa, cur.states, cp, false, false));
      if (!ns.length) continue;
      const nextCps = cur.cps.concat([cp]);
      if (ns.includes(nfa.accept) || hasAcceptWithEnd(nfa, ns, true)) {
        const cand = fromCps(nextCps);
        if (nfc(cand) === cand) return {ok: true};
      }
      const key = `${ns.join(',')}|${nfcSt.starter}|${nfcSt.cccRank}`;
      if (!seen.has(key)) {
        seen.add(key);
        queue.push({
          states: ns,
          starter: nfcSt.starter,
          cccRank: nfcSt.cccRank,
          cps: nextCps,
        });
      }
    }
  }
  if (seen.size >= MAX_PROVER_DFA_STATES) return {ok: true};
  let witness = samples[0] || '';
  if (!witness) {
    const rawQ = [];
    const rawSeen = new Set();
    for (const atStart of [true, false]) {
      const init = canonNfaSet(epsClosure(nfa, [nfa.start], atStart, false));
      if (init.length) {
        const k = init.join(',');
        if (!rawSeen.has(k)) {
          rawSeen.add(k);
          rawQ.push({states: init, cps: []});
        }
      }
    }
    for (let rh = 0; rh < rawQ.length && rawSeen.size < 4096; rh++) {
      const cur = rawQ[rh];
      for (let ai = 0; ai < alpha.length; ai++) {
        const cp = alpha[ai].cp;
        const ns = canonNfaSet(stepNfa(nfa, cur.states, cp, false, false));
        if (!ns.length) continue;
        const nextCps = cur.cps.concat([cp]);
        if (ns.includes(nfa.accept) || hasAcceptWithEnd(nfa, ns, true)) {
          witness = fromCps(nextCps);
          rh = rawQ.length;
          break;
        }
        const k = ns.join(',');
        if (!rawSeen.has(k)) {
          rawSeen.add(k);
          rawQ.push({states: ns, cps: nextCps});
        }
      }
    }
  }
  if (!witness) return {ok: true};
  return {ok: false, sample: witness, nfcSample: nfc(witness)};
}

/**
 * Static correctness analyzer over compiled rulesets:
 *   1. Empty `<set>` (`0` characters) & vacuous `<set>` difference (`A - B`
 * where `B` is disjoint from `A` or subtracts characters outside `A`)
 *   2. Unreachable non-NFC patterns (e.g. `NA NUKTA`
 * when NFC composes `न + ◌़ → ऩ [NNNA]`)
 *   3. Vacuous `<keep>` (does not overlap any `<replace>` in context)
 *   4. No-op `<replace>` (`KHA → KHA`), `<keep>`-shielded `<replace>`, and
 * duplicate `<replace>`
 *   5. Semantically equivalent / duplicate `<reject>` rules (exact DFA
 * equivalence over `Σ* · match · Σ*`) Returns `{warnings: [{kind, id, tag,
 * origin, block, message}]}`.
 * @param {*} ruleset
 * @return {*}
 */
function analyzeDeadRules(ruleset) {
  if (!ruleset) return {warnings: []};
  const warnings = [];
  const originOfItem = it =>
      (it && it._rec && it._rec.src && it._rec.src.label) ||
      (it && it.origin) || '';

  const knownBlockSpans = [
    [0x0870, 0x089F],
    [0x08A0, 0x08FF],
    [0xFE70, 0xFEFF],
    [0x10E60, 0x10E7F],
    [0x10EC0, 0x10EFF],
    [0x1EE00, 0x1EEFF],
  ];
  for (const sm of SCRIPT_META) {
    if (!sm.range) continue;
    for (const [bLo, bHi] of sm.range) {
      if (bHi - bLo >= 31) knownBlockSpans.push([bLo, bHi]);
    }
  }
  const isFullBlockRange = (lo, hi) => {
    const candidates = [];
    if ((lo & ~0x7F) === (hi & ~0x7F)) {
      const bLo = lo & ~0x7F;
      candidates.push([bLo, bLo | 0x7F]);
    }
    for (const [bLo, bHi] of knownBlockSpans) {
      if (bLo <= lo && hi <= bHi) candidates.push([bLo, bHi]);
    }
    for (const [bLo, bHi] of candidates) {
      let eLo = lo;
      while (eLo > bLo && /\p{Cn}/u.test(chr(eLo - 1))) eLo--;
      let eHi = hi;
      while (eHi < bHi && /\p{Cn}/u.test(chr(eHi + 1))) eHi++;
      if (eLo === bLo && eHi === bHi) return true;
    }
    return false;
  };

  const inspectBracketRanges = (bSet, sc, checkNfc, meta) => {
    if (!bSet || !bSet.length) return;
    for (const [lo, hi] of bSet) {
      if (lo < hi && hi - lo <= 512 && !isFullBlockRange(lo, hi)) {
        let firstCn = -1;
        let cnCount = 0;
        for (let c = lo; c <= hi; c++) {
          if (/\p{Cn}/u.test(chr(c))) {
            if (firstCn < 0) firstCn = c;
            cnCount++;
          }
        }
        if (cnCount > 0) {
          warnings.push({
            kind: 'unassigned-range-cp',
            id: meta.id,
            ord: meta.ord,
            line: meta.line,
            tag: meta.tag,
            origin: meta.origin,
            block: meta.block,
            message: `${meta.label}: range [U+${hex4(lo)} - U+${
                hex4(hi)}] spans ${cnCount} unassigned Unicode code point${
                cnCount === 1 ? '' : 's'} (e.g. U+${hex4(firstCn)})`,
          });
          break;
        }
      }
    }
    if (checkNfc) {
      for (const [lo, hi] of bSet) {
        if (hi - lo > 512 || (lo < hi && isFullBlockRange(lo, hi))) continue;
        let badCp = -1;
        if (chr(hi).normalize('NFC') !== chr(hi)) badCp = hi;
        else if (chr(lo).normalize('NFC') !== chr(lo)) badCp = lo;
        if (badCp < 0) {
          for (let c = lo; c <= hi; c++) {
            const ch = chr(c);
            if (!/\p{Cn}/u.test(ch) && ch.normalize('NFC') !== ch) {
              badCp = c;
              break;
            }
          }
        }
        if (badCp >= 0) {
          const decomp = chr(badCp).normalize('NFC');
          warnings.push({
            kind: 'non-nfc-set-member',
            id: meta.id,
            ord: meta.ord,
            line: meta.line,
            tag: meta.tag,
            origin: meta.origin,
            block: meta.block,
            message: `${meta.label}: ${shortCharToken(badCp, sc)} [U+${
                hex4(badCp)}] canonically decomposes to [${
                formatShortCharTokens(
                    decomp, sc)}] under NFC and never appears in NFC input`,
          });
          break;
        }
      }
    }
  };

  // 1. Empty <set>, bracket range checks, and vacuous <set> subtraction (`A -
  // B`)
  if (Array.isArray(ruleset.names) && ruleset.classes) {
    const evalRecSet = rec => {
      if (!rec) return null;
      const scriptTag = rec.script || ruleset.script || null;
      return parseCharSetExpr(rec.a.value, (refName) => {
               if (refName === rec.a.id && rec.prev) {
                 const pRes = evalRecSet(rec.prev);
                 return pRes ? {known: true, set: pRes} :
                               {known: false, set: null};
               }
               const s = ruleset.classes.get(refName);
               return s ? {known: true, set: s} : {known: false, set: null};
             }, scriptTag, false, ruleset.charAliases,
             {unicodeVersion: ruleset.unicodeVersion}).set;
    };
    for (const rec of ruleset.names) {
      if (!rec.a || !rec.a.id) continue;
      const id = rec.a.id;
      const origin = (rec.src && rec.src.label) || '';
      if (rec.tag === 'pattern') {
        const isLocalPat = !ruleset.src || rec.src === ruleset.src;
        if (isLocalPat && rec.a.match) {
          try {
            const sc = rec.script || ruleset.script || null;
            const pAst = parseSeqPattern(
                rec.a.match, name => ({k: 'ref', name}), `pattern ${id}`, sc,
                false, false, ruleset.charAliases);
            walkAst(pAst, n => {
              if (n.k === 'set' && !n.name) {
                inspectBracketRanges(n.set, sc, true, {
                  id,
                  tag: 'pattern',
                  ord: rec.ord,
                  line: rec.line,
                  origin,
                  block: 'orthography',
                  label: `<pattern id="${id}">`,
                });
              }
            });
          } catch (_) {
          }
        }
        continue;
      }
      if (rec.tag !== 'set') continue;
      const resolved = ruleset.classes.get(id);
      if (resolved && setSize(resolved) === 0) {
        warnings.push({
          kind: 'empty-set',
          id,
          ord: rec.ord,
          line: rec.line,
          tag: 'set',
          origin,
          block: 'orthography',
          message: `<set id="${id}"> resolves to the empty set (0 characters)`,
        });
        continue;
      }
      const isLocalDecl = !ruleset.src || rec.src === ruleset.src;
      if (!isLocalDecl) continue;
      try {
        const scriptTag = rec.script || ruleset.script || null;
        const ast = parseCharSetAst(
            rec.a.value, scriptTag, ruleset.charAliases,
            {unicodeVersion: ruleset.unicodeVersion});
        const setMeta = {
          id,
          tag: 'set',
          ord: rec.ord,
          line: rec.line,
          origin,
          block: 'orthography',
          label: `<set id="${id}">`,
        };
        const evalAst = node => {
          if (!node) return [];
          switch (node.k) {
            case 'prop':
              return node.set || [];
            case 'bracket': {
              const bSet = node.set || [];
              inspectBracketRanges(bSet, scriptTag, true, setMeta);
              return bSet;
            }
            case 'char': {
              const cp = node.cp !== null && node.cp !== undefined ?
                  node.cp :
                  resolveCharToken(node.name, scriptTag, {
                    allowDefer: false,
                    charAliases: ruleset.charAliases,
                  });
              if (chr(cp).normalize('NFC') !== chr(cp)) {
                const decomp = chr(cp).normalize('NFC');
                warnings.push({
                  kind: 'non-nfc-set-member',
                  id,
                  ord: rec.ord,
                  line: rec.line,
                  tag: 'set',
                  origin,
                  block: 'orthography',
                  message: `<set id="${id}">: ${
                      shortCharToken(cp, scriptTag)} [U+${
                      hex4(cp)}] canonically decomposes to [${
                      formatShortCharTokens(
                          decomp,
                          scriptTag)}] under NFC and never appears in NFC input`,
                });
              }
              return [[cp, cp]];
            }
            case 'id':
              if (node.name === id && rec.prev)
                return evalRecSet(rec.prev) || [];
              return ruleset.classes.get(node.name) || [];
            case 'op': {
              if (node.op === '|') {
                return setUnion(evalAst(node.left), evalAst(node.right));
              }
              if (node.op === '-') {
                const lSet = evalAst(node.left);
                const rSet = evalAst(node.right);
                if (setSize(lSet) > 0 && setSize(rSet) > 0) {
                  if (setIntersect(lSet, rSet).length === 0) {
                    warnings.push({
                      kind: 'vacuous-set-diff',
                      id,
                      ord: rec.ord,
                      line: rec.line,
                      tag: 'set',
                      origin,
                      block: 'orthography',
                      message: `<set id="${
                          id}">: subtracted set has 0 characters in common with left operand`,
                    });
                  } else if (
                      node.right.k === 'bracket' || node.right.k === 'char') {
                    const outside = setDiff(rSet, lSet);
                    if (outside.length > 0) {
                      const exCp = outside[0][0];
                      warnings.push({
                        kind: 'vacuous-set-diff',
                        id,
                        ord: rec.ord,
                        line: rec.line,
                        tag: 'set',
                        origin,
                        block: 'orthography',
                        message: `<set id="${id}">: subtracted ${
                            shortCharToken(exCp, scriptTag)} [U+${
                            hex4(exCp)}] is not in left operand`,
                      });
                    }
                  }
                }
                return setDiff(lSet, rSet);
              }
              return [];
            }
            default:
              return [];
          }
        };
        evalAst(ast);
      } catch (_) {
        // Ignore AST inspection errors on partial sets.
      }
    }
  }

  const checkRuleInlineBrackets = (item, blockName, checkNfc) => {
    if (!item) return;
    const isLocalRule =
        !ruleset.src || !item._rec || item._rec.src === ruleset.src;
    if (!isLocalRule) return;
    const sc = item.script || ruleset.script || null;
    const raw = (item._rec && item._rec.a) || item.raw || {};
    const meta = {
      id: item.id,
      ord: item.ord,
      line: item.line,
      tag: item.tag,
      origin: originOfItem(item),
      block: blockName,
      label:
          `<${item.tag}${item.id ? ` id="${item.id}"` : ''}> in <${blockName}>`,
    };
    for (const attr of ['lookbehind', 'match', 'lookahead']) {
      if (!raw[attr]) continue;
      try {
        const sAst = parseSeqPattern(
            raw[attr], name => ({k: 'ref', name}), attr, sc, false, false,
            ruleset.charAliases);
        walkAst(sAst, n => {
          if (n.k === 'set' && !n.name) {
            inspectBracketRanges(n.set, sc, checkNfc, meta);
          }
        });
      } catch (_) {
      }
    }
  };

  // 2. Non-NFC unreachable pattern check (all profiles run on NFC, §2.1 & §5)
  const checkRuleNfcReachable = (item, blockName) => {
    if (!item || !item.matchAst) return;
    const iScript = item.script || ruleset.script || null;
    const parts =
        [item.beforeAst, item.matchAst, item.afterAst].filter(Boolean);
    const fullAst = parts.length === 1 ? parts[0] : {k: 'cat', items: parts};
    const chk = checkAstMatchesSomeNfcString(fullAst);
    if (!chk.ok && chk.sample) {
      warnings.push({
        kind: 'non-nfc-pattern',
        id: item.id,
        ord: item.ord,
        line: item.line,
        tag: item.tag,
        origin: originOfItem(item),
        block: blockName,
        message: `<${item.tag}${item.id ? ` id="${item.id}"` : ''}> in <${
            blockName}> can never match NFC input ([${
            formatShortCharTokens(
                chk.sample, iScript)}] composes/reorders to [${
            formatShortCharTokens(chk.nfcSample, iScript)}] in NFC)`,
      });
    }
  };
  for (const r of ruleset.wf) {
    if (r.tag === 'keep' || r.tag === 'reject' || r.tag === 'accept') {
      checkRuleInlineBrackets(r, 'validation', true);
      checkRuleNfcReachable(r, 'validation');
    }
  }
  for (const bKey of ['vn', 'rn', 'in', 'sk']) {
    const blockName = KEY_TO_BLOCK[bKey];
    for (const it of ruleset[bKey]) {
      checkRuleInlineBrackets(it, blockName, true);
      checkRuleNfcReachable(it, blockName);
    }
  }

  // 3. Normalization blocks: vacuous <keep>, no-op <replace>, shielded
  // <replace>, duplicate <replace>
  for (const bKey of ['vn', 'rn', 'in', 'sk']) {
    const blockName = KEY_TO_BLOCK[bKey];
    const items = ruleset[bKey];
    if (!items.length) continue;
    const keeps = items.filter(x => x.tag === 'keep');
    const rewrites = items.filter(x => x.tag === 'replace');

    const {activeKeeps} = computeBlockOverlap(ruleset, bKey);
    for (const kp of keeps) {
      if (!activeKeeps.has(kp)) {
        warnings.push({
          kind: 'vacuous-keep',
          id: kp.id,
          ord: kp.ord,
          line: kp.line,
          tag: 'keep',
          origin: originOfItem(kp),
          block: blockName,
          message: `<keep${kp.id ? ` id="${kp.id}"` : ''}> in <${
              blockName}> does not overlap any <replace> rule in context`,
        });
      }
    }

    const dneLhsSet = (ruleset.doNotEmit && ruleset.doNotEmit.entries) ?
        new Set(ruleset.doNotEmit.entries.map(e => e.lhsStr)) :
        null;
    for (const rw of rewrites) {
      const rwScript = rw.script || ruleset.script || null;
      
      if (dneLhsSet && rw.matchAst) {
        const lhsCps = fixedLiteralCps(rw.matchAst);
        const s = lhsCps ? fromCps(lhsCps) : null;
        if (s && dneLhsSet.has(s)) {
          const mWith = Object.assign({}, ruleset, {_wrapCache: {}});
          const mWithout = Object.assign({}, ruleset, {
            vn: ruleset.vn.filter(r => r !== rw),
            rn: ruleset.rn.filter(r => r !== rw),
            in: ruleset.in.filter(r => r !== rw),
            sk: (ruleset.sk || []).filter(r => r !== rw),
            _wrapCache: {}
          });
          let allSame = true;
          const testStrs = [s];
          if (lhsCps.length >= 2) {
            testStrs.push(fromCps([lhsCps[0], 0x200D, ...lhsCps.slice(1)]));
            testStrs.push(fromCps([lhsCps[0], 0x200C, ...lhsCps.slice(1)]));
          }
          for (const str of testStrs) {
            const o1 = normalize(mWith, str, blockName).output;
            const o2 = normalize(mWithout, str, blockName).output;
            if (o1 !== o2) { allSame = false; break; }
          }
          if (allSame) {
            warnings.push({

            kind: 'subsumed-by-donotemit',
            id: rw.id,
            ord: rw.ord,
            line: rw.line,
            tag: 'replace',
            origin: originOfItem(rw),
            block: blockName,
            message: `<replace${rw.id ? ` id="${rw.id}"` : ''}> in <${
                blockName}> duplicates upstream UCD DoNotEmit.txt sequence [${
                formatShortCharTokens(fromCps(lhsCps), rwScript)}]`,
          });
          }
        }
      }
      if (rw.toCps && rw.toCps.length > 0 && rw.matchAst &&
          astFixedLength(rw.matchAst) === rw.toCps.length) {
        const toStr = fromCps(rw.toCps);
        const mSamples = generatePatternSamples(rw.matchAst, 4000);
        if (mSamples.length > 0 && mSamples.every(s => s === toStr)) {
          warnings.push({
            kind: 'noop-replace',
            id: rw.id,
            ord: rw.ord,
            line: rw.line,
            tag: 'replace',
            origin: originOfItem(rw),
            block: blockName,
            message: `<replace${rw.id ? ` id="${rw.id}"` : ''}> in <${
                blockName}> replaces [${
                formatShortCharTokens(toStr, rwScript)}] with itself (no-op)`,
          });
          continue;
        }
      }
      const rKeeps = Array.isArray(rw.keeps) ? rw.keeps : keeps;
      if (rKeeps.length > 0 && rw.matchAst) {
        const parts = [rw.beforeAst, rw.matchAst, rw.afterAst].filter(Boolean);
        const fullAst =
            parts.length === 1 ? parts[0] : {k: 'cat', items: parts};
        const cSamples =
            generatePatternSamples(fullAst, 4000).filter(s => nfc(s) === s);
        if (cSamples.length > 0) {
          const rwClone = Object.assign({}, rw, {keeps: rKeeps});
          const miniRs = {
            script: ruleset.script,
            doNotEmit: null,
            classes: ruleset.classes,
            defs: ruleset.defs,
            wf: [],
            vn: rKeeps.concat([rwClone]),
            rn: [],
            in: [],
            sk: [],
            declaredBlocks:
                {wf: false, vn: true, rn: false, in: false, sk: false},
            _wrapCache: {},
          };
          const allUnchanged =
              cSamples.every(s => normalize(miniRs, s, 'visual').output === s);
          const unshieldedClone = Object.assign({}, rw, {keeps: []});
          const rawMiniRs = Object.assign(
              {}, miniRs, {vn: [unshieldedClone], _wrapCache: {}});
          const wouldChangeWithoutKeep = cSamples.some(
              s => normalize(rawMiniRs, s, 'visual').output !== s);
          if (allUnchanged && wouldChangeWithoutKeep) {
            warnings.push({
              kind: 'shielded-replace',
              id: rw.id,
              ord: rw.ord,
              line: rw.line,
              tag: 'replace',
              origin: originOfItem(rw),
              block: blockName,
              message: `<replace${rw.id ? ` id="${rw.id}"` : ''}> in <${
                  blockName}> is completely shielded by <keep> on all tested contexts`,
            });
          }
        }
      }
    }

    for (let i = 0; i < rewrites.length; i++) {
      for (let j = i + 1; j < rewrites.length; j++) {
        const ri = rewrites[i];
        const rj = rewrites[j];
        if (ri.raw.match === rj.raw.match &&
            ri.raw.lookbehind === rj.raw.lookbehind &&
            ri.raw.lookahead === rj.raw.lookahead &&
            ri.keeps === rj.keeps) {
          warnings.push({
            kind: 'duplicate-replace',
            id: rj.id,
            ord: rj.ord,
            line: rj.line,
            tag: 'replace',
            origin: originOfItem(rj),
            block: blockName,
            message: `<replace${
                rj.id ? ` id="${rj.id}"` :
                        ''}> repeats the match/context of earlier <replace${
                ri.id ?
                    ` id="${ri.id}"` :
                    ''}>; it only fires on matches the earlier pass leaves or creates`,
          });
        }
      }
    }
  }

  // 4. Validation block: vacuous <keep>, shielded <reject>, and duplicate /
  // DFA-equivalent <reject> rules
  if (ruleset.wf.length > 0) {
    const wfKeeps = ruleset.wf.filter(x => x.tag === 'keep');
    const rejects = ruleset.wf.filter(x => x.tag === 'reject');
    const mkWfMiniRs = wfArr => ({
      script: ruleset.script,
      doNotEmit: null,
      classes: ruleset.classes,
      defs: ruleset.defs,
      wf: wfArr,
      vn: [],
      rn: [],
      in: [],
      sk: [],
      declaredBlocks: {wf: true, vn: false, rn: false, in: false, sk: false},
    });
    const singleRejRs = r => {
      const sh = r.shields || [];
      return mkWfMiniRs(sh.concat([r]));
    };
    const acceptAllRs = mkWfMiniRs([]);
    for (const kp of wfKeeps) {
      if (ruleset.src && kp._rec && kp._rec.src !== ruleset.src) continue;
      let overlapsSomeReject = false;
      for (const r of rejects) {
        if (!r.shields || !r.shields.includes(kp)) continue;
        const withKpRs = singleRejRs(r);
        const rWithout =
            Object.assign({}, r, {shields: r.shields.filter(x => x !== kp)});
        const withoutKpRs =
            mkWfMiniRs(rWithout.shields.concat([rWithout]));
        const same = checkSubset(withoutKpRs, withKpRs, 'validation');
        if (!same.isSubset || !same.proven) {
          overlapsSomeReject = true;
          break;
        }
      }
      if (!overlapsSomeReject) {
        warnings.push({
          kind: 'vacuous-keep',
          id: kp.id,
          ord: kp.ord,
          line: kp.line,
          tag: 'keep',
          origin: originOfItem(kp),
          block: 'validation',
          message: `<keep${
              kp.id ? ` id="${kp.id}"` :
                      ''}> in <validation> does not shield any <reject> rule in its stage`,
        });
      }
    }
    for (const r of rejects) {
      if (ruleset.src && r._rec && r._rec.src !== ruleset.src) continue;
      if (r.shields && r.shields.length > 0) {
        const shieldedRs = singleRejRs(r);
        const unshieldedR = Object.assign({}, r, {shields: []});
        const unshieldedRs = mkWfMiniRs([unshieldedR]);
        const vacuousNow = checkSubset(shieldedRs, acceptAllRs, 'validation');
        const nonVacuousRaw =
            checkSubset(unshieldedRs, acceptAllRs, 'validation');
        if (vacuousNow.isSubset && vacuousNow.proven &&
            !nonVacuousRaw.isSubset) {
          warnings.push({
            kind: 'shielded-reject',
            id: r.id,
            ord: r.ord,
            line: r.line,
            tag: 'reject',
            origin: originOfItem(r),
            block: 'validation',
            message: `<reject${
                r.id ?
                    ` id="${r.id}"` :
                    ''}> in <validation> is completely shielded by earlier <keep> rules`,
          });
        }
      }
    }
    const rejChars = rejects.map(r => {
      let cs = [];
      for (const a of [r.beforeAst, r.matchAst, r.afterAst]) {
        if (a) cs = setUnion(cs, astChars(a));
      }
      return cs;
    });
    let rejRsCache = null;
    const getRejRs = idx => {
      if (!rejRsCache) rejRsCache = new Array(rejects.length);
      if (!rejRsCache[idx]) rejRsCache[idx] = singleRejRs(rejects[idx]);
      return rejRsCache[idx];
    };
    for (let i = 0; i < rejects.length; i++) {
      for (let j = i + 1; j < rejects.length; j++) {
        const sameShields =
            (rejects[i].shields || []).length ===
                (rejects[j].shields || []).length &&
            (rejects[i].shields || [])
                .every((kp, k) => kp === rejects[j].shields[k]);
        const sameRaw = sameShields &&
            rejects[i].raw.match === rejects[j].raw.match &&
            rejects[i].raw.lookbehind === rejects[j].raw.lookbehind &&
            rejects[i].raw.lookahead === rejects[j].raw.lookahead;
        let sameLang = sameRaw;
        if (!sameLang &&
            (rejChars[i].length === 0 || rejChars[j].length === 0 ||
             setIntersect(rejChars[i], rejChars[j]).length > 0)) {
          const rsI = getRejRs(i);
          const rsJ = getRejRs(j);
          const ij = checkSubset(rsI, rsJ, 'validation');
          const ji = ij.isSubset ? checkSubset(rsJ, rsI, 'validation') :
                                   {isSubset: false};
          sameLang =
              Boolean(ij.isSubset && ij.proven && ji.isSubset && ji.proven);
        }
        if (sameLang) {
          warnings.push({
            kind: 'duplicate-reject',
            id: rejects[j].id,
            ord: rejects[j].ord,
            line: rejects[j].line,
            tag: 'reject',
            origin: originOfItem(rejects[j]),
            block: 'validation',
            message: `<reject${
                rejects[j].id ?
                    ` id="${rejects[j].id}"` :
                    ''}> rejects the exact same language as <reject${
                rejects[i].id ? ` id="${rejects[i].id}"` : ''}>`,
          });
        }
      }
    }
  }

  return {warnings};
}

/**
 * Generate sample strings from a pattern AST.
 * Returns up to `limit` example strings that match the pattern.
 * @param {*} ast
 * @param {*} limit
 * @return {*}
 */
function generatePatternSamples(ast, limit) {
  if (!ast) return [];
  const maxSamples = limit || 3;
  const results = [];

  function gen(node) {
    switch (node.k) {
      case 'lit':
        return [[node.cp]];
      case 'set': {
        // Prefer printable samples: complement sets start at U+0000.
        const out = [];
        const ctl = [];
        for (const [lo, hi] of (node.set || [])) {
          for (let c = lo; c <= hi && out.length < maxSamples; c++) {
            if (c < 0x20 || (c >= 0x7F && c <= 0x9F)) {
              if (ctl.length < maxSamples) ctl.push([c]);
            } else {
              out.push([c]);
            }
          }
        }
        return out.length ? out : (ctl.length ? ctl : [[]]);
      }
      case 'START':
      case 'END':
      case 'EDGE':
        return [[]];
      case 'cat': {
        let seqs = [[]];
        for (const item of node.items) {
          const iSamples = gen(item);
          const next = [];
          for (const s of seqs) {
            for (const is of iSamples) {
              if (next.length >= maxSamples) break;
              next.push(s.concat(is));
            }
          }
          seqs = next;
        }
        return seqs;
      }
      case 'alt': {
        const out = [];
        for (const p of node.parts) {
          for (const s of gen(p)) {
            if (out.length >= maxSamples) break;
            out.push(s);
          }
        }
        return out;
      }
      case 'q': {
        const inner = gen(node.inner);
        if (node.op === '?' || node.op === '*') {
          return [[]].concat(inner).slice(0, maxSamples);
        }
        return inner;
      }
      default:
        return [[]];
    }
  }

  const samples = gen(ast);
  for (const cps of samples) {
    if (cps.length > 0 && results.length < maxSamples) {
      results.push(fromCps(cps));
    }
  }
  return results;
}

/**
 * Auto-synthesize edge-case test strings from compiled ruleset.
 * Combines `lookbehind` + `match` + `lookahead` contexts for `<keep>` and
 * `<replace>` rules, and deduplicates against both internal outputs and
 * optional `opts.exclude` (`Set<string>`).
 *
 * Each note names the rule tag (and optional `id`) whose pattern produced the
 * string, for example `Generated to match <replace> in <visual>` or
 * `Generated to match <reject id="excess_cluster_viramas"> in <validation>`.
 * Matching a rule's pattern does not guarantee that the rule fires: a `<keep>`
 * or an earlier `<replace>` may get there first (`ZWSP` + ◌ं `[ZWSP ANUSVARA]`,
 * generated for `<replace match="[ZWSP - ZWJ]+" lookahead="deva_char"/>`, has
 * its `ZWSP` deleted by the earlier `ZWSP+` rule when preceded by `ZWSP`).
 * @param {*} ruleset
 * @param {*} opts
 * @return {*}
 */
function synthesizeEdgeCaseStrings(ruleset, opts) {
  if (!ruleset) return [];
  const exclude =
      (opts && opts.exclude instanceof Set) ? opts.exclude : new Set();
  const perRule = (opts && opts.perRule) || 2;
  const candPool = Math.max(8, perRule * 4);
  const results = [];
  const seen = new Set();

  const addResult = (text, source, category, note) => {
    if (!text || seen.has(text) || exclude.has(text)) return false;
    seen.add(text);
    results.push({text, source, category, note});
    return true;
  };

  // From replace/keep full contextual patterns (lookbehind + match + lookahead)
  for (const bKey of ['vn', 'rn', 'in', 'sk']) {
    for (const item of ruleset[bKey]) {
      if (!item.matchAst) continue;
      const ctxParts =
          [item.beforeAst, item.matchAst, item.afterAst].filter(Boolean);
      const fullAst =
          ctxParts.length === 1 ? ctxParts[0] : {k: 'cat', items: ctxParts};
      const samples = generatePatternSamples(fullAst, candPool);
      let added = 0;
      for (const s of samples) {
        const label = item.tag === 'keep' ? 'keep-trigger' : 'replace-trigger';
        if (addResult(
                s, 'Auto-generated', label,
                `Generated to match <${item.tag}${
                    item.id ? ` id="${item.id}"` :
                              ''}> in <${KEY_TO_BLOCK[bKey]}>`)) {
          if (++added >= perRule) break;
        }
      }
    }
  }

  // From validation keep/reject patterns
  for (const item of ruleset.wf) {
    if ((item.tag === 'reject' || item.tag === 'keep') && item.matchAst) {
      const ctxParts =
          [item.beforeAst, item.matchAst, item.afterAst].filter(Boolean);
      const fullAst =
          ctxParts.length === 1 ? ctxParts[0] : {k: 'cat', items: ctxParts};
      const samples = generatePatternSamples(fullAst, candPool);
      const label = item.tag === 'keep' ? 'keep-trigger' : 'reject-trigger';
      let added = 0;
      for (const s of samples) {
        if (addResult(
                s, 'Auto-generated', label,
                `Generated to match <${item.tag}${
                    item.id ? ` id="${item.id}"` : ''}> in <validation>`)) {
          if (++added >= perRule) break;
        }
      }
    }
  }

  return results;
}

export {
  analyzeDeadRules,
  buildProverAlphabet,
  checkSubset,
  checkVisualStability,
  collectWfItemNfas,
  compileContextualRejectDfa,
  compileWfDfa,
  fuzzIdempotence,
  generatePatternSamples,
  partitionContextualRejectCols,
  synthesizeEdgeCaseStrings,
};
