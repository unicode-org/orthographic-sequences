/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * ast.js: <set>, sequence, and replacement AST parsers and structural helpers.
 */

import {
  ALLOWED_ATTRS,
  ANY_SET,
  BLOCK_KEY,
  BLOCK_ORDER,
  HEX_RE,
  LEGACY_ATTR_HINTS,
  LEGACY_TAG_HINTS,
  LOWER_ID_RE,
  PatternError,
  REQUIRED_ATTRS,
  RESERVED,
  SYNTAX,
  UPPER_CHAR_RE,
  XmlError,
  chr,
  editDistance,
  elemErr,
  fromCps,
  hex4,
  isIdPart,
  isIdStart,
  isNameTokenCont,
  isScalar,
  isSpace,
  isUpperAscii,
  isVisibleStandalone,
  mkErr,
  rangesNormalize,
  retiredAnchorMessage,
  setDiff,
  setIntersect,
  setSize,
  setUnion,
  toCps,
  uPlus,
} from './core.js';
import {
  formatShortCharTokens,
  inferIsoScriptFromCp,
  inferIsoScriptFromHint,
  isSupportedIsoScript,
  resolveUnicodeCharName,
  resolveUnicodePropertyExpr,
  shortCharToken,
} from './unicode.js';
import {Source, isBlankText, parseXmlDocument} from './xml.js';

/**
 * Formats an error suggesting valid tokens for a disallowed bare char `cp`.
 * @param {number} cp
 * @param {string} whereLabel
 * @param {?string} scriptTag
 * @return {string}
 */
function bareCharNotAllowedMessage(cp, whereLabel, scriptTag) {
  const tokHint = shortCharToken(cp, scriptTag || undefined);
  const suggestion =
      UPPER_CHAR_RE.test(tokHint) ? `${tokHint} or ${uPlus(cp)}` : uPlus(cp);
  const charLabel = isVisibleStandalone(cp) ? `'${chr(cp)}' [U+${hex4(cp)}]` :
                                              `U+${hex4(cp)}`;
  const rawCh = chr(cp);
  const nfcCh = rawCh.normalize('NFC');
  const nfcNote = nfcCh !== rawCh ?
      ` (canonically decomposes/composes to ${
          formatShortCharTokens(nfcCh, scriptTag || undefined)} under NFC)` :
      '';
  return `bare character ${charLabel} is not allowed in ${whereLabel}; write ${
      suggestion}${nfcNote}`;
}

/**
 * Parses a `U+XXXX`..`U+XXXXXX` code point token starting at index `i`.
 * @param {!Array<number>} cps
 * @param {number} i
 * @param {string} whereLabel
 * @return {{cp: number, next: number, escaped: boolean, named: boolean, deferred: boolean}}
 */
function readUPlusScalar(cps, i, whereLabel) {
  let end = i + 2;
  while (end < cps.length && isIdPart(cps[end])) end++;
  const hex = fromCps(cps, i + 2, end);
  if (hex.length < 4 || hex.length > 6 || !HEX_RE.test(hex)) {
    throw new PatternError(
        `invalid U+ codepoint 'U+${hex}' in ${
            whereLabel} (expected 4 to 6 hex digits, e.g. U+0916)`,
        i);
  }
  const cp = parseInt(hex, 16);
  if (!isScalar(cp)) {
    throw new PatternError(
        `codepoint U+${hex.toUpperCase()} is not a Unicode scalar value`, i);
  }
  return {cp, next: end, escaped: true, named: false, deferred: false};
}

/** Throws a descriptive `PatternError` rejecting backslash escape syntax. */
function rejectBackslashEscape(cps, i, whereLabel) {
  if (i + 1 >= cps.length) throw new PatternError('dangling backslash', i);
  const c1 = cps[i + 1];
  if (c1 === 0x70 || c1 === 0x50) {  // \p or \P
    throw new PatternError(
        whereLabel === '<set>' ?
            `backslash '\\${chr(c1)}{...}' syntax is not used in <set>; write '[sc=..., gc=..., jt=...]' directly without '\\${chr(c1)}'` :
            `property syntax '\\${chr(c1)}{...}' is not allowed in ${whereLabel}; declare '[sc=..., gc=..., jt=...]' inside a <set value="..."/> in <definitions>`,
        i);
  }
  if (c1 === 0x4E) {  // \N
    throw new PatternError(
        `property syntax (\\p, \\P, \\N) is not part of the ${
            whereLabel} subset`,
        i);
  }
  if (c1 === 0x75 || c1 === 0x55) {  // \u or \U
    throw new PatternError(
        `backslash '\\${chr(c1)}' escapes are not used in ${
            whereLabel}; write U+XXXX (e.g. U+0916)`,
        i);
  }
  throw new PatternError(
      `backslash escape '\\${chr(c1)}' is not part of ${whereLabel}; write ${
          uPlus(c1)}`,
      i);
}

/**
 * Builds the options for `resolveCharToken`; fields of `charOpts` (such as
 * `deferUnknownAlias` or `checkForwardChar`) are added on top.
 * Example: `(3, true, aliases, {deferUnknownAlias: true})` ->
 * `{idx: 3, allowDefer: true, charAliases: aliases, deferUnknownAlias: true}`.
 * @param {number} idx Offset of the token, for error positions.
 * @param {boolean=} allowDefer
 * @param {?Map<string, ?number>=} charAliases
 * @param {*=} charOpts
 * @return {!Object}
 */
function makeCharResolveOpts(idx, allowDefer, charAliases, charOpts) {
  return Object.assign(
      {idx, allowDefer: Boolean(allowDefer), charAliases}, charOpts || {});
}

/**
 * Resolves an `UPPER_SNAKE_CASE` character token via declared `<char>` aliases
 * first, then Unicode character names.
 * Example:
 * - `('AA_CHUNG', 'Tibt', {charAliases: new Map([['AA_CHUNG', 0x0F60]])})` -> `0x0F60`
 * - `('A_CHUNG', 'Tibt', {deferUnknownAlias: true})` -> `null` (deferred to
 *   parent merge when an identifier is not a built-in UCD character name).
 * @param {string} tok
 * @param {?string=} scriptTag
 * @param {*=} opts
 * @return {?number}
 */
function resolveCharToken(tok, scriptTag, opts) {
  const idx = (opts && opts.idx !== undefined) ? opts.idx : 0;
  const allowDefer = Boolean(opts && opts.allowDefer);
  const charAliases = opts && opts.charAliases;
  if (charAliases && charAliases.has(tok)) {
    return charAliases.get(tok);
  }
  if (opts && opts.checkForwardChar) {
    opts.checkForwardChar(tok, idx);
  }
  try {
    return resolveUnicodeCharName(tok, scriptTag, {idx, allowDefer});
  } catch (ex) {
    // A child ruleset may inherit a `<char>` alias whose name is unknown,
    // ambiguous, or multi-script in UCD (e.g. `<char id="A_CHUNG" value="U+0F60"/>`
    // declared in a parent `Tibt` ruleset); defer all PatternErrors until chain merge.
    if (ex instanceof PatternError && opts && opts.deferUnknownAlias) {
      return null;
    }
    throw ex;
  }
}

/**
 * Parses the `value="..."` attribute of a `<char id="UPPER" value="..."/>`
 * declaration, accepting exactly one Unicode scalar (`U+XXXX` or an
 * `UPPER_SNAKE_CASE` character name / prior `<char>` alias).
 * @param {string} raw
 * @param {?string=} scriptTag
 * @param {boolean=} allowDefer
 * @param {?Map<string, ?number>=} charAliases
 * @param {*=} charOpts
 * @return {{cp: ?number, deferred: boolean}}
 */
function parseCharValue(raw, scriptTag, allowDefer, charAliases, charOpts) {
  const cps = toCps(raw);
  let i = 0;
  while (i < cps.length && isSpace(cps[i])) i++;
  if (i >= cps.length) throw new PatternError('empty <char> value', 0);
  const start = i;
  const ch = cps[i];
  let cp = null;
  if (ch === 0x5C) {
    rejectBackslashEscape(cps, i, '<char>');
  } else if (ch === 0x55 && i + 1 < cps.length && cps[i + 1] === 0x2B) {
    const esc = readUPlusScalar(cps, i, '<char>');
    cp = esc.cp;
    i = esc.next;
  } else if (ch === 0x75 && i + 1 < cps.length && cps[i + 1] === 0x2B) {
    throw new PatternError(
        'codepoint notation in <char> must use uppercase \'U+\' (e.g. U+0F60)',
        i);
  } else if (ch === 0x5B || ch === 0x7B) {
    throw new PatternError(
        ch === 0x7B ?
            'curly braces \'{...}\' are not used; <char> value must be a single Unicode scalar (U+XXXX or UPPER_SNAKE_CASE), and property sets use \'[sc=..., gc=...]\' inside <set>' :
            '<char> value must be a single Unicode scalar (U+XXXX or UPPER_SNAKE_CASE), not a \'[...]\' set; use <set> for character classes',
        i);
  } else if (isIdStart(ch)) {
    while (i < cps.length && isIdPart(cps[i])) i++;
    const tok = fromCps(cps, start, i);
    if (tok === 'ANY') {
      throw new PatternError('\'ANY\' is not allowed in <char> value', start);
    }
    if (RESERVED.has(tok)) {
      throw new PatternError(retiredAnchorMessage(tok), start);
    }
    if (!UPPER_CHAR_RE.test(tok)) {
      throw new PatternError(
          `<char> value '${tok}' must be U+XXXX or an UPPER_SNAKE_CASE character name`,
          start);
    }
    cp = resolveCharToken(
        tok, scriptTag || null,
        makeCharResolveOpts(start, allowDefer, charAliases, charOpts));
  } else if (ch > 0x7F) {
    throw new PatternError(
        bareCharNotAllowedMessage(ch, '<char>', scriptTag), i);
  } else {
    throw new PatternError(
        '<char> value must be a single Unicode scalar (U+XXXX or UPPER_SNAKE_CASE character name)',
        i);
  }
  while (i < cps.length && isSpace(cps[i])) i++;
  if (i < cps.length) {
    throw new PatternError(
        `<char> value must be a single Unicode scalar (unexpected trailing '${
            fromCps(cps, i)}')`,
        i);
  }
  return {cp, deferred: cp === null};
}

/**
 * Reads one character inside `[...]` starting at code-point index `i` of `cps`.
 * Returns `{cp, next, escaped, named, deferred}`.
 * @param {*} cps
 * @param {*} i
 * @param {*} where
 * @param {?string=} scriptTag
 * @param {boolean=} allowDefer
 * @param {?Map<string, ?number>=} charAliases
 * @param {*=} charOpts
 * @return {*}
 */
function readBracketChar(
    cps, i, where, scriptTag, allowDefer, charAliases, charOpts) {
  const c0 = cps[i];
  if (c0 === 0x5C) {  // '\'
    rejectBackslashEscape(cps, i, '\'[...]\'');
  }
  if (c0 === 0x55 && i + 1 < cps.length && cps[i + 1] === 0x2B) {  // 'U+'
    return readUPlusScalar(cps, i, '\'[...]\'');
  }
  if (c0 === 0x75 && i + 1 < cps.length && cps[i + 1] === 0x2B) {  // 'u+'
    throw new PatternError(
        'codepoint notation in \'[...]\' must use uppercase \'U+\' (e.g. U+0916)',
        i);
  }
  if (SYNTAX.has(c0)) {
    throw new PatternError(
        `${where}: unescaped syntax character '${chr(c0)}'`, i);
  }
  // UPPER_SNAKE_CASE tokens (including 1-letter script names like A, I, U, E, O
  // as well as multi-character names like LF, CR, OM, BBA, SHORT_A, SIGN_I,
  // LATIN_CAPITAL_I) resolve as Unicode character names or <char> aliases; bare
  // characters are prohibited in rule attributes.
  if (isUpperAscii(c0)) {
    let end = i + 1;
    while (end < cps.length && isNameTokenCont(cps[end])) end++;
    if (end < cps.length && cps[end] >= 0x61 && cps[end] <= 0x7A) {
      throw new PatternError(
          `Unicode character name tokens in '[...]' must be UPPER_SNAKE_CASE (got '${
              fromCps(cps, i, end + 1)}')`,
          i);
    }
    const tok = fromCps(cps, i, end);
    if (tok === 'ANY') {
      throw new PatternError(
          `'ANY' wildcard is not supported; subtract from an explicit repertoire <set> or use <keep>`,
          i);
    }
    if (RESERVED.has(tok)) {
      throw new PatternError(retiredAnchorMessage(tok), i);
    }
    const cp = resolveCharToken(
        tok, scriptTag,
        makeCharResolveOpts(i, allowDefer, charAliases, charOpts));
    return {
      cp,
      next: end,
      escaped: false,
      named: true,
      deferred: cp === null,
    };
  }
  if (c0 >= 0x61 && c0 <= 0x7A) {
    let end = i + 1;
    while (end < cps.length && isIdPart(cps[end])) end++;
    if (end - i >= 2) {
      throw new PatternError(
          `<set> id '${
              fromCps(
                  cps, i,
                  end)}' is not allowed inside '[...]'; write set ids outside '[...]' or use UPPER_SNAKE_CASE character names`,
          i);
    }
  }
  throw new PatternError(
      bareCharNotAllowedMessage(c0, '\'[...]\'', scriptTag), i);
}

/**
 * Parses a `[...]` bracket character set literal beginning at `start`.
 * @param {!Array<number>} cps
 * @param {number} start
 * @param {?string} scriptTag
 * @param {boolean} allowDefer
 * @param {?Map<string, ?number>=} charAliases
 * @param {*=} charOpts
 * @return {{set: ?Array<!Array<number>>, deferred: boolean, next: number}}
 */
function parseBracketLiteral(
    cps, start, scriptTag, allowDefer, charAliases, charOpts) {
  let i = start + 1;  // past '['
  const ranges = [];
  let hasDeferred = false;
  let itemCount = 0;
  if (i < cps.length && cps[i] === 0x5E) {  // '^'
    throw new PatternError(
        'negated \'[^...]\' set is not supported; subtract from an explicit repertoire <set> (e.g. deva_char - [...])',
        i);
  }
  for (;;) {
    if (i >= cps.length)
      throw new PatternError('unterminated \'[\' in \'[...]\'', start);
    const ch = cps[i];
    if (ch === 0x5D) {  // ']'
      if (!itemCount) throw new PatternError('empty \'[]\' set', start);
      if (hasDeferred) return {set: null, deferred: true, next: i + 1};
      return {set: rangesNormalize(ranges), deferred: false, next: i + 1};
    }
    if (isSpace(ch)) {
      i++;
      continue;
    }
    if (ch === 0x5B || ch === 0x24 || ch === 0x26 || ch === 0x7C ||
        ch === 0x7B || ch === 0x7D) {  // [ $ & | { }
      throw new PatternError(
          (ch === 0x7B || ch === 0x7D) ?
              `curly brace '${
                  chr(ch)}' is not used; write '[sc=..., gc=..., jt=...]' with square brackets directly in <set value="..."/>` :
              `nested set/operator '${
                  chr(ch)}' inside '[...]'; write set operations outside '[...]'`,
          i);
    }
    if (ch === 0x2D) {  // '-'
      throw new PatternError(
          'unescaped \'-\' in \'[...]\' not part of a range; write HYPHEN_MINUS or U+002D, or place \'-\' outside \'[...]\'',
          i);
    }
    const aPos = i;
    const a = readBracketChar(
        cps, i, '\'[...]\'', scriptTag, allowDefer, charAliases, charOpts);
    i = a.next;
    let wsAfterA = i;
    while (wsAfterA < cps.length && isSpace(cps[wsAfterA])) wsAfterA++;
    if (wsAfterA < cps.length && cps[wsAfterA] === 0x2D) {  // '-' or ' - '
      const dashPos = wsAfterA;
      const hadSpaceBeforeDash = wsAfterA > i;
      let afterDash = dashPos + 1;
      const hadSpaceAfterDash =
          afterDash < cps.length && isSpace(cps[afterDash]);
      if (hadSpaceBeforeDash) {
        while (afterDash < cps.length && isSpace(cps[afterDash])) afterDash++;
        if (!hadSpaceAfterDash && afterDash < cps.length &&
            cps[afterDash] !== 0x5D && cps[afterDash] !== 0x2D) {
          throw new PatternError(
              'asymmetric spaces around \'-\' in \'[...]\'; pad ranges on both sides ("A - B") or neither ("A-B")',
              dashPos);
        }
      } else if (hadSpaceAfterDash) {
        throw new PatternError(
            'dangling \'-\' in \'[...]\'; write HYPHEN_MINUS or U+002D, or pad ranges on both sides ("A - B")',
            dashPos);
      }
      if (afterDash >= cps.length || cps[afterDash] === 0x5D ||
          cps[afterDash] === 0x2D) {
        throw new PatternError(
            'dangling \'-\' in \'[...]\'; write HYPHEN_MINUS or U+002D',
            dashPos);
      }
      const b = readBracketChar(
          cps, afterDash, '\'[...]\'', scriptTag, allowDefer, charAliases,
          charOpts);
      i = b.next;
      itemCount++;
      if (a.deferred || b.deferred) {
        hasDeferred = true;
      } else {
        if (b.cp < a.cp) {
          throw new PatternError('reversed character range in \'[...]\'', aPos);
        }
        if (b.cp - a.cp < 2) {
          throw new PatternError(
              'character range in \'[...]\' must span 3 or more consecutive codepoints; list 1 or 2 characters without \'-\' (e.g. [A B])',
              aPos);
        }
        for (const r of setIntersect([[a.cp, b.cp]], ANY_SET)) ranges.push(r);
      }
    } else {
      itemCount++;
      if (a.deferred) {
        hasDeferred = true;
      } else {
        ranges.push([a.cp, a.cp]);
      }
    }
  }
}

/**
 * Returns true if the `[...]` bracket expression starting at `start` in `cps`
 * is a Unicode property intersection (`[sc=..., gc=..., jt=...]`), identified
 * unambiguously by the presence of `=` before the matching `]`.
 * @param {!Array<number>} cps
 * @param {number} start
 * @return {boolean}
 */
function isBracketPropExpr(cps, start) {
  for (let j = start + 1; j < cps.length; j++) {
    if (cps[j] === 0x5D) return false;
    if (cps[j] === 0x3D) return true;  // '='
  }
  return false;
}

/**
 * Reads a `[sc=..., gc=..., jt=...]` Unicode property intersection inside
 * `<set>`. Predicates separated by `,` are intersected against the root's
 * pinned `unicodeVersion`.
 * @param {!Array<number>} cps
 * @param {number} start
 * @param {boolean=} allowDefer
 * @param {*=} charOpts
 * @return {{set: ?Array<!Array<number>>, deferred: boolean,
 *     predicates: !Array<*>, next: number}}
 */
function readBracketPropExpr(cps, start, allowDefer, charOpts) {
  let j = start + 1;
  while (j < cps.length && cps[j] !== 0x5D) {
    if (cps[j] === 0x5B) {
      throw new PatternError(
          'nested \'[\' inside \'[...]\'; combine predicates with commas inside one \'[...]\' or use \'|\' outside',
          j);
    }
    if (cps[j] === 0x7B || cps[j] === 0x7D) {
      throw new PatternError(
          `curly brace '${
              chr(cps[j])}' is not used; write '[sc=..., gc=..., jt=...]' with square brackets`,
          j);
    }
    j++;
  }
  if (j >= cps.length) {
    throw new PatternError(
        'unterminated \'[\' in \'[...]\' property set', start);
  }
  const inner = fromCps(cps, start + 1, j);
  if (!inner.trim()) {
    throw new PatternError(
        'empty \'[]\' set; write characters/ranges or [sc=...], [gc=...], [jt=...]',
        start);
  }
  const res = resolveUnicodePropertyExpr(inner, {
    unicodeVersion: charOpts && charOpts.unicodeVersion,
    deferVersion: Boolean(
        allowDefer && charOpts && charOpts.hasParentChain &&
        !(charOpts && charOpts.unicodeVersion)),
    offsetBase: start + 1,
  });
  return {
    set: res.set,
    deferred: res.deferred,
    predicates: res.predicates,
    next: j + 1,
  };
}

/**
 * Parses outer `<set value="…"/>` expressions: `term (('|' | '-') term)*`.
 * `resolveClass(name, idx)` returns `{known: true, set}` or `{known: false,
 * set: null}` (when validating a child file standalone before inheritance).
 * @param {*} raw
 * @param {*} resolveClass
 * @param {?string=} scriptTag
 * @param {boolean=} allowDefer
 * @param {?Map<string, ?number>=} charAliases
 * @param {*=} charOpts
 * @return {*}
 */
function parseCharSetExpr(
    raw, resolveClass, scriptTag, allowDefer, charAliases, charOpts) {
  const cps = toCps(raw);
  let i = 0;
  const skipWs = () => {
    while (i < cps.length && isSpace(cps[i])) i++;
  };

  function parseTerm() {
    skipWs();
    if (i >= cps.length)
      throw new PatternError('missing set operand in <set>', i);
    const ch = cps[i];
    if (ch === 0x5B) {  // '['
      const sub = isBracketPropExpr(cps, i) ?
          readBracketPropExpr(cps, i, allowDefer, charOpts) :
          parseBracketLiteral(
              cps, i, scriptTag, allowDefer, charAliases, charOpts);
      i = sub.next;
      if (sub.deferred) return {known: false, set: null};
      return {known: true, set: sub.set};
    }
    if (ch === 0x7B || ch === 0x7D) {  // '{' or '}'
      throw new PatternError(
          'curly braces \'{...}\' are not used; write \'[sc=..., gc=..., jt=...]\' with square brackets in <set>',
          i);
    }
    if (ch === 0x28 || ch === 0x29) {  // '(' or ')'
      throw new PatternError(
          'parentheses are not allowed in <set> value; sets evaluate left to right',
          i);
    }
    if (ch === 0x24) {  // '$'
      throw new PatternError(
          '\'$\' sigil is not used in <set>; write the bare id', i);
    }
    if (ch === 0x5C) {
      rejectBackslashEscape(cps, i, '<set>');
    }
    if (ch === 0x55 && i + 1 < cps.length &&
        cps[i + 1] === 0x2B) {  // 'U+XXXX' Character promoted to Set
      const esc = readUPlusScalar(cps, i, '<set>');
      i = esc.next;
      return {known: true, set: [[esc.cp, esc.cp]]};
    }
    if (ch === 0x75 && i + 2 < cps.length && cps[i + 1] === 0x2B &&
        isIdPart(cps[i + 2])) {
      throw new PatternError(
          'codepoint notation in <set> must use uppercase \'U+\' (e.g. U+0916)',
          i);
    }
    if (isIdStart(ch)) {
      const start = i;
      while (i < cps.length && isIdPart(cps[i])) i++;
      const name = fromCps(cps, start, i);
      if (name === 'ANY') {
        throw new PatternError(
            `'ANY' wildcard is not supported in <set>; subtract from an explicit repertoire <set> (e.g. deva_char - NUKTA) or use <keep>`,
            start);
      }
      if (RESERVED.has(name)) {
        throw new PatternError(retiredAnchorMessage(name), start);
      }
      if (UPPER_CHAR_RE.test(name)) {
        // Character ⊂ Set: promote UPPER_SNAKE_CASE Character to
        // singleton {cp}.
        const cp = resolveCharToken(
            name, scriptTag,
            makeCharResolveOpts(start, allowDefer, charAliases, charOpts));
        return cp === null ? {known: false, set: null} :
                             {known: true, set: [[cp, cp]]};
      }
      if (!LOWER_ID_RE.test(name)) {
        throw new PatternError(
            `mixed-case token '${
                name}' in <set>; write lower_snake_case for <set> ids or UPPER_SNAKE_CASE for Unicode character names`,
            start);
      }
      return resolveClass(name, start);
    }
    if (ch > 0x7F) {
      throw new PatternError(
          bareCharNotAllowedMessage(ch, '<set>', scriptTag), i);
    }
    throw new PatternError(
        '<set> operand must be \'[...]\' (characters/ranges or [sc=..., gc=..., jt=...]), a lower_snake_case <set> id, an UPPER_SNAKE_CASE character name, or U+XXXX',
        i);
  }

  function parseExpr() {
    let cur = parseTerm();
    for (;;) {
      skipWs();
      if (i >= cps.length) break;
      const op = cps[i];
      if (op === 0x28 || op === 0x29) {
        throw new PatternError(
            'parentheses are not allowed in <set> value; sets evaluate left to right',
            i);
      }
      if (op === 0x2B) {  // '+'
        throw new PatternError(
            'use \'|\' instead of \'+\' for union in <set>', i);
      }
      if (op !== 0x7C && op !== 0x2D) {  // '|' or '-'
        throw new PatternError(
            `expected '|' or '-' between <set> operands, got '${chr(op)}'`, i);
      }
      i++;
      const rhs = parseTerm();
      if (cur.known && rhs.known) {
        cur = {
          known: true,
          set: op === 0x2D ? setDiff(cur.set, rhs.set) :
                             setUnion(cur.set, rhs.set)
        };
      } else {
        cur = {known: false, set: null};
      }
    }
    return cur;
  }

  skipWs();
  if (i >= cps.length) throw new PatternError('empty <set> value', 0);
  const res = parseExpr();
  skipWs();
  if (i < cps.length) {
    throw new PatternError(
        `unexpected trailing text '${fromCps(cps, i)}' in <set> value`, i);
  }
  if (res.known && res.set.length === 0) {
    throw new PatternError(
        `<set> '${raw.trim()}' resolves to the empty set`, 0);
  }
  return res;
}

/**
 * Tokenizes a Layer-2 sequence pattern or `to="..."` value, keeping code-point
 * offsets.
 * @param {*} raw
 * @return {*}
 */
function tokenizePattern(raw) {
  const cps = toCps(raw);
  const toks = [];
  let i = 0;
  while (i < cps.length) {
    const c = cps[i];
    if (isSpace(c)) {
      i++;
      continue;
    }
    if (c === 0x5B) {  // '['
      const start = i;
      let j = i + 1;
      while (j < cps.length && cps[j] !== 0x5D) {
        if (cps[j] === 0x5B) {
          throw new PatternError(
              'nested \'[\' inside \'[...]\'; write set operations outside \'[...]\'',
              j);
        }
        j++;
      }
      if (j >= cps.length) {
        throw new PatternError('unterminated \'[\' in \'[...]\'', start);
      }
      toks.push({
        kind: 'bracket',
        text: fromCps(cps, start, j + 1),
        idx: start,
      });
      i = j + 1;
      continue;
    }
    if (c === 0x7B) {  // '{'
      const start = i;
      let j = i + 1;
      while (j < cps.length && cps[j] !== 0x7D) j++;
      const end = j < cps.length ? j + 1 : cps.length;
      toks.push({
        kind: 'brace',
        text: fromCps(cps, start, end),
        idx: start,
      });
      i = end;
      continue;
    }
    if (c === 0x55 && i + 2 < cps.length && cps[i + 1] === 0x2B &&
        isIdPart(cps[i + 2])) {
      const esc = readUPlusScalar(cps, i, 'pattern');
      toks.push({
        kind: 'esc',
        text: fromCps(cps, i, esc.next),
        cp: esc.cp,
        idx: i,
      });
      i = esc.next;
      continue;
    }
    if (c === 0x75 && i + 2 < cps.length && cps[i + 1] === 0x2B &&
        isIdPart(cps[i + 2])) {
      throw new PatternError(
          'codepoint notation must use uppercase \'U+\' (e.g. U+0916)', i);
    }
    if (isIdStart(c)) {
      const start = i;
      while (i < cps.length && isIdPart(cps[i])) i++;
      toks.push({kind: 'id', text: fromCps(cps, start, i), idx: start});
      continue;
    }
    if (c === 0x28 || c === 0x29 || c === 0x7C || c === 0x3F || c === 0x2A ||
        c === 0x2B) {
      toks.push({kind: 'op', text: chr(c), idx: i});
      i++;
      continue;
    }
    toks.push({kind: 'ch', text: chr(c), cp: c, idx: i});
    i++;
  }
  return toks;
}

const MAX_DECL_CHAIN_DEPTH = 256;

/**
 * Parses a Layer-2 sequence pattern into an AST (`Character ⊂ Set ⊂ Pattern`):
 *   {k: 'lit', cp, charName?} | {k: 'litDefer', name}
 *   | {k: 'set', set, name} | {k: 'setDefer', text}
 *   | {k: 'ref', name} | {k: 'EDGE', idx} | {k: 'START'} | {k: 'END'}
 *   | {k: 'cat', items} | {k: 'alt', parts} | {k: 'q', inner, op}
 *
 * The surface grammar is flat (§6.2): alternatives separated by `|`, each a
 * plain sequence of atoms (including inline `[...]` character-list/range sets)
 * that may carry `?`, `*`, or `+`. Parentheses are rejected, so multi-character
 * nesting happens only through named `<pattern>`s:
 *   `(VIRAMA SIGN_AA)+`  ->  `<pattern id="virama_aa" match="VIRAMA SIGN_AA"/>`
 *                            and `match="virama_aa+"`
 *
 * Authors write the single boundary anchor `EDGE` directly in `lookbehind=`,
 * `lookahead=`, `<reject match=>`, or inside a `<pattern>` declaration (such as
 * `<pattern id="boundary" match="standalone | EDGE"/>`). `resolveEdgeAst` and
 * `lowerEdgeSymbolic` validate every `EDGE` position against its rule context
 * and lower it to the engine's two directed anchors, `START` and `END`, which
 * only that lowered form (`internal`) may contain:
 *   reject     `EDGE mark`    ->  `START mark`       ({k: 'START'})
 *   lookahead  `boundary`     ->  `standalone | END` ({k: 'END'})
 * @param {*} raw
 * @param {*} resolveName
 * @param {*} where
 * @param {?string=} scriptTag
 * @param {boolean=} allowDefer
 * @param {boolean=} internal True for the engine's lowered form, the only
 *     one in which `START` and `END` are read.
 * @param {?Map<string, ?number>=} charAliases
 * @param {*=} charOpts
 * @return {*}
 */
function parseSeqPattern(
    raw, resolveName, where, scriptTag, allowDefer, internal, charAliases,
    charOpts) {
  const toks = tokenizePattern(raw);
  let pos = 0;
  const peek = () => (pos < toks.length ? toks[pos] : null);

  function parseAlt() {
    const parts = [parseCat()];
    while (peek() && peek().kind === 'op' && peek().text === '|') {
      pos++;
      parts.push(parseCat());
    }
    return parts.length === 1 ? parts[0] : {k: 'alt', parts};
  }

  function parseCat() {
    const items = [];
    while (peek() && !(peek().kind === 'op' && peek().text === '|')) {
      items.push(parseQuant());
    }
    if (!items.length) {
      const t = peek();
      throw new PatternError(
          `${where}: empty sequence`, t ? t.idx : raw.length);
    }
    return items.length === 1 ? items[0] : {k: 'cat', items};
  }

  function parseQuant() {
    let node = parseAtom();
    if (peek() && peek().kind === 'op' &&
        (peek().text === '?' || peek().text === '*' || peek().text === '+')) {
      const op = peek().text;
      const opIdx = peek().idx;
      if (node.k === 'EDGE' || node.k === 'START' || node.k === 'END') {
        throw new PatternError(
            `${where}: boundary anchor '${node.k}' cannot carry quantifier '${
                op}'`,
            opIdx);
      }
      if (astContainsEdge(node)) {
        throw new PatternError(
            `${where}: quantifier '${
                op}' cannot wrap a <pattern> that contains EDGE`,
            opIdx);
      }
      pos++;
      node = {k: 'q', inner: node, op};
      if (peek() && peek().kind === 'op' &&
          (peek().text === '?' || peek().text === '*' || peek().text === '+')) {
        throw new PatternError(
            `${where}: stacked quantifier '${op}${
                peek().text}' is not allowed (non-greedy and possessive quantifiers are not supported)`,
            peek().idx);
      }
    }
    return node;
  }

  function parseAtom() {
    const t = peek();
    pos++;
    if (t.kind === 'op' && t.text === '(' && peek() && peek().kind === 'op' &&
        peek().text === '?') {
      throw new PatternError(
          `${where}: '(?' lookaround/modifier groups are not allowed`, t.idx);
    }
    if (t.kind === 'op' && (t.text === '(' || t.text === ')')) {
      throw new PatternError(
          `${where}: parentheses are not allowed in sequence patterns; name the group with its own <pattern> (or a <set> / '[...]' for a choice of single characters)`,
          t.idx);
    }
    if (t.kind === 'bracket') {
      const brCps = toCps(t.text);
      if (isBracketPropExpr(brCps, 0)) {
        throw new PatternError(
            `${where}: Unicode property expression '${
                t.text}' is only allowed inside <set value="..."/>; declare a named <set id="..." value="${
                t.text}"/> in <definitions>`,
            t.idx);
      }
      let sub;
      try {
        sub = parseBracketLiteral(
            brCps, 0, scriptTag || null, Boolean(allowDefer),
            charAliases, charOpts);
      } catch (ex) {
        if (ex instanceof PatternError) {
          const msg = ex.message.startsWith(where + ': ') ?
              ex.message :
              `${where}: ${ex.message}`;
          throw new PatternError(
              msg, (typeof ex.idx === 'number' ? ex.idx : 0) + t.idx);
        }
        throw ex;
      }
      if (!sub.deferred && sub.set.length === 0) {
        throw new PatternError(`${where}: empty '[]' set`, t.idx);
      }
      return sub.deferred ? {k: 'setDefer', text: t.text} :
                            {k: 'set', set: sub.set, name: null};
    }
    if (t.kind === 'brace') {
      const suggested =
          t.text.startsWith('{') && t.text.endsWith('}') && t.text.includes('=') ?
          `[${t.text.slice(1, -1)}]` :
          '[sc=..., gc=..., jt=...]';
      throw new PatternError(
          `${where}: curly braces '${
              t.text}' are not used; declare a named <set id="..." value="${
              suggested}"/> in <definitions>`,
          t.idx);
    }
    if (t.kind === 'esc') {
      // Character ⊂ Set ⊂ Pattern: U+XXXX denotes a single Character.
      return {k: 'lit', cp: t.cp};
    }
    if (t.kind === 'id') {
      if (internal && (t.text === 'START' || t.text === 'END')) {
        return {k: t.text};
      }
      if (t.text === 'EDGE') {
        return {k: 'EDGE', idx: t.idx};
      }
      if (RESERVED.has(t.text)) {
        throw new PatternError(
            `${where}: ${retiredAnchorMessage(t.text)}`, t.idx);
      }
      if (t.text === 'ANY') {
        throw new PatternError(
            `${where}: 'ANY' wildcard is not supported in sequence patterns; use an explicit repertoire <set> or <keep>`,
            t.idx);
      }
      if (UPPER_CHAR_RE.test(t.text)) {
        const cp = resolveCharToken(
            t.text, scriptTag || null,
            makeCharResolveOpts(t.idx, allowDefer, charAliases, charOpts));
        return cp === null ? {k: 'litDefer', name: t.text} :
                             {k: 'lit', cp, charName: t.text};
      }
      if (!LOWER_ID_RE.test(t.text)) {
        throw new PatternError(
            `${where}: mixed-case token '${
                t.text}'; write lower_snake_case for <set>/<pattern> ids or UPPER_SNAKE_CASE for Unicode character names`,
            t.idx);
      }
      return resolveName(t.text, t.idx);
    }
    if (t.kind === 'ch' && t.cp > 0x7F) {
      throw new PatternError(
          `${where}: bare literal character '${t.text}' [U+${
              hex4(
                  t.cp)}] is not allowed in sequence patterns; write its UPPER_SNAKE_CASE character name, ${
              uPlus(t.cp)}, or a <set> id`,
          t.idx);
    }
    if (t.kind === 'ch' && t.cp === 0x24) {
      throw new PatternError(
          `${where}: '$' is not allowed in sequence patterns (write the bare id, or EDGE for the start/end of the text)`,
          t.idx);
    }
    if (t.kind === 'ch' && t.cp === 0x5D) {
      throw new PatternError(
          `${where}: unmatched ']' in sequence pattern`, t.idx);
    }
    if (t.kind === 'ch' && t.cp === 0x5C) {
      rejectBackslashEscape(cps, t.idx, 'sequence patterns');
    }
    if (t.kind === 'ch' && t.cp === 0x7D) {
      throw new PatternError(
          `${where}: curly braces '{...}' are not used; declare property sets as '[sc=..., gc=..., jt=...]' inside <set value="..."/>`,
          t.idx);
    }
    throw new PatternError(
        `${where}: token '${
            t.text}' is not allowed in sequence patterns; only <set>/<pattern> ids, '[...]' character sets, UPPER_SNAKE_CASE character names, U+XXXX, EDGE, |, and ? * + are allowed`,
        t.idx);
  }

  if (!toks.length) throw new PatternError(`${where}: empty pattern`, 0);
  const ast = parseAlt();
  if (peek())
    throw new PatternError(
        `${where}: unexpected token '${peek().text}'`, peek().idx);
  return ast;
}

/**
 * True iff `node` contains an `EDGE` anchor (directly or via a tagged ref).
 * @param {*} node
 * @return {boolean}
 */
function astContainsEdge(node) {
  if (!node) return false;
  switch (node.k) {
    case 'EDGE':
      return true;
    case 'ref':
      return Boolean(node.hasEdge);
    case 'cat':
      return node.items.some(astContainsEdge);
    case 'alt':
      return node.parts.some(astContainsEdge);
    case 'q':
      return astContainsEdge(node.inner);
    default:
      return false;
  }
}

/**
 * True iff `node` can match zero real characters. Anchors (`EDGE`, `START`,
 * `END`) consume zero characters, so `<reject match="EDGE"/>` and
 * `<reject match="boundary"/>` (where `boundary = standalone | EDGE`) both
 * have `canMatchEmpty === true` and are rejected by rule-match validation.
 * @param {*} node
 * @return {boolean}
 */
function canMatchEmpty(node) {
  switch (node.k) {
    case 'lit':
    case 'litDefer':
    case 'setDefer':
    // An empty set, compile()'s placeholder for a <set> that failed to
    // evaluate, matches nothing at all, so it cannot match "" either.
    case 'set':
      return false;
    case 'ref':
      return Boolean(node.canMatchEmpty);
    case 'EDGE':
    case 'START':
    case 'END':
      return true;
    case 'cat':
      return node.items.every(canMatchEmpty);
    case 'alt':
      return node.parts.some(canMatchEmpty);
    case 'q':
      return node.op === '?' || node.op === '*' || canMatchEmpty(node.inner);
    default:
      return false;
  }
}

/**
 * True iff `node` can match the empty string without being anchored by `EDGE`
 * (or `START`/`END`). Used to validate `<pattern>` declarations so
 * `<pattern id="boundary" match="standalone | EDGE"/>` is allowed while
 * `<pattern id="opt" match="KA?"/>` and `<pattern id="bad" match="KA? | EDGE"/>`
 * remain statically rejected.
 * @param {*} node
 * @return {boolean}
 */
function canMatchUnanchoredEmpty(node) {
  switch (node.k) {
    case 'lit':
    case 'litDefer':
    case 'setDefer':
    case 'set':
    case 'ref':
    case 'EDGE':
    case 'START':
    case 'END':
      return false;
    case 'cat':
      return node.items.every(canMatchUnanchoredEmpty);
    case 'alt':
      return node.parts.some(canMatchUnanchoredEmpty);
    case 'q':
      return node.op === '?' || node.op === '*' ||
          canMatchUnanchoredEmpty(node.inner);
    default:
      return false;
  }
}

/**
 * Reports which text boundaries a rule attribute may reference via `EDGE`
 * (§6.2):
 *   lookbehind         start of the text (`{start: true, end: false}`)
 *   lookahead          end of the text (`{start: false, end: true}`)
 *   <reject match=>    start when `lookbehind` is absent; end when `lookahead`
 *                      is absent
 * `<keep match=>`, `<replace match=>`, and `<accept match=>` never see an edge.
 * @param {string} tag
 * @param {string} attr
 * @param {?Object=} rawAttrs
 * @return {{start: boolean, end: boolean}}
 */
function edgesSeenBy(tag, attr, rawAttrs) {
  const rejectPattern = tag === 'reject' && attr === 'match';
  return {
    start: attr === 'lookbehind' ||
        (rejectPattern && !(rawAttrs && rawAttrs.lookbehind !== undefined)),
    end: attr === 'lookahead' ||
        (rejectPattern && !(rawAttrs && rawAttrs.lookahead !== undefined)),
  };
}

/**
 * Validates that every `EDGE` inside a `<pattern>` declaration is neither
 * wrapped in a quantifier, placed strictly between real characters
 * (`KA EDGE KHA`), nor duplicated adjacently (`EDGE EDGE`). Context direction
 * (`START` vs `END`) is checked later when the pattern is used in a rule.
 * @param {*} node
 * @param {string} where
 * @param {number=} prevMaxLen
 * @param {number=} nextMaxLen
 * @param {boolean=} prevHasEdge
 * @param {boolean=} nextHasEdge
 */
function validatePatternEdge(
    node, where, prevMaxLen = 0, nextMaxLen = 0, prevHasEdge = false,
    nextHasEdge = false) {
  if (!node || !astContainsEdge(node)) return;
  if (node.k === 'EDGE' || (node.k === 'ref' && node.hasEdge)) {
    const idx = typeof node.idx === 'number' ? node.idx : 0;
    if (prevMaxLen > 0 && nextMaxLen > 0) {
      throw new PatternError(
          `${where}: EDGE can only appear at the start or end of a sequence, not between characters`,
          idx);
    }
    if ((prevMaxLen === 0 && prevHasEdge) ||
        (nextMaxLen === 0 && nextHasEdge)) {
      throw new PatternError(
          `${where}: duplicate adjacent EDGE anchor`, idx);
    }
    return;
  }
  if (node.k === 'alt') {
    for (const p of node.parts) {
      validatePatternEdge(
          p, where, prevMaxLen, nextMaxLen, prevHasEdge, nextHasEdge);
    }
    return;
  }
  if (node.k === 'cat') {
    const n = node.items.length;
    const maxLens = node.items.map(it => astMinMaxLen(it).max);
    const hasEdges = node.items.map(astContainsEdge);
    for (let i = 0; i < n; i++) {
      let leftMax = prevMaxLen;
      let leftEdge = prevHasEdge;
      for (let j = 0; j < i; j++) {
        leftMax = (leftMax === Infinity || maxLens[j] === Infinity) ?
            Infinity :
            leftMax + maxLens[j];
        if (hasEdges[j]) leftEdge = true;
      }
      let rightMax = nextMaxLen;
      let rightEdge = nextHasEdge;
      for (let j = i + 1; j < n; j++) {
        rightMax = (rightMax === Infinity || maxLens[j] === Infinity) ?
            Infinity :
            rightMax + maxLens[j];
        if (hasEdges[j]) rightEdge = true;
      }
      validatePatternEdge(
          node.items[i], where, leftMax, rightMax, leftEdge, rightEdge);
    }
    return;
  }
  if (node.k === 'q') {
    throw new PatternError(
        `${where}: quantifier '${node.op}' cannot wrap EDGE`, 0);
  }
}

/**
 * Validates every `EDGE` anchor in `node` against rule context `sees` (from
 * `edgesSeenBy`) and lowers each `{k: 'EDGE'}` to `{k: 'START'}` or `{k: 'END'}`.
 *
 * Examples:
 * - `lookahead="standalone | EDGE"` -> `alt([standalone, {k: 'END'}])`
 * - `lookbehind="EDGE KA"` -> `cat([{k: 'START'}, KA])`
 * - `lookahead="EDGE KA"` -> throws `PatternError` (characters follow EDGE)
 * - `<reject match="EDGE KA EDGE"/>` -> `cat([{k: 'START'}, KA, {k: 'END'}])`
 * @param {*} node
 * @param {{start: boolean, end: boolean}} sees
 * @param {string} where
 * @param {*=} ctxMeta Optional `{tag, attr, rawAttrs}` for tailored messages.
 * @param {number=} prevMaxLen
 * @param {number=} nextMaxLen
 * @param {boolean=} prevHasEdge
 * @param {boolean=} nextHasEdge
 * @return {*}
 */
function resolveEdgeAst(
    node, sees, where, ctxMeta = null, prevMaxLen = 0, nextMaxLen = 0,
    prevHasEdge = false, nextHasEdge = false) {
  if (!node || !astContainsEdge(node)) return node;
  if (node.k === 'EDGE') {
    const idx = typeof node.idx === 'number' ? node.idx : 0;
    if (!sees.start && !sees.end) {
      const tagLabel = ctxMeta && ctxMeta.tag ? `<${ctxMeta.tag} match=>` :
                                                'this attribute';
      throw new PatternError(
          `${where}: EDGE is not allowed in ${
              tagLabel}; use EDGE only in lookbehind=, lookahead=, <reject match=>, or <pattern>`,
          idx);
    }
    if (prevMaxLen > 0 && nextMaxLen > 0) {
      throw new PatternError(
          `${where}: EDGE can only appear at the start or end of a sequence, not between characters`,
          idx);
    }
    const canStart = sees.start && prevMaxLen === 0 && !prevHasEdge;
    const canEnd = sees.end && nextMaxLen === 0 && !nextHasEdge;
    if (canStart && !canEnd) return {k: 'START'};
    if (canEnd && !canStart) return {k: 'END'};
    if (canStart && canEnd) {
      throw new PatternError(
          `${where}: EDGE alone without characters or direction is ambiguous`,
          idx);
    }
    if ((prevMaxLen === 0 && prevHasEdge) ||
        (nextMaxLen === 0 && nextHasEdge)) {
      throw new PatternError(
          `${where}: duplicate adjacent EDGE anchor`, idx);
    }
    if (ctxMeta && ctxMeta.tag === 'reject' && ctxMeta.attr === 'match') {
      if (prevMaxLen === 0 && !sees.start) {
        throw new PatternError(
            `${where}: EDGE cannot appear at the start of <reject match=> when lookbehind= is present; place EDGE in lookbehind= instead`,
            idx);
      }
      if (nextMaxLen === 0 && !sees.end) {
        throw new PatternError(
            `${where}: EDGE cannot appear at the end of <reject match=> when lookahead= is present; place EDGE in lookahead= instead`,
            idx);
      }
    }
    if (sees.start && !sees.end) {
      throw new PatternError(
          `${where}: EDGE in lookbehind= can only appear at the left end of a branch (no characters may precede EDGE)`,
          idx);
    }
    if (sees.end && !sees.start) {
      throw new PatternError(
          `${where}: EDGE in lookahead= can only appear at the right end of a branch (no characters may follow EDGE)`,
          idx);
    }
    throw new PatternError(`${where}: invalid EDGE placement`, idx);
  }
  if (node.k === 'alt') {
    return {
      k: 'alt',
      parts: node.parts.map(
          p => resolveEdgeAst(
              p, sees, where, ctxMeta, prevMaxLen, nextMaxLen, prevHasEdge,
              nextHasEdge)),
    };
  }
  if (node.k === 'cat') {
    const n = node.items.length;
    const maxLens = node.items.map(it => astMinMaxLen(it).max);
    const hasEdges = node.items.map(astContainsEdge);
    const out = [];
    for (let i = 0; i < n; i++) {
      let leftMax = prevMaxLen;
      let leftEdge = prevHasEdge;
      for (let j = 0; j < i; j++) {
        leftMax = (leftMax === Infinity || maxLens[j] === Infinity) ?
            Infinity :
            leftMax + maxLens[j];
        if (hasEdges[j]) leftEdge = true;
      }
      let rightMax = nextMaxLen;
      let rightEdge = nextHasEdge;
      for (let j = i + 1; j < n; j++) {
        rightMax = (rightMax === Infinity || maxLens[j] === Infinity) ?
            Infinity :
            rightMax + maxLens[j];
        if (hasEdges[j]) rightEdge = true;
      }
      out.push(resolveEdgeAst(
          node.items[i], sees, where, ctxMeta, leftMax, rightMax, leftEdge,
          rightEdge));
    }
    return {k: 'cat', items: out};
  }
  if (node.k === 'q') {
    throw new PatternError(
        `${where}: quantifier '${node.op}' cannot wrap EDGE`, 0);
  }
  return node;
}

// Inlined <pattern> references are shared sub-trees, so an expanded pattern
// can be exponentially larger than its source (P1 = "P0 P0", P2 = "P1 P1",
// ...).
const MAX_PATTERN_NODES = 100000;

const MAX_EXPANDED_AST_DEPTH = 256;

const astSizeMemo = new WeakMap();

const astDepthMemo = new WeakMap();

/**
 * Returns and memoizes the total node count of pattern AST `node`.
 * @param {*} node
 * @return {number}
 */
function astSize(node) {
  let n = astSizeMemo.get(node);
  if (n === undefined) {
    n = 1;
    if (node.k === 'cat') {
      for (const c of node.items) n += astSize(c);
    } else if (node.k === 'alt') {
      for (const p of node.parts) n += astSize(p);
    } else if (node.k === 'q') {
      n += astSize(node.inner);
    }
    astSizeMemo.set(node, n);
  }
  return n;
}

/**
 * Returns and memoizes the maximum tree depth of pattern AST `node`.
 * @param {*} node
 * @return {number}
 */
function astDepth(node) {
  let d = astDepthMemo.get(node);
  if (d === undefined) {
    d = 1;
    let md = 0;
    if (node.k === 'cat') {
      for (const c of node.items) { const child = astDepth(c); if(child > md) md = child; }
    } else if (node.k === 'alt') {
      for (const p of node.parts) { const child = astDepth(p); if(child > md) md = child; }
    } else if (node.k === 'q') {
      md = astDepth(node.inner);
    }
    d += md;
    astDepthMemo.set(node, d);
  }
  return d;
}

/** Throws a `PatternError` if `ast` exceeds node count or recursion caps. */
function checkPatternSize(ast, where) {
  if (astSize(ast) > MAX_PATTERN_NODES) {
    throw new PatternError(
        `${where}: expands to more than ${
            MAX_PATTERN_NODES} elements once <pattern> references are inlined`,
        0);
  }
  if (astDepth(ast) > MAX_EXPANDED_AST_DEPTH) {
    throw new PatternError(
        `${where}: exceeds maximum AST recursion depth of ${MAX_EXPANDED_AST_DEPTH}`,
        0);
  }
}

/**
 * Parses `<replace ... to="…"/>` replacement outputs (`Character*`):
 * accepts zero or more space-separated `UPPER_SNAKE_CASE` Unicode character
 * names or `U+XXXX` codepoints, rejecting `[...]` sets, `<set>` ids, and
 * `<pattern>` ids.
 * @param {string} raw
 * @param {?string=} scriptTag
 * @param {boolean=} allowDefer
 * @param {string=} where
 * @param {?Map<string, ?number>=} charAliases
 * @param {*=} charOpts
 * @return {{cps: !Array<number>, deferred: boolean}}
 */
function parseReplaceTo(raw, scriptTag, allowDefer, where, charAliases, charOpts) {
  const toks = tokenizePattern(raw);
  const out = [];
  let deferred = false;
  for (const t of toks) {
    if (t.kind === 'bracket') {
      throw new PatternError(
          `${where}: '[...]' sets are not allowed in to=; write space-separated Character tokens`,
          t.idx);
    } else if (t.kind === 'brace') {
      throw new PatternError(
          `${where}: curly braces '{...}' are not allowed in to=; write space-separated Character tokens`,
          t.idx);
    } else if (t.kind === 'esc') {
      out.push(t.cp);
    } else if (t.kind === 'id') {
      if (RESERVED.has(t.text)) {
        throw new PatternError(
            `${where}: reserved '${t.text}' is not allowed in to=`, t.idx);
      }
      if (UPPER_CHAR_RE.test(t.text)) {
        const cp = resolveCharToken(
            t.text, scriptTag || null,
            makeCharResolveOpts(t.idx, allowDefer, charAliases, charOpts));
        if (cp === null)
          deferred = true;
        else
          out.push(cp);
      } else {
        throw new PatternError(
            `${where}: '${
                t.text}' in to= is not a Character token; write UPPER_SNAKE_CASE character names (e.g. ANUSVARA) or U+XXXX`,
            t.idx);
      }
    } else if (t.kind === 'ch' && t.cp > 0x7F) {
      throw new PatternError(
          `${where}: bare literal character '${t.text}' [U+${
              hex4(
                  t.cp)}] is not allowed in to=; write its UPPER_SNAKE_CASE character name or ${
              uPlus(t.cp)}`,
          t.idx);
    } else if (t.kind === 'ch' && t.cp === 0x5C) {
      throw new PatternError(
          `${where}: backslash escapes are not used in to=; write U+XXXX (e.g. U+0916) or an UPPER_SNAKE_CASE character name`,
          t.idx);
    } else {
      throw new PatternError(
          `${where}: invalid token '${t.text}' in to="${
              raw}"; to= accepts only "" or space-separated Character tokens (UPPER_SNAKE_CASE names or U+XXXX)`,
          t.idx);
    }
  }
  return {cps: out, deferred};
}

// ===========================================================================
// 6. <orthography> file parsing, static validation, and inheritance.

/**
 * Wraps parsed XML element `el` into an annotated declaration/rule record.
 * @param {*} el
 * @param {*} src
 * @param {number=} ord
 * @return {!Object}
 */
function makeElemRecord(el, src, ord) {
  const a = Object.create(null);
  const at = Object.create(null);
  for (const attr of el.attrs) {
    a[attr.name] = attr.value;
    at[attr.name] = attr;
  }
  return {
    tag: el.name,
    a,
    at,
    off: el.off,
    ord: typeof ord === 'number' ? ord : 0,
    line: src ? src.pos(el.off).line : 1,
    src,
    script: null,
    stage: 0,
    prev: null,
  };
}

/**
 * Shallow-clones element record `rec`, optionally replacing `prev`.
 * @param {!Object} rec
 * @param {?Object=} prev
 * @return {!Object}
 */
function cloneElemRecord(rec, prev) {
  return {
    tag: rec.tag,
    a: Object.assign(Object.create(null), rec.a),
    at: rec.at,
    off: rec.off,
    ord: rec.ord,
    line: rec.line,
    src: rec.src,
    script: rec.script || null,
    stage: typeof rec.stage === 'number' ? rec.stage : 0,
    prev: prev !== undefined ? prev :
                               (rec.prev ? cloneElemRecord(rec.prev) : null),
  };
}

/**
 * Clones a parsed `<orthography>` record and its rule/declaration lists.
 * @param {!Object} orth
 * @return {!Object}
 */
function cloneOrth(orth) {
  return {
    id: orth.id || null,
    parent: orth.parent || null,
    unicodeVersion: orth.unicodeVersion || null,
    metaOffs: orth.metaOffs ? Object.assign({}, orth.metaOffs) : null,
    script: orth.script || null,
    declaredScript: Boolean(orth.declaredScript),
    nextStage: typeof orth.nextStage === 'number' ? orth.nextStage : 1,
    names: orth.names.map(e => cloneElemRecord(e)),
    wf: orth.wf.map(e => cloneElemRecord(e)),
    vn: orth.vn.map(e => cloneElemRecord(e)),
    rn: orth.rn.map(e => cloneElemRecord(e)),
    in: orth.in.map(e => cloneElemRecord(e)),
    sk: (orth.sk || []).map(e => cloneElemRecord(e)),
    declaredBlocks: {
      defs: Boolean(orth.declaredBlocks && orth.declaredBlocks.defs),
      wf: Boolean(orth.declaredBlocks && orth.declaredBlocks.wf),
      vn: Boolean(orth.declaredBlocks && orth.declaredBlocks.vn),
      rn: Boolean(orth.declaredBlocks && orth.declaredBlocks.rn),
      in: Boolean(orth.declaredBlocks && orth.declaredBlocks.in),
      sk: Boolean(orth.declaredBlocks && orth.declaredBlocks.sk),
    },
    errors: (orth.errors || []).slice(),
    src: orth.src,
  };
}

const ORTH_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const UNICODE_VER_RE = /^\d+\.\d+(?:\.\d+)?$/;

/**
 * Validates and extracts `<orthography>` header attributes (`id`, `parent`,
 * `unicodeVersion`), pushing any schema diagnostics to `errors`.
 * Examples:
 * - `<orthography id="Deva" unicodeVersion="17.0">` -> `{orthId: 'Deva',
 *   orthParent: null, orthUnicodeVersion: '17.0', ...}`
 * - `<orthography id="sd" parent="Deva">` -> `{orthId: 'sd',
 *   orthParent: 'Deva', orthUnicodeVersion: null, ...}`
 * - `<orthography id="hi" unicodeVersion="17.0">` -> records an ISO 15924 root
 *   id error because root `id` lacks `parent=` and is not a 4-letter script id.
 * @param {!Object} orthEl
 * @param {!Object} src
 * @param {!Array<!Object>} errors
 * @return {{orthId: ?string, orthParent: ?string, orthUnicodeVersion: ?string,
 *     metaOffs: !Object}}
 */
function validateOrthographyAttrs(orthEl, src, errors) {
  let orthId = null;
  let orthParent = null;
  let orthUnicodeVersion = null;
  const metaOffs = {
    orth: orthEl.off,
    id: null,
    parent: null,
    unicodeVersion: null,
  };
  for (const attr of orthEl.attrs) {
    if (attr.name === 'id') {
      const v = attr.value.trim();
      metaOffs.id = attr.valueOff;
      if (!ORTH_ID_RE.test(v)) {
        errors.push(mkErr(
            src, attr.valueOff,
            `invalid id "${attr.value}" on <orthography> (expected e.g. "Deva" or "hi")`));
      } else {
        orthId = v;
      }
    } else if (attr.name === 'parent') {
      const v = attr.value.trim();
      metaOffs.parent = attr.valueOff;
      if (!ORTH_ID_RE.test(v)) {
        errors.push(mkErr(
            src, attr.valueOff,
            `invalid parent "${attr.value}" on <orthography> (expected e.g. "Deva")`));
      } else {
        orthParent = v;
      }
    } else if (attr.name === 'unicodeVersion') {
      const v = attr.value.trim();
      metaOffs.unicodeVersion = attr.valueOff;
      if (!UNICODE_VER_RE.test(v)) {
        errors.push(mkErr(
            src, attr.valueOff,
            `invalid unicodeVersion "${attr.value}" on <orthography> (expected e.g. "17.0")`));
      } else {
        orthUnicodeVersion = v;
      }
    } else if (attr.name === 'applyNfc') {
      errors.push(mkErr(
          src, attr.off,
          'attribute "applyNfc" has been removed from <orthography> (all profiles run on Unicode NFC; use <keep match="CGJ"/> for intentional mark-order preservation)'));
    } else {
      errors.push(mkErr(
          src, attr.off, `unknown attribute '${attr.name}' on <orthography>`));
    }
  }
  if (!orthId && metaOffs.id === null) {
    errors.push(mkErr(
        src, orthEl.off,
        'missing required attribute "id" on <orthography> (use a 4-letter ISO 15924 script id like id="Deva" on a root, or a locale id like id="hi" with parent="Deva")'));
  }
  if (orthId && !orthParent && metaOffs.parent === null &&
      !isSupportedIsoScript(orthId)) {
    errors.push(mkErr(
        src, metaOffs.id !== null ? metaOffs.id : orthEl.off,
        `root <orthography id="${
            orthId}"> (without parent=) must be a 4-letter ISO 15924 script id (e.g. "Deva", "Arab", "Cyrl", "Sinh", "Tibt"); this script id derives short character names`));
  }
  if (!orthParent && metaOffs.parent === null && !orthUnicodeVersion &&
      metaOffs.unicodeVersion === null) {
    errors.push(mkErr(
        src, orthEl.off,
        'missing required attribute "unicodeVersion" on root <orthography> (without parent=; e.g. unicodeVersion="17.0")'));
  }
  if (orthId && orthParent && orthId === orthParent) {
    errors.push(mkErr(
        src, metaOffs.parent !== null ? metaOffs.parent : orthEl.off,
        `<orthography id="${orthId}"> cannot name itself as parent`));
  }
  if (orthParent && orthUnicodeVersion) {
    errors.push(mkErr(
        src,
        metaOffs.unicodeVersion !== null ? metaOffs.unicodeVersion : orthEl.off,
        'unicodeVersion is only allowed on root <orthography> elements without parent='));
  }
  return {
    orthId,
    orthParent,
    orthUnicodeVersion,
    metaOffs,
  };
}

/**
 * Parses `<orthography>` XML into an intermediate representation and errors.
 * @param {string} xml
 * @param {*=} opts
 * @return {!Object}
 */
function parseOrthographyImpl(xml, opts) {
  const label = (opts && opts.origin) || null;
  const src = new Source(String(xml || ''), label);
  const errors = [];

  let docRoot;
  try {
    docRoot = parseXmlDocument(src.text);
  } catch (e) {
    if (e instanceof XmlError) {
      return {ok: false, orth: null, errors: [mkErr(src, e.off, e.message)]};
    }
    throw e;
  }

  let orthEl = null;
  let identityScript = null;
  let identityLang = null;
  let identityTerritory = null;
  if (docRoot.name === 'orthography') {
    orthEl = docRoot;
  } else if (docRoot.name === 'ldml') {
    const idEls = docRoot.children.filter(ch => ch && ch.name === 'identity');
    for (const idEl of idEls) {
      for (const sub of idEl.children) {
        if (!sub || !sub.name || !sub.attrs) continue;
        const tAttr = sub.attrs.find(a => a.name === 'type');
        if (!tAttr || !tAttr.value) continue;
        if (sub.name === 'script')
          identityScript = tAttr.value;
        else if (sub.name === 'language')
          identityLang = tAttr.value;
        else if (sub.name === 'territory')
          identityTerritory = tAttr.value;
      }
    }
    const found = docRoot.children.filter(ch => ch.name === 'orthography');
    if (found.length === 0) {
      return {
        ok: false,
        orth: null,
        errors: [mkErr(src, docRoot.off, '<ldml> has no <orthography> element')]
      };
    }
    if (found.length > 1) {
      errors.push(mkErr(
          src, found[1].off,
          'only one <orthography> element is allowed in <ldml>'));
    }
    orthEl = found[0];
  } else {
    return {
      ok: false,
      orth: null,
      errors: [mkErr(
          src, docRoot.off, `expected <orthography>, got <${docRoot.name}>`)],
    };
  }

  const {
    orthId,
    orthParent,
    orthUnicodeVersion,
    metaOffs,
  } = validateOrthographyAttrs(orthEl, src, errors);

  const rootScriptId =
      (!orthParent && orthId && isSupportedIsoScript(orthId)) ? orthId : null;
  const identityLocaleHint = identityLang ?
      (identityTerritory ? `${identityLang}_${identityTerritory}` :
                           identityLang) :
      null;
  // A script is declared only from an explicit script option, a root 4-letter
  // script id, `<identity><script>`, or a direct script `parent="Deva"` —
  // never from language likely-subtag guesses on `orthId`/`orthParent` (so
  // 3-level `Deva -> sd -> sd_kutch` inherits `Deva` rather than guessing `Arab`,
  // and defers script-dependent `[E - OE]` ranges until `compile()` resolves the
  // root script).
  const hasParentChain = Boolean(orthParent || (opts && opts.hasParent));
  const declaredScript = Boolean(
      (opts && opts.script) || rootScriptId || identityScript ||
      isSupportedIsoScript(orthParent));
  let inferredScript = (opts && opts.script) || rootScriptId ||
      inferIsoScriptFromHint(identityScript) || identityScript ||
      (isSupportedIsoScript(orthParent) ? orthParent : null);
  if (!inferredScript && !hasParentChain) {
    inferredScript = inferIsoScriptFromHint(orthParent) ||
        inferIsoScriptFromHint(orthId) ||
        inferIsoScriptFromHint(identityLocaleHint) ||
        inferIsoScriptFromHint(opts && opts.locale) ||
        inferIsoScriptFromHint(label);
  }
  if (!inferredScript && !hasParentChain) {
    const scanElEscapes = el => {
      if (!el || !el.attrs) return;
      for (const a of el.attrs) {
        if (!a.value || a.name === 'id' || a.name === 'parent' ||
            a.name === 'unicodeVersion') {
          continue;
        }
        for (const em of a.value.matchAll(/\bU\+([0-9A-Fa-f]{4,6})\b/g)) {
          const cp = parseInt(em[1], 16);
          if (cp > 0x7F && isScalar(cp)) {
            const sc = inferIsoScriptFromCp(cp);
            if (sc) {
              inferredScript = sc;
              return;
            }
          }
        }
      }
      if (el.children) {
        for (const sub of el.children) {
          scanElEscapes(sub);
          if (inferredScript) return;
        }
      }
    };
    scanElEscapes(orthEl);
  }
  if (!inferredScript && !hasParentChain) {
    const scanElTokens = (el, minLen) => {
      if (!el || !el.attrs) return;
      for (const a of el.attrs) {
        if (!a.value || a.name === 'id' || a.name === 'parent' ||
            a.name === 'unicodeVersion') {
          continue;
        }
        for (const tm of a.value.matchAll(/\b([A-Z][A-Z0-9_]*)\b/g)) {
          const tok = tm[1];
          if (tok.length < minLen || RESERVED.has(tok) || tok === 'ANY')
            continue;
          try {
            const cp = resolveUnicodeCharName(tok, null, {allowDefer: true});
            if (typeof cp === 'number' && cp > 0x7F) {
              const sc = inferIsoScriptFromCp(cp);
              if (sc) {
                inferredScript = sc;
                return;
              }
            }
          } catch (_) {
            // Ignore invalid tokens here; full validation reports them below.
          }
        }
      }
      if (el.children) {
        for (const sub of el.children) {
          scanElTokens(sub, minLen);
          if (inferredScript) return;
        }
      }
    };
    scanElTokens(orthEl, 5);
    if (!inferredScript) scanElTokens(orthEl, 1);
  }

  const orth = {
    id: orthId,
    parent: orthParent,
    unicodeVersion: orthUnicodeVersion,
    metaOffs,
    script: inferredScript || null,
    declaredScript,
    nextStage: 1,
    names: [],
    wf: [],
    vn: [],
    rn: [],
    in: [],
    sk: [],
    declaredBlocks:
        {defs: false, wf: false, vn: false, rn: false, in: false, sk: false},
    errors: [],
    src,
  };

  const checkPrimitiveEl = (el, rec) => {
    if (el.children.length > 0 || el.hadInnerMarkup) {
      errors.push(mkErr(
          src, el.children.length > 0 ? el.children[0].off : el.off,
          `<${el.name}> must be empty`));
    }
    const allowed = ALLOWED_ATTRS[el.name];
    for (const attr of el.attrs) {
      if (!allowed.has(attr.name)) {
        let hint = LEGACY_ATTR_HINTS[attr.name] ?
            ` (${LEGACY_ATTR_HINTS[attr.name]})` :
            '';
        if (!hint && attr.name === 'id' &&
            (el.name === 'keep' || el.name === 'reject' ||
             el.name === 'accept' || el.name === 'replace')) {
          hint =
              ' (id is only allowed on <char>, <set>, and <pattern> inside <definitions>; operational profile rules are anonymous and append-only)';
        } else if (
            !hint && el.name === 'accept' &&
            (attr.name === 'lookbehind' || attr.name === 'lookahead')) {
          hint = ' (context must be placed directly inside match= on <accept>)';
        } else if (
            !hint && (el.name === 'set' || el.name === 'char') &&
            attr.name === 'match') {
          hint = ` (use value= instead of match= on <${el.name}>)`;
        } else if (!hint && el.name === 'pattern' && attr.name === 'value') {
          hint = ' (use match= instead of value= on <pattern>)';
        } else if (!hint) {
          for (const cand of allowed) {
            if (editDistance(attr.name, cand) <= 2) {
              hint = ` (did you mean ${cand}=?)`;
              break;
            }
          }
        }
        errors.push(mkErr(
            src, attr.off,
            `unknown attribute '${attr.name}' on <${el.name}>${hint}`));
      }
    }
    for (const req of REQUIRED_ATTRS[el.name]) {
      if (!(req in rec.a)) {
        errors.push(mkErr(
            src, el.off,
            `missing required attribute '${req}' on <${el.name}>`));
      }
    }
    if ('id' in rec.a) {
      const eid = rec.a.id;
      if (RESERVED.has(eid) || eid === 'ANY') {
        errors.push(elemErr(rec, 'id', 0, `id "${eid}" is reserved`));
      } else if (el.name === 'char') {
        if (LOWER_ID_RE.test(eid)) {
          errors.push(elemErr(
              rec, 'id', 0,
              `id "${eid}" on <char> must be UPPER_SNAKE_CASE (lower_snake_case is reserved for <set> and <pattern> ids)`));
        } else if (!UPPER_CHAR_RE.test(eid)) {
          errors.push(elemErr(
              rec, 'id', 0,
              `invalid id "${eid}" on <char> (expected UPPER_SNAKE_CASE)`));
        }
      } else if (UPPER_CHAR_RE.test(eid)) {
        errors.push(elemErr(
            rec, 'id', 0,
            `id "${eid}" on <${
                el.name}> must be lower_snake_case (UPPER_SNAKE_CASE is reserved for Unicode character names and <char> aliases)`));
      } else if (!LOWER_ID_RE.test(eid)) {
        errors.push(elemErr(
            rec, 'id', 0,
            `invalid id "${eid}" on <${el.name}> (expected lower_snake_case)`));
      }
    }
  };

  const seenFileIds = new Set();
  let elemOrd = 0;
  let maxBlockOrder = 0;
  let lastBlockName = null;

  for (const child of orthEl.children) {
    if (child.text !== undefined) {
      if (!isBlankText(child.text)) {
        errors.push(mkErr(
            src, child.off, 'unexpected text directly inside <orthography>'));
      }
      continue;
    }
    if (child.name === 'char' || child.name === 'set' ||
        child.name === 'pattern') {
      errors.push(mkErr(
          src, child.off,
          `unexpected element <${
              child.name}> directly inside <orthography> (wrap <char>, <set>, and <pattern> declarations inside <definitions>…</definitions>)`));
    } else if (child.name === 'definitions') {
      const rank = BLOCK_ORDER.definitions;
      if (orth.declaredBlocks.defs) {
        errors.push(mkErr(src, child.off, 'duplicate <definitions> block'));
      } else if (rank < maxBlockOrder) {
        errors.push(mkErr(
            src, child.off,
            `<definitions> must appear before <${lastBlockName}>`));
      } else {
        maxBlockOrder = rank;
        lastBlockName = 'definitions';
      }
      for (const bAttr of child.attrs) {
        errors.push(mkErr(
            src, bAttr.off,
            `unexpected attribute '${bAttr.name}' on <definitions>`));
      }
      orth.declaredBlocks.defs = true;
      for (const e of child.children) {
        if (e.text !== undefined) {
          if (!isBlankText(e.text)) {
            errors.push(
                mkErr(src, e.off, 'unexpected text inside <definitions>'));
          }
          continue;
        }
        if (e.name !== 'char' && e.name !== 'set' && e.name !== 'pattern') {
          const hint =
              LEGACY_TAG_HINTS[e.name] ? ` (${LEGACY_TAG_HINTS[e.name]})` : '';
          errors.push(mkErr(
              src, e.off,
              `unexpected element <${e.name}> in <definitions>${hint}`));
          continue;
        }
        const rec = makeElemRecord(e, src, elemOrd++);
        checkPrimitiveEl(e, rec);
        const eid = rec.a.id;
        if (eid) {
          if (seenFileIds.has(eid)) {
            errors.push(
                elemErr(rec, 'id', 0, `duplicate id "${eid}" in same file`));
          }
          seenFileIds.add(eid);
        }
        orth.names.push(rec);
      }
    } else if (child.name in BLOCK_ORDER) {
      const rank = BLOCK_ORDER[child.name];
      if (orth.declaredBlocks[BLOCK_KEY[child.name]]) {
        errors.push(mkErr(src, child.off, `duplicate <${child.name}> block`));
      } else if (rank < maxBlockOrder) {
        errors.push(mkErr(
            src, child.off,
            `<${child.name}> must appear before <${lastBlockName}>`));
      } else {
        maxBlockOrder = rank;
        lastBlockName = child.name;
      }
      for (const bAttr of child.attrs) {
        errors.push(mkErr(
            src, bAttr.off,
            `unexpected attribute '${bAttr.name}' on <${child.name}>`));
      }
      const bKey = BLOCK_KEY[child.name];
      orth.declaredBlocks[bKey] = true;
      const target = orth[bKey];
      const isValidation = child.name === 'validation';
      let seenAccept = false;
      let acceptCount = 0;
      for (const e of child.children) {
        if (e.text !== undefined) {
          if (!isBlankText(e.text)) {
            errors.push(
                mkErr(src, e.off, `unexpected text inside <${child.name}>`));
          }
          continue;
        }
        const validTag = isValidation ?
            (e.name === 'keep' || e.name === 'reject' || e.name === 'accept') :
            (e.name === 'keep' || e.name === 'replace');
        if (!validTag) {
          const hint =
              LEGACY_TAG_HINTS[e.name] ? ` (${LEGACY_TAG_HINTS[e.name]})` : '';
          errors.push(mkErr(
              src, e.off,
              `unexpected element <${e.name}> in <${child.name}>${hint}`));
          continue;
        }
        if (isValidation && e.name === 'accept') {
          seenAccept = true;
          acceptCount++;
          if (acceptCount > 1) {
            errors.push(mkErr(
                src, e.off,
                'at most one <accept> is allowed per file in <validation>'));
          }
        } else if (isValidation && seenAccept) {
          errors.push(mkErr(
              src, e.off,
              `<${e.name}> must appear before <accept> in <validation>`));
        }
        const rec = makeElemRecord(e, src, elemOrd++);
        checkPrimitiveEl(e, rec);
        target.push(rec);
      }
    } else {
      const hint = LEGACY_TAG_HINTS[child.name] ?
          ` (${LEGACY_TAG_HINTS[child.name]})` :
          '';
      errors.push(mkErr(
          src, child.off,
          `unexpected element <${child.name}> in <orthography>${hint}`));
    }
  }

  // Single-file static validation of expressions, definition-before-usage,
  // bare chars, empty-match, and optional to=.
  const allowDeferFile = !(opts && opts.standalone);
  const deferUnknownAlias =
      allowDeferFile && Boolean(orthParent || (opts && opts.hasParent));
  const localIndexById = new Map();
  for (let i = 0; i < orth.names.length; i++) {
    const rec = orth.names[i];
    const eid = rec.a.id;
    const validId = rec.tag === 'char' ?
        (UPPER_CHAR_RE.test(eid || '') && eid !== 'ANY') :
        LOWER_ID_RE.test(eid || '');
    if (eid && validId && !RESERVED.has(eid) && !localIndexById.has(eid)) {
      localIndexById.set(eid, {rec, idx: i});
    }
  }

  const localResolved = new Map();  // id -> {tag, known, cp?, set?, ast?}
  const localCharAliases = new Map();  // UPPER_ID -> cp | null
  for (let declIdx = 0; declIdx < orth.names.length; declIdx++) {
    const rec = orth.names[declIdx];
    const exprAttr =
        (rec.tag === 'set' || rec.tag === 'char') ? 'value' : 'match';
    const validEntry = rec.a.id ? localIndexById.get(rec.a.id) : null;
    const name = (validEntry && validEntry.rec === rec) ? rec.a.id : null;
    if (!(exprAttr in rec.a)) {
      if (name) {
        localResolved.set(
            name, {tag: rec.tag, known: false, cp: null, set: null, ast: null});
        if (rec.tag === 'char') localCharAliases.set(name, null);
      }
      continue;
    }
    const charOpts = {
      deferUnknownAlias,
      hasParentChain,
      unicodeVersion: orthUnicodeVersion,
      checkForwardChar: (tok, idx) => {
        const entry = localIndexById.get(tok);
        if (entry && entry.rec.tag === 'char' && entry.idx > declIdx) {
          const defLine = src.pos(entry.rec.off).line;
          throw new PatternError(
              `<${rec.tag}${name ? ` id="${name}"` : ''}> references <char id="${
                  tok}"> before its definition on line ${
                  defLine}; declare "${tok}" above it`,
              idx);
        }
      },
    };
    try {
      if (rec.tag === 'char') {
        if (name) {
          // Reject `<char>` ids that uniquely resolve to a built-in Unicode
          // character name (e.g. `KA` in `Deva` or `SPACE` anywhere), while
          // still allowing ambiguous/unknown names like `A_CHUNG`/`AA_CHUNG`.
          const shadowScript = orth.declaredScript ? orth.script : null;
          let shadowedCp = null;
          try {
            shadowedCp =
                resolveUnicodeCharName(name, shadowScript, {allowDefer: false});
          } catch (_) {
            // Unknown, ambiguous, or multi-script UCD names are allowed.
          }
          if (typeof shadowedCp === 'number') {
            errors.push(elemErr(
                rec, 'id', 0,
                `<char id="${name}"> cannot shadow built-in Unicode character name '${
                    name}' [${uPlus(shadowedCp)}]; choose a distinct alias name`));
          }
        }
        const rawTok = rec.a.value.trim();
        if (name && rawTok === name) {
          throw new PatternError(
              `<char id="${name}"> cannot reference itself`, 0);
        }
        const res = parseCharValue(
            rec.a.value, orth.script, allowDeferFile, localCharAliases,
            charOpts);
        if (name) {
          localCharAliases.set(name, res.cp);
          localResolved.set(
              name, {tag: 'char', known: !res.deferred, cp: res.cp});
        }
      } else if (rec.tag === 'set') {
        const res = parseCharSetExpr(rec.a.value, (ref, idx) => {
          if (name && ref === name) {
            if (!allowDeferFile) {
              throw new PatternError(
                  `self-reference to "${ref}" without an inherited definition`,
                  idx);
            }
            return {known: false, set: null};  // potential child redeclaration
          }
          if (localIndexById.has(ref)) {
            const entry = localIndexById.get(ref);
            if (entry.idx > declIdx) {
              const defLine = src.pos(entry.rec.off).line;
              throw new PatternError(
                  `<set${name ? ` id="${name}"` : ''}> references "${
                      ref}" before its definition on line ${
                      defLine}; declare "${ref}" above it`,
                  idx);
            }
            const target = localResolved.get(ref);
            if (!target) return {known: false, set: null};
            if (target.tag !== 'set') {
              throw new PatternError(
                  `<set${
                      name ? ` id="${name}"` :
                             ''}> cannot reference <pattern id="${ref}">`,
                  idx);
            }
            return {known: target.known, set: target.set};
          }
          if (!allowDeferFile) {
            throw new PatternError(`unknown reference "${ref}"`, idx);
          }
          return {known: false, set: null};
        }, orth.script, allowDeferFile, localCharAliases, charOpts);
        if (name) {
          localResolved.set(name, {tag: 'set', known: res.known, set: res.set});
        }
      } else {
        let external = false;  // references an inherited (parent-file) id
        const wherePat = name ? `pattern ${name}` : 'pattern';
        const ast = parseSeqPattern(rec.a.match, (ref, idx) => {
          if (name && ref === name) {
            if (!allowDeferFile) {
              throw new PatternError(
                  `${wherePat}: self-reference to "${
                      ref}" without an inherited definition`,
                  idx);
            }
            external = true;
            return {k: 'ref', name: ref};
          }
          if (localIndexById.has(ref)) {
            const entry = localIndexById.get(ref);
            if (entry.idx > declIdx) {
              const defLine = src.pos(entry.rec.off).line;
              throw new PatternError(
                  `<pattern${name ? ` id="${name}"` : ''}> references "${
                      ref}" before its definition on line ${
                      defLine}; declare "${ref}" above it`,
                  idx);
            }
            const target = localResolved.get(ref);
            if (!target || !target.known) {
              external = true;
              return {
                k: 'ref',
                name: ref,
                hasEdge: Boolean(target && target.hasEdge),
                canMatchEmpty: Boolean(target && target.canMatchEmpty),
                maxLen: target && target.maxLen !== undefined ? target.maxLen :
                                                                undefined,
              };
            }
            if (target.tag === 'set') {
              return {k: 'set', set: target.set, name: ref};
            }
            return {
              k: 'ref',
              name: ref,
              hasEdge: Boolean(target.hasEdge),
              canMatchEmpty: Boolean(target.canMatchEmpty),
              maxLen: target.maxLen,
            };
          }
          if (!allowDeferFile) {
            throw new PatternError(`unknown reference "${ref}"`, idx);
          }
          external = true;
          return {k: 'ref', name: ref};
        }, wherePat, orth.script, allowDeferFile, false, localCharAliases,
            charOpts);
        walkAst(ast, n => {
          if (n.k === 'litDefer' || n.k === 'setDefer') external = true;
        });
        if (canMatchUnanchoredEmpty(ast)) {
          throw new PatternError(
              `<pattern${
                  name ?
                      ` id="${name}"` :
                      ''}> can match the empty string; write ? or * at point of use`,
              0);
        }
        validatePatternEdge(ast, wherePat);
        if (name) {
          localResolved.set(name, {
            tag: 'pattern',
            known: !external,
            ast,
            hasEdge: astContainsEdge(ast),
            canMatchEmpty: canMatchEmpty(ast),
            maxLen: astMinMaxLen(ast).max,
          });
        }
      }
    } catch (ex) {
      if (ex instanceof PatternError) {
        errors.push(elemErr(rec, exprAttr, ex.idx, ex.message));
        if (name) {
          localResolved.set(
              name,
              {tag: rec.tag, known: false, cp: null, set: null, ast: null});
          if (rec.tag === 'char') localCharAliases.set(name, null);
        }
      } else {
        throw ex;
      }
    }
  }

  const ruleCharOpts = {deferUnknownAlias};
  let hasDeferredRuleChar = false;
  for (const bKey of ['wf', 'vn', 'rn', 'in', 'sk']) {
    for (const rec of orth[bKey]) {
      const labelWhere = `${rec.tag}${rec.a.id ? ' ' + rec.a.id : ''}`;
      for (const attr of ['lookbehind', 'match', 'lookahead']) {
        if (attr in rec.a) {
          try {
            const ast = parseSeqPattern(
                rec.a[attr], name => {
                  const loc = localResolved.get(name);
                  return {
                    k: 'ref',
                    name,
                    hasEdge: Boolean(loc && loc.hasEdge),
                    canMatchEmpty: Boolean(loc && loc.canMatchEmpty),
                    maxLen: loc && loc.maxLen !== undefined ? loc.maxLen :
                                                              undefined,
                  };
                },
                `${labelWhere} ${attr}`, orth.script, allowDeferFile, false,
                localCharAliases, ruleCharOpts);
            walkAst(ast, n => {
              if (n.k === 'litDefer' || n.k === 'setDefer') {
                hasDeferredRuleChar = true;
              }
            });
            if (attr === 'match' &&
                (rec.tag === 'replace' || rec.tag === 'keep' ||
                 rec.tag === 'reject')) {
              if (canMatchEmpty(ast)) {
                throw new PatternError(
                    `<${rec.tag}${
                        rec.a.id ? ` id="${rec.a.id}"` :
                                   ''}> match cannot match the empty string`,
                    0);
              }
            }
            if (astContainsEdge(ast)) {
              const sees = edgesSeenBy(rec.tag, attr, rec.a);
              if (!sees.start && !sees.end) {
                throw new PatternError(
                    `${labelWhere} ${attr}: EDGE is not allowed in <${
                        rec.tag} match=>; use EDGE only in lookbehind=, lookahead=, <reject match=>, or <pattern>`,
                    0);
              }
              resolveEdgeAst(
                  ast, sees, `${labelWhere} ${attr}`,
                  {tag: rec.tag, attr, rawAttrs: rec.a});
            }
          } catch (ex) {
            if (ex instanceof PatternError)
              errors.push(elemErr(rec, attr, ex.idx, ex.message));
            else
              throw ex;
          }
        }
      }
      if (rec.tag === 'replace' && 'to' in rec.a) {
        try {
          const toRes = parseReplaceTo(
              rec.a.to, orth.script, allowDeferFile, `${labelWhere} to`,
              localCharAliases, ruleCharOpts);
          if (toRes.deferred) hasDeferredRuleChar = true;
        } catch (ex) {
          if (ex instanceof PatternError)
            errors.push(elemErr(rec, 'to', ex.idx, ex.message));
          else
            throw ex;
        }
      }
    }
  }

  // Compute whether any identifier references a declaration outside this file so
  // compiler.js can run standalone compile-level checks without introducing a
  // cyclic dependency between ast.js and compiler.js.
  let hasExternalRef = true;
  if (errors.length === 0) {
    hasExternalRef = hasDeferredRuleChar;
    const checkRefsKnown = raw => {
      if (!raw || hasExternalRef) return;
      for (const tok of tokenizePattern(raw)) {
        if (tok.kind === 'id' && !RESERVED.has(tok.text) &&
            !UPPER_CHAR_RE.test(tok.text)) {
          const loc = localResolved.get(tok.text);
          if (!loc || !loc.known) {
            hasExternalRef = true;
            return;
          }
        }
      }
    };
    for (const rec of orth.names) {
      const loc = rec.a.id ? localResolved.get(rec.a.id) : null;
      if (!loc || !loc.known) {
        hasExternalRef = true;
        break;
      }
    }
    for (const bKey of ['wf', 'vn', 'rn', 'in', 'sk']) {
      for (const rec of orth[bKey]) {
        checkRefsKnown(rec.a.lookbehind);
        checkRefsKnown(rec.a.match);
        checkRefsKnown(rec.a.lookahead);
      }
    }
  }

  orth.errors = errors.slice();
  return {ok: errors.length === 0, orth, errors, hasExternalRef};
}

/**
 * Extracts all `UPPER_SNAKE_CASE` identifier tokens from expression `expr`,
 * stripping `U+XXXX` escapes first so `U` is never mistaken for a token.
 * Example: `'[U+0915 AA_CHUNG - KA]'` -> `['AA_CHUNG', 'KA']`.
 * @param {?string} expr
 * @return {!Array<string>}
 */
function extractUpperTokens(expr) {
  if (!expr) return [];
  const cleaned = String(expr).replace(/\bU\+[0-9A-Fa-f]{4,6}\b/g, ' ');
  const out = [];
  for (const m of cleaned.matchAll(/\b([A-Z][A-Z0-9_]*)\b/g)) {
    out.push(m[1]);
  }
  return out;
}

/**
 * Collects declaration ids referenced across `rec`'s `prev` chain (lowercase
 * `<set>`/`<pattern>` ids, plus any `<char>` ids listed in `upperDeclIds`).
 * @param {!Object} rec
 * @param {?Set<string>=} upperDeclIds
 * @return {!Set<string>}
 */
function extractDeclRefs(rec, upperDeclIds) {
  const refs = new Set();
  const id = rec.a.id;
  let curr = rec;
  while (curr) {
    const raw = String(
        ((curr.tag === 'set' || curr.tag === 'char') ? curr.a.value :
                                                       curr.a.match) ||
        '');
    const stripped = raw.replace(/\[[^\]]*\]|\{[^}]*\}/g, ' ');
    let usesSelf = false;
    for (const match of stripped.matchAll(/\b([a-z][a-z0-9_]*)\b/g)) {
      if (id && match[1] === id) {
        usesSelf = true;
      } else {
        refs.add(match[1]);
      }
    }
    if (upperDeclIds && upperDeclIds.size > 0) {
      for (const tok of extractUpperTokens(raw)) {
        if (upperDeclIds.has(tok)) {
          if (id && tok === id)
            usesSelf = true;
          else
            refs.add(tok);
        }
      }
    }
    if (!usesSelf) break;
    curr = curr.prev;
  }
  return refs;
}

/** Traverses pattern AST `node` in pre-order, calling `fn` on every node. */
function walkAst(node, fn) {
  fn(node);
  if (node.k === 'cat')
    for (const c of node.items) walkAst(c, fn);
  else if (node.k === 'alt')
    for (const p of node.parts) walkAst(p, fn);
  else if (node.k === 'q')
    walkAst(node.inner, fn);
}

/**
 * Returns the union of scalar intervals referenced in pattern AST `node`.
 * @param {*} node
 * @return {!Array<!Array<number>>}
 */
function astChars(node) {
  let out = [];
  walkAst(node, n => {
    if (n.k === 'lit')
      out = setUnion(out, [[n.cp, n.cp]]);
    else if (n.k === 'set')
      out = setUnion(out, n.set);
  });
  return out;
}

/**
 * Returns exact match length of `node` in code points, or `null` if variable.
 * @param {*} node
 * @return {?number}
 */
function astFixedLength(node) {
  switch (node.k) {
    case 'EDGE':
    case 'START':
    case 'END':
      return 0;
    case 'lit':
    case 'set':
      return 1;
    case 'cat': {
      let sum = 0;
      for (const it of node.items) {
        const sub = astFixedLength(it);
        if (sub === null) return null;
        sum += sub;
      }
      return sum;
    }
    case 'alt': {
      let common = null;
      for (const p of node.parts) {
        const sub = astFixedLength(p);
        if (sub === null) return null;
        if (common === null)
          common = sub;
        else if (common !== sub)
          return null;
      }
      return common;
    }
    default:
      return null;
  }
}

/**
 * Returns exact `{min, max}` code-point length bounds matched by `node`
 * (`max = Infinity` for `*`/`+`).
 * Example: `KA VIRAMA?` -> `{min: 1, max: 2}`; `KA+` -> `{min: 1, max: Infinity}`.
 * @param {*} node
 * @return {{min: number, max: number}}
 */
function astMinMaxLen(node) {
  if (!node) return {min: 0, max: 0};
  switch (node.k) {
    case 'EDGE':
    case 'START':
    case 'END':
      return {min: 0, max: 0};
    case 'lit':
    case 'litDefer':
    case 'set':
    case 'setDefer':
      return {min: 1, max: 1};
    case 'ref':
      return {
        min: node.canMatchEmpty ? 0 : 1,
        max: typeof node.maxLen === 'number' ? node.maxLen : Infinity,
      };
    case 'tok':
      return {
        min: node.canMatchEmpty ? 0 : 1,
        max: typeof node.maxLen === 'number' ? node.maxLen : 1,
      };
    case 'cat': {
      let min = 0;
      let max = 0;
      for (const it of node.items) {
        const sub = astMinMaxLen(it);
        min += sub.min;
        max = (max === Infinity || sub.max === Infinity) ? Infinity :
                                                           max + sub.max;
      }
      return {min, max};
    }
    case 'alt': {
      if (!node.parts.length) return {min: 0, max: 0};
      let min = Infinity;
      let max = 0;
      for (const p of node.parts) {
        const sub = astMinMaxLen(p);
        if (sub.min < min) min = sub.min;
        if (sub.max > max) max = sub.max;
      }
      return {min, max};
    }
    case 'q': {
      const sub = astMinMaxLen(node.inner);
      if (node.op === '?') return {min: 0, max: sub.max};
      if (node.op === '*') return {min: 0, max: sub.max === 0 ? 0 : Infinity};
      if (node.op === '+') {
        return {min: sub.min, max: sub.max === 0 ? 0 : Infinity};
      }
      return sub;
    }
    default:
      return {min: 0, max: Infinity};
  }
}

/**
 * Returns the interval set of code points that may match first in `node`.
 * @param {*} node
 * @return {!Array<!Array<number>>}
 */
function astFirstChars(node) {
  if (!node || node.k === 'EDGE' || node.k === 'START' || node.k === 'END')
    return [];
  if (node.k === 'lit') return [[node.cp, node.cp]];
  if (node.k === 'set') return node.set;
  if (node.k === 'q') return astFirstChars(node.inner);
  if (node.k === 'alt')
    return node.parts.reduce((acc, p) => setUnion(acc, astFirstChars(p)), []);
  if (node.k === 'cat') {
    let out = [];
    for (const it of node.items) {
      out = setUnion(out, astFirstChars(it));
      if (!canMatchEmpty(it)) break;
    }
    return out;
  }
  return [];
}

/**
 * Parses the lowered form of a rule attribute (`item.low[attr]`, see
 * `lowerEdgeSymbolic`) with symbolic references, for the lowerings that render
 * `<set>` and `<pattern>` ids as variables of their own (Pynini, LGR).
 * @param {string} low
 * @param {string} where
 * @param {?string} scriptTag
 * @param {?Map<string, ?number>=} charAliases
 * @return {*}
 */
function parseLowSymbolic(low, where, scriptTag, charAliases) {
  return parseSeqPattern(
      low, name => ({k: 'ref', name}), where, scriptTag, false, true,
      charAliases);
}

/**
 * Parses a valid `<set value="…"/>` into an algebraic AST (`bracket`, `char`,
 * `id`, `op`) for codegen.
 * @param {*} raw
 * @param {?string=} scriptTag
 * @param {?Map<string, ?number>=} charAliases
 * @param {*=} charOpts
 * @return {*}
 */
function parseCharSetAst(raw, scriptTag, charAliases, charOpts) {
  const cps = toCps(raw);
  let i = 0;
  const skipWs = () => {
    while (i < cps.length && isSpace(cps[i])) i++;
  };
  function term() {
    skipWs();
    const tokStart = i;
    const ch = cps[i];
    if (ch === 0x5B) {
      if (isBracketPropExpr(cps, i)) {
        const sub = readBracketPropExpr(cps, i, false, charOpts);
        i = sub.next;
        return {
          k: 'prop',
          set: sub.set,
          predicates: sub.predicates,
          raw: fromCps(cps, tokStart, i),
          script: scriptTag || null,
        };
      }
      const sub =
          parseBracketLiteral(cps, i, scriptTag, false, charAliases, charOpts);
      i = sub.next;
      return {
        k: 'bracket',
        set: sub.set,
        raw: fromCps(cps, tokStart, i),
        script: scriptTag || null,
      };
    }
    if (ch === 0x55 && i + 1 < cps.length && cps[i + 1] === 0x2B) {
      const esc = readUPlusScalar(cps, i, '<set>');
      i = esc.next;
      return {
        k: 'char',
        cp: esc.cp,
        raw: fromCps(cps, tokStart, i),
        script: scriptTag || null,
      };
    }
    const start = i;
    while (i < cps.length && isIdPart(cps[i])) i++;
    const name = fromCps(cps, start, i);
    if (UPPER_CHAR_RE.test(name)) {
      return {
        k: 'char',
        cp: resolveCharToken(
            name, scriptTag, {idx: start, allowDefer: false, charAliases}),
        name,
        raw: name,
        script: scriptTag || null,
      };
    }
    return {k: 'id', name};
  }
  function expr() {
    let cur = term();
    for (;;) {
      skipWs();
      if (i >= cps.length) break;
      const op = chr(cps[i++]);
      cur = {k: 'op', op, left: cur, right: term()};
    }
    return cur;
  }
  return expr();
}

/**
 * Returns whether `flatSet` is a single BMP non-ASCII standalone scalar.
 * @param {?Array<!Array<number>>} flatSet
 * @return {boolean}
 */
function isInlineVisibleSingletonSet(flatSet) {
  if (!flatSet || flatSet.length !== 1 || flatSet[0][0] !== flatSet[0][1])
    return false;
  const cp = flatSet[0][0];
  return cp > 0x7F && cp < 0xFFFF && isVisibleStandalone(cp);
}

/**
 * Extracts fixed scalar sequence of literal/singleton `ast`, or `null`.
 * @param {*} ast
 * @return {?Array<number>}
 */
function fixedLiteralCps(ast) {
  if (ast.k === 'lit') return [ast.cp];
  if (ast.k === 'set' && setSize(ast.set) === 1) return [ast.set[0][0]];
  if (ast.k === 'cat') {
    const acc = [];
    for (const ch of ast.items) {
      const sub = fixedLiteralCps(ch);
      if (!sub) return null;
      acc.push(...sub);
    }
    return acc;
  }
  return null;
}

/**
 * Returns whether non-empty strings `a` and `b` overlap or contain each other.
 * @param {string} a
 * @param {string} b
 * @return {boolean}
 */
function strOverlapsNonEmpty(a, b) {
  if (a.includes(b) || b.includes(a)) return true;
  const lim = Math.min(a.length, b.length);
  for (let k = 1; k < lim; k++) {
    if (a.endsWith(b.slice(0, k)) || b.endsWith(a.slice(0, k))) return true;
  }
  return false;
}

/**
 * Inspects whether pattern AST `node` (following `defs`) uses boundary anchors.
 * @param {*} node
 * @param {?Map<string, *>=} defs
 * @return {{start: boolean, end: boolean}}
 */
function astUsesBoundary(node, defs) {
  let start = false;
  let end = false;
  const seenRefs = new Set();
  const scan = cur => {
    if (!cur) return;
    walkAst(cur, n => {
      if (n.k === 'START') {
        start = true;
      } else if (n.k === 'END') {
        end = true;
      } else if (n.k === 'EDGE') {
        start = true;
        end = true;
      } else if (
          n.k === 'ref' && defs && defs.has(n.name) && !seenRefs.has(n.name)) {
        seenRefs.add(n.name);
        scan(defs.get(n.name));
      }
    });
  };
  scan(node);
  return {start, end};
}

/**
 * Collects the `<set>` and `<pattern>` declaration IDs in `ruleset.topoNames`
 * transitively reachable from `seedNames` (following `<set>` algebra,
 * `<pattern>` sequence AST references, and inherited overrides via `rec.prev`).
 * When `seedNames` is `null`, returns every declaration ID.
 * @param {*} ruleset
 * @param {?Iterable<string>} seedNames
 * @return {!Set<string>}
 */
function collectReachableDecls(ruleset, seedNames) {
  const reachable = new Set();
  if (seedNames === null) {
    for (const entry of ruleset.topoNames) reachable.add(entry.id);
    return reachable;
  }
  const topoById = new Map(ruleset.topoNames.map(e => [e.id, e]));
  const markDecl = name => {
    if (!name || reachable.has(name) || !topoById.has(name)) return;
    reachable.add(name);
    const entry = topoById.get(name);
    let rec = entry.rec;
    while (rec) {
      let usesSelf = false;
      if (entry.kind === 'set') {
        const csAst = parseCharSetAst(
            rec.a.value, rec.script || ruleset.script, ruleset.charAliases);
        const scan = n => {
          if (n.k === 'id') {
            if (n.name === name)
              usesSelf = true;
            else
              markDecl(n.name);
          } else if (n.k === 'op') {
            scan(n.left);
            scan(n.right);
          }
        };
        scan(csAst);
      } else {
        const pAst = parseSeqPattern(
            rec.a.match, nm => ({k: 'ref', name: nm}), 'pattern',
            rec.script || ruleset.script, false, false, ruleset.charAliases);
        walkAst(pAst, n => {
          if (n.k === 'ref' || n.k === 'set') {
            if (n.name === name)
              usesSelf = true;
            else if (n.name)
              markDecl(n.name);
          }
        });
      }
      rec = usesSelf ? rec.prev : null;
    }
  };
  for (const name of seedNames) markDecl(name);
  return reachable;
}

/**
 * Unfolds inherited `<set>` overrides (e.g. `consonant = consonant - X` over
 * `[KA - HA MARWARI_DDA - BBA]`) into a single symbolic AST
 * (`[KA - HA MARWARI_DDA - BBA] - X`).
 * @param {*} rec
 * @param {string} selfId
 * @param {?string=} fallbackScript
 * @param {?Map<string, ?number>=} charAliases
 * @param {*=} charOpts
 * @return {*}
 */
function unfoldCharSetInheritance(
    rec, selfId, fallbackScript, charAliases, charOpts) {
  const sc = rec.script || fallbackScript || null;
  const ast = parseCharSetAst(rec.a.value, sc, charAliases, charOpts);
  if (!rec.prev) return ast;
  let parentAst = null;
  const subst = n => {
    if (n.k === 'id' && n.name === selfId) {
      if (!parentAst)
        parentAst = unfoldCharSetInheritance(
            rec.prev, selfId, sc, charAliases, charOpts);
      return parentAst;
    }
    if (n.k === 'op')
      return {k: 'op', op: n.op, left: subst(n.left), right: subst(n.right)};
    return n;
  };
  return subst(ast);
}

/**
 * Finds `<char>`, `<set>`, and `<pattern>` declarations in `ruleset` that are
 * never referenced by any active `<char>`, `<set>`, `<pattern>`, `<validation>`,
 * `<visual>`, `<reading>`, `<matching>`, or `<skeleton>` element in `ruleset`.
 * @param {*} ruleset
 * @return {{unused: !Array<{tag: string, id: string, origin: string}>,
 *     unusedKeys: !Set<string>}}
 */
function findUnusedDeclarations(ruleset) {
  const unused = [];
  const unusedKeys = new Set();
  if (!ruleset || !Array.isArray(ruleset.names)) return {unused, unusedKeys};

  const usedIds = new Set();
  const scanUpperTokens = expr => {
    for (const tok of extractUpperTokens(expr)) usedIds.add(tok);
  };
  const scanDeclRec = rec => {
    if (!rec || !rec.a) return;
    const id = rec.a.id;
    const expr = (rec.tag === 'set' || rec.tag === 'char') ?
        rec.a.value :
        (rec.tag === 'pattern' ? rec.a.match : '');
    if (!expr) return;
    scanUpperTokens(expr);
    if (rec.tag === 'char') return;
    const scan = String(expr).replace(/\[[^\]]*\]|\{[^}]*\}/g, ' ');
    for (const m of scan.matchAll(/\b([a-z][a-z0-9_]*)\b/g)) {
      const ref = m[1];
      if (rec.prev && ref === id &&
          (rec.tag === 'set' || rec.tag === 'pattern')) {
        // Referencing `id` in an override evaluates `rec.prev`, so any parent
        // helpers referenced by `rec.prev` remain live.
        scanDeclRec(rec.prev);
        continue;
      }
      usedIds.add(ref);
    }
  };
  const scanRuleExpr = (attrName, expr) => {
    if (!expr) return;
    scanUpperTokens(expr);
    if (attrName === 'to') return;
    const scan = String(expr).replace(/\[[^\]]*\]|\{[^}]*\}/g, ' ');
    for (const m of scan.matchAll(/\b([a-z][a-z0-9_]*)\b/g)) {
      usedIds.add(m[1]);
    }
  };

  for (const rec of ruleset.names) {
    if (rec.a && rec.a.id) scanDeclRec(rec);
  }
  for (const bKey of ['wf', 'vn', 'rn', 'in', 'sk']) {
    for (const item of (ruleset[bKey] || [])) {
      const a = (item._rec && item._rec.a) || item.raw || {};
      for (const attr of ['lookbehind', 'match', 'lookahead', 'to']) {
        scanRuleExpr(attr, a[attr]);
      }
    }
  }

  for (const rec of ruleset.names) {
    const id = rec.a && rec.a.id;
    if (!id) continue;
    if (!usedIds.has(id)) {
      const origin = (rec.src && rec.src.label) || '';
      unused.push({tag: rec.tag, id, origin, line: rec.line, ord: rec.ord});
      unusedKeys.add(`${origin}:${rec.tag}:${id}`);
    }
  }
  return {unused, unusedKeys};
}

export {
  MAX_DECL_CHAIN_DEPTH,
  astChars,
  astContainsEdge,
  astDepth,
  astFirstChars,
  astFixedLength,
  astMinMaxLen,
  astSize,
  astUsesBoundary,
  canMatchEmpty,
  canMatchUnanchoredEmpty,
  checkPatternSize,
  cloneElemRecord,
  cloneOrth,
  collectReachableDecls,
  edgesSeenBy,
  extractDeclRefs,
  extractUpperTokens,
  findUnusedDeclarations,
  fixedLiteralCps,
  isInlineVisibleSingletonSet,
  parseBracketLiteral,
  parseCharSetAst,
  parseCharSetExpr,
  parseCharValue,
  parseLowSymbolic,
  parseReplaceTo,
  parseSeqPattern,
  resolveCharToken,
  resolveEdgeAst,
  strOverlapsNonEmpty,
  tokenizePattern,
  unfoldCharSetInheritance,
  validatePatternEdge,
  walkAst,
};
export {parseOrthographyImpl as parseOrthographyAst};
