/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * core.js: Disjoint interval set algebra, Unicode scalar helpers, PRNG, errors, and constants.
 */

/**
 * Deterministic mulberry32 PRNG returning floats in `[0, 1)`.
 * @param {number=} seed
 * @return {function(): number}
 */
function createPrng(seed = 0x9E3779B9) {
  let state = seed | 0;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PRIMITIVE_TAG_NAMES = Object.freeze([
  'char', 'set', 'charSet', 'pattern', 'reject', 'accept', 'keep', 'replace',
  'rewrite'
]);

// ===========================================================================
// 1. Code point sets: sorted arrays of disjoint, non-adjacent [lo, hi] ranges.
//    Example: [क-हॸ-ॿ] is [[0x0915, 0x0939], [0x0978, 0x097F]].

const ANY_SET =
    [[0x0000, 0xD7FF], [0xE000, 0x10FFFF]];  // every Unicode scalar value

// All 66 Unicode Corrigendum #9 permanent noncharacters (U+FDD0..U+FDEF and
// U+xFFFE..U+xFFFF across Planes 0..16), rejected in <validation> (§6.3).
const NONCHARACTER_SET = (() => {
  const r = [[0xFDD0, 0xFDEF]];
  for (let p = 0; p <= 16; p++) {
    const base = p * 0x10000;
    r.push([base + 0xFFFE, base + 0xFFFF]);
  }
  return r.sort((a, b) => a[0] - b[0]);
})();

/**
 * Returns whether UTF-16 string `s` contains an unpaired surrogate code unit.
 * @param {*} s
 * @return {boolean}
 */
function hasUnpairedSurrogate(s) {
  const str = String(s);
  for (let i = 0; i < str.length; i++) {
    const u = str.charCodeAt(i);
    if (u >= 0xD800 && u <= 0xDBFF) {
      if (i + 1 >= str.length) return true;
      const u2 = str.charCodeAt(i + 1);
      if (u2 < 0xDC00 || u2 > 0xDFFF) return true;
      i++;
    } else if (u >= 0xDC00 && u <= 0xDFFF) {
      return true;
    }
  }
  return false;
}

/**
 * Sorts and merges overlapping or adjacent `[lo, hi]` code point intervals.
 * @param {!Array<!Array<number>>} list
 * @return {!Array<!Array<number>>}
 */
function rangesNormalize(list) {
  const sorted = list.map(r => [r[0], r[1]]).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1] + 1) {
      if (r[1] > last[1]) last[1] = r[1];
    } else {
      out.push(r);
    }
  }
  return out;
}

/** Returns the normalized union of sorted interval sets `a` and `b`. */
const setUnion = (a, b) => rangesNormalize(a.concat(b));

/**
 * Subtracts sorted interval set `b` from sorted interval set `a`.
 * @param {!Array<!Array<number>>} a
 * @param {!Array<!Array<number>>} b
 * @return {!Array<!Array<number>>}
 */
function setDiff(a, b) {
  const out = [];
  let j = 0;
  for (const [lo, hi] of a) {
    while (j < b.length && b[j][1] < lo) j++;
    let cur = lo;
    for (let k = j; k < b.length && b[k][0] <= hi; k++) {
      if (b[k][0] > cur) out.push([cur, b[k][0] - 1]);
      cur = Math.max(cur, b[k][1] + 1);
    }
    if (cur <= hi) out.push([cur, hi]);
  }
  return out;
}

/**
 * Returns the sorted intersection of sorted interval sets `a` and `b`.
 * @param {!Array<!Array<number>>} a
 * @param {!Array<!Array<number>>} b
 * @return {!Array<!Array<number>>}
 */
function setIntersect(a, b) {
  const out = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const lo = Math.max(a[i][0], b[j][0]);
    const hi = Math.min(a[i][1], b[j][1]);
    if (lo <= hi) out.push([lo, hi]);
    if (a[i][1] < b[j][1])
      i++;
    else
      j++;
  }
  return out;
}

/**
 * Returns whether scalar `cp` is contained in sorted interval set `a`.
 * @param {!Array<!Array<number>>} a
 * @param {number} cp
 * @return {boolean}
 */
function setHas(a, cp) {
  let lo = 0;
  let hi = a.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cp < a[mid][0])
      hi = mid - 1;
    else if (cp > a[mid][1])
      lo = mid + 1;
    else
      return true;
  }
  return false;
}

/** Returns the total number of code points covered by interval set `a`. */
const setSize = a => a.reduce((n, r) => n + r[1] - r[0] + 1, 0);

/** Returns whether two normalized interval sets `a` and `b` are equal. */
const setEq = (a, b) => a.length === b.length &&
    a.every((r, i) => r[0] === b[i][0] && r[1] === b[i][1]);

/**
 * Lists the code points of a set, or returns null when it has more than
 * `limit`.
 * @param {*} a
 * @param {*} limit
 * @return {*}
 */
function setCps(a, limit) {
  const out = [];
  for (const [lo, hi] of a) {
    for (let c = lo; c <= hi; c++) {
      out.push(c);
      if (limit !== undefined && out.length > limit) return null;
    }
  }
  return out;
}

// ===========================================================================
// 2. Unicode helpers.

// Code points with General_Category L, N, P or S that still do not stand
// alone because their Grapheme_Cluster_Break is not Other, LV or LVT (Prepend
// letters, Hangul jamo, Thai/Lao AM, regional indicators, emoji modifiers...).
// Computed from ICU 78.3 (Unicode 17.0).
const GCB_EXCEPTIONS = [
  [0x0D4E, 0x0D4E],   [0x0E33, 0x0E33],   [0x0EB3, 0x0EB3],
  [0x1100, 0x115E],   [0x1161, 0x11FF],   [0xA960, 0xA97C],
  [0xD7B0, 0xD7C6],   [0xD7CB, 0xD7FB],   [0xFF9E, 0xFF9F],
  [0x111C2, 0x111C3], [0x113D1, 0x113D1], [0x1193F, 0x1193F],
  [0x11941, 0x11941], [0x11A84, 0x11A89], [0x11D46, 0x11D46],
  [0x11F02, 0x11F02], [0x16D63, 0x16D63], [0x16D67, 0x16D6A],
  [0x1F1E6, 0x1F1FF], [0x1F3FB, 0x1F3FF],
];

const RE_VISIBLE_GC = /^[\p{gc=L}\p{gc=N}\p{gc=P}\p{gc=S}]$/u;

const RE_DEFAULT_IGNORABLE = /^\p{Default_Ignorable_Code_Point}$/u;

const RE_MARK = /^\p{M}$/u;

/**
 * True iff cp is a visible stand-alone character with its own horizontal
 * advance. <orthography> attributes never take a bare character (§6.2); this
 * only decides when generated output (toICU) and error messages may show the
 * glyph itself. Examples: क [KA] and ₹ [INDIAN_RUPEE_SIGN] yes; ◌् [VIRAMA],
 * ZWJ, ◌ि [SIGN_I] (a spacing mark) and the composition-excluded क़ [QA] no.
 * @param {*} cp
 * @return {*}
 */
function isVisibleStandalone(cp) {
  if (cp < 0 || cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF)) return false;
  const ch = String.fromCodePoint(cp);
  if (!RE_VISIBLE_GC.test(ch) || setHas(GCB_EXCEPTIONS, cp) ||
      RE_DEFAULT_IGNORABLE.test(ch))
    return false;
  return ch.normalize('NFC') === ch;
}

/** Returns whether scalar `cp` is a Unicode combining mark (`\\p{M}`). */
const isMark = cp => cp >= 0 && cp <= 0x10FFFF &&
    !(cp >= 0xD800 && cp <= 0xDFFF) && RE_MARK.test(String.fromCodePoint(cp));

// Python's str.isspace(), which the reference implementation uses to separate
// tokens.
const PY_SPACE = new Set([
  0x09,   0x0A,   0x0B,   0x0C,   0x0D,   0x1C,   0x1D,   0x1E,
  0x1F,   0x20,   0x85,   0xA0,   0x1680, 0x2000, 0x2001, 0x2002,
  0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200A,
  0x2028, 0x2029, 0x202F, 0x205F, 0x3000
]);

/** Returns whether `cp` is a whitespace code point in `PY_SPACE`. */
const isSpace = cp => PY_SPACE.has(cp);

/** Returns whether `cp` can start an ASCII identifier (`A-Z`, `a-z`, `_`). */
const isIdStart = cp =>
    (cp >= 0x41 && cp <= 0x5A) || (cp >= 0x61 && cp <= 0x7A) || cp === 0x5F;

/** Returns whether `cp` can continue an ASCII identifier (`[A-Za-z0-9_]`). */
const isIdPart = cp => isIdStart(cp) || (cp >= 0x30 && cp <= 0x39);

// Subtyping lexical split (Character ⊂ Set ⊂ Pattern):
//   - lower_snake_case (`LOWER_ID_RE`) names declared <set>, <pattern>, and
//   rule ids
//   - UPPER_SNAKE_CASE (`UPPER_CHAR_RE`) names Unicode Character constants
const LOWER_ID_RE = /^[a-z][a-z0-9_]*$/;

const UPPER_CHAR_RE = /^[A-Z][A-Z0-9_]*$/;

// `EDGE` is the schema's single string-boundary anchor (§6.2). `START` and
// `END` were separate anchors in earlier drafts and stay reserved so a rule
// written with them fails with a clear hint instead of resolving as a Unicode
// character name (e.g. ۞ [U+06DE] in Arabic). `EDGE` also stays in `RESERVED`
// so `<char id="EDGE">` cannot shadow it and `<set>`/`[...]`/`to=` reject it.
// `parseSeqPattern` still reads `START` and `END` when parsing the engine's
// own lowered form (`internal`).
const RESERVED = new Set(['START', 'END', 'EDGE']);

/**
 * Formats a diagnostic hint when `START`, `END`, or `EDGE` is used in a
 * disallowed position (or when retired `START`/`END` appear in author input).
 * @param {string} tok
 * @return {string}
 */
function retiredAnchorMessage(tok) {
  if (tok === 'EDGE') {
    return 'EDGE is a string-boundary anchor, not a Unicode character; use it only in sequence patterns (<pattern>, lookbehind=, lookahead=, or <reject match=>)';
  }
  return `${
      tok} is no longer part of the schema: write EDGE instead (it stands for the start of the text on the left and the end on the right)`;
}

const SYNTAX = new Set(Array.from('[]{}()|?*+-^$\\', c => c.codePointAt(0)));

/**
 * Decodes string `s` into an array of Unicode scalar code points.
 * @param {string} s
 * @return {!Array<number>}
 */
function toCps(s) {
  const out = [];
  for (const ch of s) out.push(ch.codePointAt(0));
  return out;
}

/**
 * Encodes `cps.slice(start, end)` back into a JS string in bounded chunks.
 * @param {!Array<number>} cps
 * @param {number=} start
 * @param {number=} end
 * @return {string}
 */
function fromCps(cps, start, end) {
  const a = start || 0;
  const b = end === undefined ? cps.length : end;
  let s = '';
  for (let i = a; i < b; i += 4096)
    s += String.fromCodePoint.apply(null, cps.slice(i, Math.min(b, i + 4096)));
  return s;
}

/** Normalizes string `s` to Unicode NFC. */
const nfc = s => s.normalize('NFC');

/** Formats scalar `cp` as uppercase hex padded to at least 4 digits. */
const hex4 = cp => cp.toString(16).toUpperCase().padStart(4, '0');

/** Formats scalar `cp` in `U+XXXX` notation. */
const uPlus = cp => 'U+' + hex4(cp);

/** Formats scalar `cp` as a `\\uXXXX` or `\\UXXXXXXXX` escape sequence. */
const hexEsc = cp => cp <= 0xFFFF ?
    '\\u' + hex4(cp) :
    '\\U' + cp.toString(16).toUpperCase().padStart(8, '0');

/** Converts Unicode scalar `cp` to a single-character JS string. */
const chr = cp => String.fromCodePoint(cp);

/** Returns whether integer `cp` is a non-surrogate Unicode scalar value. */
const isScalar = cp =>
    cp >= 0 && cp <= 0x10FFFF && !(cp >= 0xD800 && cp <= 0xDFFF);

/**
 * Formats a string's code points (such as "ख\u200Dा") as
 * "[U+0916 U+094D U+200D U+093E]" (or "[empty]").
 * @param {*} s
 * @return {*}
 */
function formatCodePoints(s) {
  const cps = toCps(s);
  if (!cps.length) return '[empty]';
  return '[' + cps.map(c => 'U+' + hex4(c)).join(' ') + ']';
}

/**
 * Builds a `{message, line, col, origin?}` error at `off` in `src`.
 * @param {*} src
 * @param {?number} off
 * @param {string} message
 * @return {{message: string, line: number, col: number, origin: (string|undefined)}}
 */
function mkErr(src, off, message) {
  const p = src && off !== undefined && off !== null ? src.pos(off) :
                                                       {line: 1, col: 1};
  const out = {message, line: p.line, col: p.col};
  if (src && src.label) out.origin = src.label;
  return out;
}

// Errors inside an attribute value point at the offending character of the
// value.
class PatternError extends Error {
  constructor(message, idx) {
    super(message);
    this.name = 'PatternError';
    this.idx = idx;
  }
}

/**
 * Source offset of code point `idx` of an attribute value (the closing quote
 * past the end).
 * @param {*} attr
 * @param {*} idx
 * @return {*}
 */
function attrOffset(attr, idx) {
  if (!attr) return undefined;
  if (idx !== undefined && idx !== null && idx >= 0 && idx < attr.map.length)
    return attr.map[idx];
  return attr.valueEnd;
}

/**
 * Builds a diagnostic anchored at attribute `attrName[idx]` or element `elem`.
 * @param {*} elem
 * @param {?string} attrName
 * @param {number} idx
 * @param {string} message
 * @return {{message: string, line: number, col: number, origin: (string|undefined)}}
 */
function elemErr(elem, attrName, idx, message) {
  const attr = attrName && elem.at ? elem.at[attrName] : null;
  const off = attr ? attrOffset(attr, idx) : elem.off;
  return mkErr(elem.src, off, message);
}

// ===========================================================================
// 4. A small XML parser (no DOM needed). It keeps source offsets for every
// attribute value
//    character, so pattern errors can name the exact line and column.

class XmlError extends Error {
  constructor(message, off) {
    super(message);
    this.name = 'XmlError';
    this.off = off;
  }
}

const HEX_RE = /^[0-9A-Fa-f]+$/;

/** Returns whether `cp` is an uppercase ASCII letter `A`-`Z`. */
const isUpperAscii = cp => cp >= 0x41 && cp <= 0x5A;

/** Returns whether `cp` continues an uppercase character-name token. */
const isNameTokenCont = cp =>
    (cp >= 0x41 && cp <= 0x5A) || (cp >= 0x30 && cp <= 0x39) || cp === 0x5F;

const ALLOWED_ATTRS = Object.freeze(Object.assign(Object.create(null), {
  char: new Set(['id', 'value']),
  set: new Set(['id', 'value']),
  pattern: new Set(['id', 'match']),
  replace: new Set(['lookbehind', 'match', 'lookahead', 'to']),
  keep: new Set(['lookbehind', 'match', 'lookahead']),
  reject: new Set(['lookbehind', 'match', 'lookahead']),
  accept: new Set(['match']),
}));

const REQUIRED_ATTRS = Object.freeze(Object.assign(Object.create(null), {
  char: ['id', 'value'],
  set: ['id', 'value'],
  pattern: ['id', 'match'],
  replace: ['match'],
  keep: ['match'],
  reject: ['match'],
  accept: ['match'],
}));

/**
 * Formats the `<orthography ...>` header snippet for generated compiler banners.
 * @param {!Object} ruleset
 * @return {string}
 */
function formatOrthTagHeader(ruleset) {
  const parts = [];
  if (ruleset.id) parts.push(`id="${ruleset.id}"`);
  if (ruleset.parent) parts.push(`parent="${ruleset.parent}"`);
  if (ruleset.unicodeVersion) {
    parts.push(`unicodeVersion="${ruleset.unicodeVersion}"`);
  }
  return `<orthography ${parts.join(' ')}>`;
}

const BLOCK_ORDER = Object.freeze(Object.assign(Object.create(null), {
  definitions: 1,
  validation: 2,
  visual: 3,
  reading: 4,
  matching: 5,
  skeleton: 6,
}));

const BLOCK_KEY = Object.freeze(Object.assign(Object.create(null), {
  validation: 'wf',
  visual: 'vn',
  reading: 'rn',
  matching: 'in',
  skeleton: 'sk',
}));

const KEY_TO_BLOCK = Object.freeze(Object.assign(Object.create(null), {
  wf: 'validation',
  vn: 'visual',
  rn: 'reading',
  in: 'matching',
  sk: 'skeleton',
}));

const LEGACY_TAG_HINTS = Object.freeze(Object.assign(Object.create(null), {
  charSet: 'use <set> instead of <charSet>',
  charClass: 'use <set> instead of <charClass>',
  def: 'use <pattern> instead of <def>',
  preserve: 'use <keep> instead of <preserve>',
  rule: 'use <replace> instead of <rule>',
  rewrite: 'use <replace> instead of <rewrite>',
  wellFormedness: 'use <validation> instead of <wellFormedness>',
  visualNormalization: 'use <visual> instead of <visualNormalization>',
  readingNormalization: 'use <reading> instead of <readingNormalization>',
  indexNormalization: 'use <matching> instead of <indexNormalization>',
}));

/**
 * Computes Levenshtein distance between `a` and `b` (capped at 3).
 * @param {string} a
 * @param {string} b
 * @return {number}
 */
function editDistance(a, b) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  const dp = Array.from({length: m + 1}, () => new Uint16Array(n + 1));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1] ?
          dp[i - 1][j - 1] :
          1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

const LEGACY_ATTR_HINTS = Object.freeze(Object.assign(Object.create(null), {
  left: 'use lookbehind= instead of left=',
  right: 'use lookahead= instead of right=',
  before: 'use lookbehind= instead of before=',
  after: 'use lookahead= instead of after=',
  replace: 'use to= instead of replace=',
  description:
      'description= is not part of <orthography>; map (locale, id) to localized UI messages (§6.3)',
  message:
      'message= is not part of <orthography>; map (locale, id) to localized UI messages (§6.3)',
}));

const MAX_ICU_VARIANTS = 2048;

const PROFILE_ALIAS = Object.freeze(Object.assign(Object.create(null), {
  identifier: 'validation',
  wellformed: 'validation',
  validation: 'validation',
  display: 'visual',
  visual: 'visual',
  generation: 'reading',
  reading: 'reading',
  index: 'matching',
  matching: 'matching',
  skeleton: 'skeleton',
}));

/**
 * Normalizes legacy normalization profile names to canonical profile ids.
 * @param {?string=} profile
 * @return {string}
 */
function canonicalProfile(profile) {
  if (!profile) return 'visual';
  return PROFILE_ALIAS[profile] || String(profile);
}

const PROFILE_BLOCKS = Object.freeze(Object.assign(Object.create(null), {
  visual: ['vn'],
  reading: ['vn', 'rn'],
  matching: ['vn', 'rn', 'in'],
  skeleton: ['vn', 'sk'],
}));

/**
 * Returns whether `profile` has anything to run in `ruleset`: `validation`
 * needs a non-empty `<validation>`; `visual`, `reading`, `matching`, and
 * `skeleton` need at least one of their normalization blocks declared.
 *
 * Example: BIS AKSHAR Hindi declares only `<validation>` and `<matching>`, so
 * `profileApplies(rs, 'validation')` and `profileApplies(rs, 'matching')` are
 * `true`, while `profileApplies(rs, 'visual')` and `profileApplies(rs,
 * 'reading')` are `false`.
 * @param {*} ruleset
 * @param {*} profile
 * @return {*}
 */
function profileApplies(ruleset, profile) {
  if (!ruleset) return false;
  const prof = canonicalProfile(profile);
  if (prof === 'validation') {
    return ruleset.wf.length > 0 ||
        Boolean(ruleset.declaredBlocks && ruleset.declaredBlocks.wf);
  }
  const blks = PROFILE_BLOCKS[prof];
  const hasDne = Boolean(ruleset.doNotEmit && ruleset.doNotEmit.entryCount > 0);
  return Boolean(blks) &&
      (hasDne ||
       blks.some(b => ruleset[b].length > 0 || ruleset.declaredBlocks[b]));
}

/**
 * Wraps `# ` comment prose into lines bounded by `maxCols`.
 * @param {string} origIndent
 * @param {string} prefix
 * @param {string} bodyText
 * @param {number} maxCols
 * @return {string}
 */
function wrapCommentWords(origIndent, prefix, bodyText, maxCols) {
  const words = bodyText.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return origIndent + prefix.trimEnd();
  const contPrefix = origIndent + '    # ';
  const out = [];
  let cur = origIndent + prefix + words[0];
  for (let i = 1; i < words.length; i++) {
    if (cur.length + 1 + words[i].length <= maxCols) {
      cur += ' ' + words[i];
    } else {
      out.push(cur);
      cur = contPrefix + words[i];
    }
  }
  out.push(cur);
  return out.join('\n');
}

/**
 * Advances past one bracket-set atom (`\uXXXX`, `\UXXXXXXXX`, `\x`, or a single
 * Unicode scalar) starting at `pos` in `str`.
 * @param {string} str
 * @param {number} pos
 * @return {number}
 */
function readBracketSetAtom(str, pos) {
  if (str.startsWith('U+', pos)) {
    const um = /^U\+[0-9A-Fa-f]{4,6}/.exec(str.slice(pos));
    if (um) return pos + um[0].length;
  }
  if (str[pos] === '\\') {
    const em = /^\\(?:u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8}|.)/u.exec(str.slice(pos));
    return pos + (em ? em[0].length : 2);
  }
  if (str[pos] === '&') {
    const xm = /^&(?:#[0-9]+|#x[0-9A-Fa-f]+|[A-Za-z_:][-A-Za-z0-9._:]*);/.exec(
        str.slice(pos));
    if (xm) return pos + xm[0].length;
  }
  const nm = /^[A-Z][A-Z0-9_]*/.exec(str.slice(pos));
  if (nm) return pos + nm[0].length;
  return pos + (str.codePointAt(pos) > 0xFFFF ? 2 : 1);
}

export {
  ALLOWED_ATTRS,
  ANY_SET,
  BLOCK_KEY,
  BLOCK_ORDER,
  HEX_RE,
  KEY_TO_BLOCK,
  LEGACY_ATTR_HINTS,
  LEGACY_TAG_HINTS,
  LOWER_ID_RE,
  MAX_ICU_VARIANTS,
  NONCHARACTER_SET,
  PRIMITIVE_TAG_NAMES,
  PROFILE_BLOCKS,
  PatternError,
  REQUIRED_ATTRS,
  RESERVED,
  SYNTAX,
  UPPER_CHAR_RE,
  XmlError,
  canonicalProfile,
  chr,
  createPrng,
  editDistance,
  elemErr,
  formatCodePoints,
  formatOrthTagHeader,
  fromCps,
  hasUnpairedSurrogate,
  hex4,
  hexEsc,
  isIdPart,
  isIdStart,
  isMark,
  isNameTokenCont,
  isScalar,
  isSpace,
  isUpperAscii,
  isVisibleStandalone,
  mkErr,
  nfc,
  profileApplies,
  rangesNormalize,
  readBracketSetAtom,
  retiredAnchorMessage,
  setCps,
  setDiff,
  setEq,
  setHas,
  setIntersect,
  setSize,
  setUnion,
  toCps,
  uPlus,
  wrapCommentWords,
};
