/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * xml.js: Zero-dependency XML parser, comment/tag scanners, XML width formatting, and importers.
 */

import {
  PRIMITIVE_TAG_NAMES,
  XmlError,
  chr,
  hex4,
  isScalar,
  readBracketSetAtom,
  uPlus,
} from './core.js';
import {inferIsoScriptFromCp, inferIsoScriptFromHint} from './unicode.js';

class Source {
  constructor(text, label) {
    this.text = text;
    this.label = label;
    this.lineStarts = [0];
    for (let i = 0; i < text.length; i++)
      if (text.charCodeAt(i) === 10) this.lineStarts.push(i + 1);
  }

  /**
   * Converts a UTF-16 offset into a 1-based {line, col}; columns count code
   * points.
   * @param {number} off
   * @return {*}
   */
  pos(off) {
    let lo = 0;
    let hi = this.lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.lineStarts[mid] <= off)
        lo = mid;
      else
        hi = mid - 1;
    }
    let col = 1;
    for (let i = this.lineStarts[lo]; i < off && i < this.text.length; i++) {
      const c = this.text.charCodeAt(i);
      if (c < 0xDC00 || c > 0xDFFF) col++;
    }
    return {line: lo + 1, col};
  }
}

/** Returns whether integer `c` is a valid XML 1.0 character scalar. */
const isXmlChar = c => c === 9 || c === 10 || c === 13 ||
    (c >= 0x20 && c <= 0xD7FF) || (c >= 0xE000 && c <= 0xFFFD) ||
    (c >= 0x10000 && c <= 0x10FFFF);

const XML_NAME = /[A-Za-z_:][-A-Za-z0-9._:]*/y;

// XMLDecl body (XML 1.0 section 2.8): version, optional encoding, standalone.
const XML_DECL_BODY =
    new RegExp(('^ +version *= *(["\'])1\\.[0-9]+\\1' +
                '(?: +encoding *= *(["\'])[A-Za-z][-A-Za-z0-9._]*\\2)?' +
                '(?: +standalone *= *(["\'])(?:yes|no)\\3)? *$')
                   .replace(/ /g, '[ \\t\\r\\n]'));

class XmlParser {
  constructor(text, start) {
    this.s = text;
    this.i = start || 0;
  }

  fail(message, off) {
    throw new XmlError(message, off === undefined ? this.i : off);
  }

  at(t) {
    return this.s.startsWith(t, this.i);
  }

  skipWs() {
    while (this.i < this.s.length) {
      const c = this.s.charCodeAt(this.i);
      if (c === 32 || c === 9 || c === 10 || c === 13)
        this.i++;
      else
        break;
    }
  }

  name() {
    XML_NAME.lastIndex = this.i;
    const m = XML_NAME.exec(this.s);
    if (!m) this.fail('expected a name');
    this.i += m[0].length;
    return m[0];
  }

  checkChars(a, b) {
    for (let k = a; k < b; k++) {
      const c = this.s.codePointAt(k);
      if (!isXmlChar(c)) {
        this.fail(
            `the character U+${
                hex4(c)} is not allowed in XML (inside a pattern, write U+${
                hex4(c)})`,
            k);
      }
      if (c > 0xFFFF) k++;
    }
  }

  comment() {
    const start = this.i;
    const end = this.s.indexOf('-->', this.i + 4);
    if (end < 0)
      this.fail('unterminated comment: <!-- needs a closing -->', start);
    const body = this.s.slice(this.i + 4, end);
    const dd = body.indexOf('--');
    if (dd >= 0)
      this.fail('\'--\' is not allowed inside an XML comment', this.i + 4 + dd);
    if (body.endsWith('-'))
      this.fail('an XML comment cannot end with \'--->\'', end - 1);
    this.checkChars(this.i + 4, end);
    this.i = end + 3;
  }

  pi() {
    const start = this.i;
    this.i += 2;  // <?
    const target = this.name();
    if (/^xml$/i.test(target)) {
      const prologStart = this.s.charCodeAt(0) === 0xFEFF ? 1 : 0;
      if (start !== prologStart || target !== 'xml') {
        this.fail(
            'XML declaration <?xml …?> is only allowed at the very start of the document',
            start);
      }
    }
    const bodyStart = this.i;
    const end = this.s.indexOf('?>', bodyStart);
    if (end < 0)
      this.fail('unterminated processing instruction <? … ?>', start);
    if (target === 'xml' && !XML_DECL_BODY.test(this.s.slice(bodyStart, end)))
      this.fail('malformed XML declaration', start);
    if (end > bodyStart) {
      const c0 = this.s.charCodeAt(bodyStart);
      if (c0 !== 32 && c0 !== 9 && c0 !== 10 && c0 !== 13) {
        this.fail(
            'expected whitespace after processing-instruction target',
            bodyStart);
      }
      this.checkChars(bodyStart, end);
    }
    this.i = end + 2;
  }

  doctype() {
    const start = this.i;
    this.i += 9;  // <!DOCTYPE
    const beforeWs = this.i;
    this.skipWs();
    if (this.i === beforeWs)
      this.fail('expected whitespace after <!DOCTYPE', start);
    this.name();
    const readQuotedLiteral = label => {
      const q = this.s[this.i];
      if (q !== '"' && q !== '\'') {
        this.fail(`expected quoted ${label} in <!DOCTYPE …>`, this.i);
      }
      const endQ = this.s.indexOf(q, this.i + 1);
      if (endQ < 0) this.fail('unterminated string in <!DOCTYPE …>', this.i);
      this.checkChars(this.i + 1, endQ);
      const val = this.s.slice(this.i + 1, endQ);
      this.i = endQ + 1;
      return val;
    };
    const wsBeforeExt = this.i;
    this.skipWs();
    if (this.i > wsBeforeExt && (this.at('SYSTEM') || this.at('PUBLIC'))) {
      const isPublic = this.at('PUBLIC');
      this.i += 6;
      const ws1 = this.i;
      this.skipWs();
      if (this.i === ws1) {
        this.fail(
            `expected whitespace after ${
                isPublic ? 'PUBLIC' : 'SYSTEM'} in <!DOCTYPE …>`,
            ws1);
      }
      if (isPublic) {
        const pubOff = this.i;
        const pubId = readQuotedLiteral('public identifier');
        if (!/^[\x20\x0D\x0A\x21\x23-\x25\x27-\x3B\x3D\x3F-\x5A\x5F\x61-\x7A]*$/
                 .test(pubId)) {
          this.fail(
              'invalid character in PUBLIC identifier in <!DOCTYPE …>', pubOff);
        }
        const ws2 = this.i;
        this.skipWs();
        if (this.i === ws2) {
          this.fail(
              'expected whitespace before system literal in <!DOCTYPE PUBLIC …>',
              ws2);
        }
      }
      readQuotedLiteral('system literal');
      this.skipWs();
    }
    if (this.s[this.i] === '[') {
      this.i++;
      let closedSubset = false;
      while (this.i < this.s.length) {
        this.skipWs();
        if (this.i >= this.s.length) break;
        if (this.s[this.i] === ']') {
          this.i++;
          closedSubset = true;
          break;
        }
        if (this.at('<!--')) {
          this.comment();
          continue;
        }
        if (this.at('<?')) {
          this.pi();
          continue;
        }
        if (this.s[this.i] === '%') {
          this.fail('DTD parameter entities (%) are prohibited (§7.2)', this.i);
        }
        if (this.at('<!ENTITY') || this.at('<!ATTLIST') ||
            this.at('<!ELEMENT') || this.at('<!NOTATION')) {
          this.fail('internal DTD declarations are prohibited (§7.2)', this.i);
        }
        this.fail(
            'unexpected token in <!DOCTYPE [ … ]> internal subset', this.i);
      }
      if (!closedSubset) this.fail('unterminated <!DOCTYPE [ … ]>', start);
      this.skipWs();
    }
    if (this.s[this.i] !== '>') {
      if (this.i >= this.s.length)
        this.fail('unterminated <!DOCTYPE …>', start);
      if (this.s[this.i] === '%') {
        this.fail('DTD parameter entities (%) are prohibited (§7.2)', this.i);
      }
      this.fail('expected \'>\' to close <!DOCTYPE …>', this.i);
    }
    this.checkChars(start, this.i + 1);
    this.i++;
  }

  /**
   * Decodes text or an attribute value in [a, b): entities, line ends, and (for
   * attributes) the XML attribute-value normalization that turns tabs and line
   * breaks into spaces. Returns {value, map} where map[k] is the source offset
   * of code point k of value.
   * @param {number} a
   * @param {number} b
   * @param {boolean} isAttr
   * @return {*}
   */
  decode(a, b, isAttr) {
    const s = this.s;
    let value = '';
    const map = [];
    let k = a;
    while (k < b) {
      const c = s.codePointAt(k);
      if (c === 38) {  // &
        const semi = s.indexOf(';', k);
        if (semi < 0 || semi > b || semi - k > 64)
          this.fail('\'&\' must start an entity such as &amp; or &lt;', k);
        const ent = s.slice(k + 1, semi);
        let cp;
        if (ent === 'lt')
          cp = 60;
        else if (ent === 'gt')
          cp = 62;
        else if (ent === 'amp')
          cp = 38;
        else if (ent === 'quot')
          cp = 34;
        else if (ent === 'apos')
          cp = 39;
        else if (/^#[0-9]+$/.test(ent)) {
          const dig = ent.slice(1).replace(/^0+/, '') || '0';
          cp = dig.length > 8 ? -1 : parseInt(dig, 10);
        } else if (/^#x[0-9A-Fa-f]+$/.test(ent)) {
          const dig = ent.slice(2).replace(/^0+/, '') || '0';
          cp = dig.length > 8 ? -1 : parseInt(dig, 16);
        } else
          this.fail(`unknown entity &${ent};`, k);
        if (!isXmlChar(cp))
          this.fail(`&${ent}; is not a valid XML character`, k);
        value += chr(cp);
        map.push(k);
        k = semi + 1;
        continue;
      }
      if (!isXmlChar(c)) {
        this.fail(
            `the character U+${
                hex4(c)} is not allowed in XML (inside a pattern, write U+${
                hex4(c)})`,
            k);
      }
      if (isAttr && c === 60)
        this.fail('\'<\' is not allowed in an attribute value; write &lt;', k);
      if (!isAttr && c === 93 && k + 2 < b && s.charCodeAt(k + 1) === 93 &&
          s.charCodeAt(k + 2) === 62) {
        this.fail('\']]>\' is not allowed in element text; write ]]&gt;', k);
      }
      if (c === 13) {  // CR or CR LF: one line break
        value += isAttr ? ' ' : '\n';
        map.push(k);
        k += s.charCodeAt(k + 1) === 10 ? 2 : 1;
        continue;
      }
      if (isAttr && (c === 9 || c === 10)) {
        value += ' ';
        map.push(k);
        k++;
        continue;
      }
      value += chr(c);
      map.push(k);
      k += c > 0xFFFF ? 2 : 1;
    }
    return {value, map};
  }

  attrValue() {
    const q = this.s[this.i];
    if (q !== '"' && q !== '\'') this.fail('expected a quoted attribute value');
    const a = this.i + 1;
    const b = this.s.indexOf(q, a);
    if (b < 0) this.fail('unterminated attribute value', this.i);
    const d = this.decode(a, b, true);
    this.i = b + 1;
    return {value: d.value, map: d.map, valueOff: a, valueEnd: b};
  }

  element() {
    const off = this.i;
    this.i++;  // <
    const name = this.name();
    const el = {
      name,
      off,
      attrs: [],
      children: [],
      end: 0,
      hadInnerMarkup: false,
    };
    const seen = new Set();
    for (;;) {
      const before = this.i;
      this.skipWs();
      if (this.at('/>')) {
        this.i += 2;
        el.end = this.i;
        return el;
      }
      if (this.at('>')) {
        this.i++;
        break;
      }
      if (this.i >= this.s.length) this.fail(`<${name}> is not closed`, off);
      if (this.i === before)
        this.fail('expected a space, an attribute, ">" or "/>"');
      const aoff = this.i;
      const an = this.name();
      this.skipWs();
      if (this.s[this.i] !== '=')
        this.fail(`expected '=' after the attribute ${an}`);
      this.i++;
      this.skipWs();
      const v = this.attrValue();
      if (seen.has(an)) this.fail(`duplicate attribute ${an}`, aoff);
      seen.add(an);
      el.attrs.push(Object.assign({name: an, off: aoff}, v));
    }
    for (;;) {
      if (this.i >= this.s.length)
        this.fail(`<${name}> is never closed with </${name}>`, off);
      if (this.at('</')) {
        const eoff = this.i;
        this.i += 2;
        const en = this.name();
        this.skipWs();
        if (this.s[this.i] !== '>') this.fail('expected \'>\'');
        this.i++;
        if (en !== name) this.fail(`</${en}> does not close <${name}>`, eoff);
        el.end = this.i;
        return el;
      }
      if (this.at('<!--')) {
        el.hadInnerMarkup = true;
        this.comment();
        continue;
      }
      if (this.at('<![CDATA[')) {
        const a = this.i + 9;
        const b = this.s.indexOf(']]>', a);
        if (b < 0) this.fail('unterminated <![CDATA[');
        this.checkChars(a, b);
        el.children.push({text: this.s.slice(a, b), off: a});
        this.i = b + 3;
        continue;
      }
      if (this.at('<?')) {
        el.hadInnerMarkup = true;
        this.pi();
        continue;
      }
      if (this.at('<!')) this.fail('unexpected markup declaration');
      if (this.s[this.i] === '<') {
        el.children.push(this.element());
        continue;
      }
      const a = this.i;
      let b = this.s.indexOf('<', a);
      if (b < 0) b = this.s.length;
      const d = this.decode(a, b, false);
      el.children.push({text: d.value, off: a});
      this.i = b;
    }
  }
}

/**
 * Parses a whole document (one root element plus comments, PIs and an optional
 * DOCTYPE).
 * @param {*} text
 * @return {*}
 */
function parseXmlDocument(text) {
  const p = new XmlParser(text, 0);
  if (text.charCodeAt(0) === 0xFEFF) p.i = 1;
  let root = null;
  let sawDoctype = false;
  for (;;) {
    p.skipWs();
    if (p.i >= text.length) break;
    if (p.at('<?'))
      p.pi();
    else if (p.at('<!--'))
      p.comment();
    else if (p.at('<!DOCTYPE') && !root) {
      if (sawDoctype) p.fail('duplicate <!DOCTYPE …> declaration');
      sawDoctype = true;
      p.doctype();
    } else if (p.s[p.i] === '<' && !root)
      root = p.element();
    else
      p.fail(
          root ? 'unexpected content after the root element' :
                 'expected an element such as <orthography>');
  }
  if (!root) throw new XmlError('the text has no <orthography> element', 0);
  return root;
}

/** Returns whether XML text node `t` contains only ASCII whitespace. */
const isBlankText = t => /^[ \t\r\n]*$/.test(t);

const UNWRAP_PRIM_TAG_RE = new RegExp(
    `<(${PRIMITIVE_TAG_NAMES.join('|')})\\b(?:"[^"]*"|'[^']*'|[^>"'])*?\\/>`,
    'g');

/**
 * Collapses multi-line self-closing primitive XML tags back to canonical single
 * lines.
 * @param {*} xml
 * @return {*}
 */
function unwrapXmlTags(xml) {
  return String(xml).replace(UNWRAP_PRIM_TAG_RE, tag => {
    if (!tag.includes('\n')) return tag;
    const fixedBrackets =
        tag.replace(/(["'])([\s\S]*?)\1/g, (fullAttr, q, val) => {
          if (!val.includes('\n')) return fullAttr;
          const nextVal = val.replace(/\[[^\]]*\]/g, br => {
            return br.replace(/\[[ \t]*\n[ \t]*/g, '[')
                .replace(/[ \t]*\n[ \t]*\]/g, ']')
                .replace(/[ \t]*\n[ \t]*/g, ' ');
          });
          return q + nextVal.replace(/\s*\n\s*/g, ' ') + q;
        });
    return fixedBrackets.replace(/\s*\n\s*/g, ' ');
  });
}

/**
 * Splits an XML attribute value string into wrap-friendly word and bracket
 * tokens.
 * @param {string} val
 * @return {!Array<string>}
 */
function splitWrapWords(val) {
  const out = [];
  const re = /\[[^\]]*\][?*+]*|\S+/g;
  let m;
  while ((m = re.exec(val)) !== null) {
    const tok = m[0];
    if (tok.startsWith('[') && tok.length > 32 && tok.includes(' ')) {
      for (const sub of tok.split(' ')) {
        if (sub) out.push(sub);
      }
    } else {
      out.push(tok);
    }
  }
  return out.length ? out : [val];
}

/**
 * Wraps a single XML attribute assignment token onto continuation lines bounded
 * by `maxCols`.
 * @param {string} attrStr
 * @param {string} suffix
 * @param {string} contIndent
 * @param {number} maxCols
 * @return {string}
 */
function wrapXmlAttrToken(attrStr, suffix, contIndent, maxCols) {
  const full = contIndent + attrStr + suffix;
  if (full.length <= maxCols) return full;
  const m =
      /^([A-Za-z_:][-A-Za-z0-9._:]*\s*=\s*)(["'])([\s\S]*)\2$/.exec(attrStr);
  if (!m) return full;
  const [, nameEq, quote, val] = m;
  const innerIndent = contIndent + '    ';
  // 1. Space-separated attribute values (sequence patterns, to=, set algebra)
  if (val.includes(' ')) {
    const words = splitWrapWords(val);
    const lines = [];
    let cur = contIndent + nameEq + quote + words[0];
    for (let i = 1; i < words.length; i++) {
      const add =
          ' ' + words[i] + (i === words.length - 1 ? quote + suffix : '');
      if (cur.length + add.length <= maxCols) {
        cur += ' ' + words[i];
      } else {
        lines.push(cur);
        cur = innerIndent + words[i];
      }
    }
    cur += quote + suffix;
    lines.push(cur);
    return lines.join('\n');
  }
  // 2. Unspaced `[...]` bracket literal inside `<set value="[...]"/>`
  if (val.startsWith('[') && val.endsWith(']')) {
    const body = val.slice(1, -1);
    const atoms = [];
    let i = 0;
    while (i < body.length) {
      const s = i;
      i = readBracketSetAtom(body, i);
      if (i < body.length && body[i] === '-' && i + 1 < body.length)
        i = readBracketSetAtom(body, i + 1);
      atoms.push(body.slice(s, i));
    }
    if (atoms.length > 1) {
      const lines = [];
      let cur = contIndent + nameEq + quote + '[' + atoms[0];
      for (let k = 1; k < atoms.length; k++) {
        const tail = k === atoms.length - 1 ? ']' + quote + suffix : '';
        if (cur.length + atoms[k].length + tail.length <= maxCols) {
          cur += atoms[k];
        } else {
          lines.push(cur);
          cur = innerIndent + atoms[k];
        }
      }
      cur += ']' + quote + suffix;
      lines.push(cur);
      return lines.join('\n');
    }
  }
  return full;
}

/**
 * Formats canonical `<orthography>` XML for `maxCols`, keeping elements <=
 * `maxCols` on one line and breaking longer elements at attribute
 * (`field="..."`) boundaries indented by `origIndent + "    "`.
 * @param {*} xml
 * @param {*} maxCols
 * @return {*}
 */
function formatXmlForWidth(xml, maxCols) {
  const canonical = unwrapXmlTags(xml);
  if (!maxCols || maxCols <= 0) return canonical;
  return canonical.split('\n')
      .map(line => {
        if (line.length <= maxCols) return line;
        const tm =
            /^([ \t]*)<([A-Za-z_:][-A-Za-z0-9._:]*)(\s+[\s\S]*?)(\/?>)([ \t]*)$/
                .exec(line);
        if (!tm) return line;
        const [, origIndent, tagName, attrBody, closeP, trailWs] = tm;
        const attrRe = /[A-Za-z_:][-A-Za-z0-9._:]*\s*=\s*(?:"[^"]*"|'[^']*')/g;
        const attrs = [];
        let last = 0;
        let am;
        while ((am = attrRe.exec(attrBody)) !== null) {
          if (attrBody.slice(last, am.index).trim() !== '') return line;
          attrs.push(am[0]);
          last = am.index + am[0].length;
        }
        if (!attrs.length || attrBody.slice(last).trim() !== '') return line;

        const contIndent = origIndent + '    ';
        const out = [];
        let cur = `${origIndent}<${tagName}`;
        for (let i = 0; i < attrs.length; i++) {
          const suffix = i === attrs.length - 1 ? closeP + trailWs : '';
          const cand = `${cur} ${attrs[i]}${suffix}`;
          if (cand.length <= maxCols) {
            cur = cand;
          } else {
            out.push(cur);
            cur = wrapXmlAttrToken(attrs[i], suffix, contIndent, maxCols);
          }
        }
        out.push(cur);
        return out.join('\n');
      })
      .join('\n');
}

// ===========================================================================
// 10a. Extracting <orthography> blocks from arbitrary text / Google Docs
// exports.

/**
 * Normalizes Google Docs / clipboard text before scanning for `<orthography>`
 * blocks.
 * @param {*} raw
 * @return {string}
 */
function normalizeExportText(raw) {
  let s = String(raw || '');
  if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1);
  // Normalize CRLF, CR, vertical tabs (\u000B from Google Docs Shift+Enter),
  // NBSP, and Docs code PUA markers.
  s = s.replace(/\r\n?/g, '\n')
          .replace(/\u000B/g, '\n')
          .replace(/\u00A0/g, ' ')
          .replace(/[\uE900-\uECFF]/g, '');
  // Normalize smart quotes around XML attributes (e.g. id=“foo” -> id="foo")
  // without altering comments/text.
  s = s.replace(
           /([A-Za-z_:][-A-Za-z0-9._:]*\s*=\s*)\u201C([^\u201D]*)\u201D/g,
           '$1"$2"')
          .replace(
              /([A-Za-z_:][-A-Za-z0-9._:]*\s*=\s*)\u2018([^\u2019]*)\u2019/g,
              '$1\'$2\'');
  return s;
}

/**
 * Removes common leading indentation from an extracted `<orthography>` block.
 * @param {string} xml
 * @param {number=} leadingIndent
 * @return {string}
 */
function dedentOrthographyXml(xml, leadingIndent) {
  const lines = xml.split('\n');
  if (lines.length <= 1) return xml.trim();
  let pad = leadingIndent;
  if (!pad) {
    // Infer common indentation of lines 1..end if `<orthography>` started at
    // column 0 of the slice.
    const lastMatch = /^ +/.exec(lines[lines.length - 1]);
    if (lastMatch) pad = lastMatch[0].length;
  }
  if (!pad) return lines.join('\n').trim();
  const prefix = ' '.repeat(pad);
  return lines
      .map((ln, idx) => {
        if (idx === 0) return ln.trimStart();
        if (ln.startsWith(prefix)) return ln.slice(pad);
        return ln;
      })
      .join('\n')
      .trim();
}

/**
 * Infers enclosing CLDR locale/script hints preceding an extracted block.
 * @param {string} text
 * @param {number} orthStart
 * @param {string} orthXml
 * @param {number} index
 * @return {{locale: string, script: ?string}}
 */
function inferLocaleBefore(text, orthStart, orthXml, index) {
  const openTagM = /^<orthography\b([^>]*)>/.exec(orthXml || '');
  if (openTagM) {
    const idAttrM = /\bid\s*=\s*["']([^"']+)["']/.exec(openTagM[1]);
    const parentAttrM = /\bparent\s*=\s*["']([^"']+)["']/.exec(openTagM[1]);
    const parentVal = parentAttrM ? parentAttrM[1].trim() : '';
    if (idAttrM && idAttrM[1].trim()) {
      const idVal = idAttrM[1].trim();
      return {
        locale: idVal,
        script: inferIsoScriptFromHint(parentVal) ||
            inferIsoScriptFromHint(idVal),
      };
    }
  }
  const ldmlStart = text.lastIndexOf('<ldml', orthStart);
  const windowStart =
      Math.max(0, ldmlStart >= 0 ? ldmlStart : orthStart - 1000);
  let ctx = text.slice(windowStart, orthStart);
  const prevClose =
      Math.max(ctx.lastIndexOf('</ldml>'), ctx.lastIndexOf('</orthography>'));
  if (prevClose >= 0) ctx = ctx.slice(prevClose);

  // 1. Enclosing <identity><language type="..."/><script type="..."/><territory
  // type="..."/></identity>
  const idIdx = ctx.lastIndexOf('<identity');
  let enclosingScript = null;
  if (idIdx >= 0) {
    const rawIdSlice = ctx.slice(idIdx);
    const closeId = rawIdSlice.indexOf('</identity>');
    const idSlice = closeId >= 0 ? rawIdSlice.slice(0, closeId) : rawIdSlice;
    const scriptM = /<script\s+type\s*=\s*["']([^"']+)["']/.exec(idSlice);
    if (scriptM) enclosingScript = scriptM[1];
    const langM = /<language\s+type\s*=\s*["']([^"']+)["']/.exec(idSlice);
    if (langM) {
      const terrM = /<territory\s+type\s*=\s*["']([^"']+)["']/.exec(idSlice);
      let loc = langM[1];
      if (enclosingScript) loc += '_' + enclosingScript;
      if (terrM) loc += '_' + terrM[1];
      return {
        locale: loc,
        script: enclosingScript || inferIsoScriptFromHint(loc),
      };
    }
    if (enclosingScript) {
      return {locale: `und_${enclosingScript}`, script: enclosingScript};
    }
  }

  // 2. Nearest preceding `xx_Xxxx.xml` mention (ignoring "inherits xx_Xxxx.xml"
  // / "child of xx_Xxxx.xml"),
  //    plus leading comment inside `<orthography>` itself.
  const strippedCtx = ctx.replace(
      /\b(?:inherits|child\s+of|from)\s+[A-Za-z0-9_.]+\.xml\b/gi, '');
  const xmlMatches = Array.from(strippedCtx.matchAll(
      /\b([A-Za-z]{2,3}(?:_[A-Za-z0-9]{2,8})+)(?:\.[A-Za-z0-9_]+)?\.xml\b/g));
  if (xmlMatches.length > 0) {
    const loc = xmlMatches[xmlMatches.length - 1][1];
    return {locale: loc, script: inferIsoScriptFromHint(loc)};
  }

  const headComment = orthXml.slice(0, 400).replace(
      /\b(?:inherits|child\s+of|from)\s+[A-Za-z0-9_.]+\.xml\b/gi, '');
  const innerM =
      /\b([A-Za-z]{2,3}(?:_[A-Za-z0-9]{2,8})+)(?:\.[A-Za-z0-9_]+)?\.xml\b/.exec(
          headComment);
  if (innerM) {
    return {locale: innerM[1], script: inferIsoScriptFromHint(innerM[1])};
  }

  return {locale: `orthography_${index + 1}`, script: enclosingScript};
}

/**
 * Extracts every valid `<orthography ...>...</orthography>` XML element from
 * arbitrary plain text or a Google Docs `?format=txt` export, skipping inline
 * prose mentions and XML comments containing `<orthography>`.
 * @param {*} text
 * @return {*}
 */
function extractOrthographies(text) {
  const norm = normalizeExportText(text);
  const masked =
      norm.replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '));
  const out = [];

  const findTopLevelLdmlAlias = (ldmlInner) => {
    const re = /<alias\s+([^>]*)\/?>/g;
    let m;
    while ((m = re.exec(ldmlInner)) !== null) {
      const attrs = m[1];
      if (/\bpath\s*=/.test(attrs)) continue;
      const srcMatch = /\bsource\s*=\s*["']([^"']+)["']/.exec(attrs);
      if (!srcMatch) continue;
      const prefix = ldmlInner.slice(0, m.index);
      const stack = [];
      const tagRe = /<(\/?[a-zA-Z0-9_:-]+)(?:\s+[^>]*)?>/g;
      let tm;
      while ((tm = tagRe.exec(prefix)) !== null) {
        if (tm[0].endsWith('/>')) continue;
        const tag = tm[1];
        if (tag.startsWith('/')) {
          const closeName = tag.slice(1);
          if (stack.length > 0 && stack[stack.length - 1] === closeName) {
            stack.pop();
          }
        } else {
          stack.push(tag);
        }
      }
      if (stack.length === 0) {
        return {aliasSource: srcMatch[1], index: m.index};
      }
    }
    return null;
  };

  const ldmlBlocks = [];
  const ldmlBlockRe = /<ldml\b[^>]*>([\s\S]*?)<\/ldml>/g;
  let lm;
  while ((lm = ldmlBlockRe.exec(masked)) !== null) {
    ldmlBlocks.push({
      start: lm.index,
      innerStart: lm.index + lm[0].indexOf(lm[1]),
      innerEnd: lm.index + lm[0].indexOf(lm[1]) + lm[1].length,
      end: lm.index + lm[0].length,
      inner: lm[1],
    });
  }

  const isInLdml = (pos) => ldmlBlocks.some(b => pos >= b.start && pos < b.end);

  const extractOrthographyAt = (start, ldmlBlock) => {
    let el;
    try {
      const parser = new XmlParser(norm, start);
      el = parser.element();
    } catch (_) {
      return null;
    }
    if (!el || el.name !== 'orthography') return null;
    const rawSlice = norm.slice(start, el.end);
    const hasChildElements = el.children.some(ch => ch.name !== undefined);
    const hasProseText =
        el.children.some(ch => ch.text !== undefined && !isBlankText(ch.text));
    const isSelfClosingOrEmpty = el.children.length === 0 &&
        (el.attrs.length > 0 || rawSlice.includes('/>') ||
         /<\/\s*orthography\s*>/.test(rawSlice));
    if (hasProseText || (!hasChildElements && !isSelfClosingOrEmpty)) {
      return null;
    }

    const lineStart = norm.lastIndexOf('\n', start - 1) + 1;
    const indentMatch = /^ +/.exec(norm.slice(lineStart, start));
    const indent = indentMatch ? indentMatch[0].length : 0;
    const dedented = dedentOrthographyXml(rawSlice, indent);
    const xml = unwrapXmlTags(dedented);

    const aliasChild = el.children.find(ch => ch.name === 'alias');
    let aliasSource = null;
    if (aliasChild) {
      const srcAttr =
          aliasChild.attrs && aliasChild.attrs.find(a => a.name === 'source');
      if (srcAttr) aliasSource = srcAttr.value;
    }
    if (!aliasSource && ldmlBlock) {
      const topAlias = findTopLevelLdmlAlias(ldmlBlock.inner);
      if (topAlias && !hasChildElements) {
        aliasSource = topAlias.aliasSource;
      }
    }

    const meta = inferLocaleBefore(norm, start, xml, out.length);
    const rec = {locale: meta.locale};
    if (meta.script) rec.script = meta.script;
    const idAttr = el.attrs.find(a => a.name === 'id');
    if (idAttr && idAttr.value.trim()) {
      rec.orthId = idAttr.value.trim();
    }
    const parentAttr = el.attrs.find(a => a.name === 'parent');
    if (parentAttr && parentAttr.value.trim()) {
      rec.parent = parentAttr.value.trim();
    }

    if (aliasSource) {
      const aliasId = rec.orthId || rec.locale || 'und';
      rec.xml = `<orthography id="${aliasId}" parent="${aliasSource}"/>`;
      rec.aliasSource = aliasSource;
    } else {
      rec.xml = xml;
    }
    out.push(rec);
    return el.end;
  };

  for (const block of ldmlBlocks) {
    const blockMasked = masked.slice(block.innerStart, block.innerEnd);
    const orthoTagRe = /<orthography(?:\s|>|\/)/g;
    let om;
    let foundOrthoInBlock = false;
    while ((om = orthoTagRe.exec(blockMasked)) !== null) {
      const end = extractOrthographyAt(block.innerStart + om.index, block);
      if (end === null) continue;
      foundOrthoInBlock = true;
      orthoTagRe.lastIndex = end - block.innerStart;
    }

    if (!foundOrthoInBlock) {
      const topAlias = findTopLevelLdmlAlias(block.inner);
      if (topAlias) {
        const aliasIdxInDoc = block.innerStart + topAlias.index;
        const meta = inferLocaleBefore(norm, aliasIdxInDoc, '', out.length);
        const rec = {
          locale: meta.locale,
          xml: `<orthography id="${meta.locale}" parent="${topAlias.aliasSource}"/>`,
          aliasSource: topAlias.aliasSource,
        };
        if (meta.script) rec.script = meta.script;
        out.push(rec);
      }
    }
  }

  const globalOrthoRe = /<orthography(?:\s|>|\/)/g;
  let gm;
  while ((gm = globalOrthoRe.exec(masked)) !== null) {
    if (isInLdml(gm.index)) continue;
    const end = extractOrthographyAt(gm.index, null);
    if (end !== null) globalOrthoRe.lastIndex = end;
  }

  return out;
}

// ===========================================================================
// 11. Intelligence features: subset prover, fuzzer, dead-rule analysis,
//     pattern sample generator, edge-case string synthesizer.

/**
 * Parse RFC 7940 LGR XML <lgr> into compiling <orthography> XML.
 * Extracts <data> repertoire (<char> & <range>) into a <set id="repertoire">
 * and <accept id="domain_label">.
 * @param {*} lgrXml
 * @return {*}
 */
function parseLgrToOrthography(lgrXml) {
  const raw = String(lgrXml || '');
  if (!/<(?:[A-Za-z_][\w.-]*:)?lgr[\s>/]/.test(raw)) return null;

  let root;
  try {
    root = parseXmlDocument(raw);
  } catch (_) {
    return null;
  }
  const lgrEl = root.name === 'lgr' || root.name.endsWith(':lgr') ?
      root :
      root.children.find(
          ch => ch.name === 'lgr' || (ch.name && ch.name.endsWith(':lgr')));
  if (!lgrEl) return null;
  const dataEl = lgrEl.children.find(
      ch => ch.name === 'data' || (ch.name && ch.name.endsWith(':data')));
  if (!dataEl) return null;

  const escParts = [];
  const multiSeqs = [];
  let lgrScript = null;
  const noteLgrCp = cp => {
    if (lgrScript) return;
    const sc = inferIsoScriptFromCp(cp);
    if (sc) lgrScript = sc;
  };
  const getAttr = (el, nm) => {
    const a = el.attrs.find(x => x.name === nm);
    return a ? a.value.trim() : null;
  };
  for (const ch of dataEl.children) {
    if (!ch.name) continue;
    const local = ch.name.includes(':') ? ch.name.split(':').pop() : ch.name;
    if (local === 'range') {
      const fHex = getAttr(ch, 'first-cp');
      const lHex = getAttr(ch, 'last-cp');
      if (fHex && lHex && /^[0-9A-Fa-f]{4,6}$/.test(fHex) &&
          /^[0-9A-Fa-f]{4,6}$/.test(lHex)) {
        const lo = parseInt(fHex, 16);
        const hi = parseInt(lHex, 16);
        if (isScalar(lo) && isScalar(hi) && lo <= hi) {
          noteLgrCp(lo);
          escParts.push(
              lo === hi         ? uPlus(lo) :
                  lo + 1 === hi ? `${uPlus(lo)} ${uPlus(hi)}` :
                                  `${uPlus(lo)} - ${uPlus(hi)}`);
        }
      }
    } else if (local === 'char') {
      const cpStr = getAttr(ch, 'cp');
      if (!cpStr) continue;
      const parts = cpStr.split(/\s+/).filter(Boolean);
      if (parts.length === 0 ||
          !parts.every(p => /^[0-9A-Fa-f]{4,6}$/.test(p))) {
        continue;
      }
      const cps = parts.map(p => parseInt(p, 16));
      if (!cps.every(isScalar)) continue;
      
      let isSelfReflexiveOor = false;
      for (const sub of ch.children) {
        if (!sub.name) continue;
        const subLocal = sub.name.includes(':') ? sub.name.split(':').pop() : sub.name;
        if (subLocal === 'var') {
          const vCp = getAttr(sub, 'cp');
          const vType = getAttr(sub, 'type');
          if (vType === 'out-of-repertoire-var' && vCp === cpStr) {
            isSelfReflexiveOor = true;
            break;
          }
        }
      }
      if (isSelfReflexiveOor) continue;

      for (const cp of cps) noteLgrCp(cp);
      if (cps.length === 1) {
        escParts.push(uPlus(cps[0]));
      } else {
        multiSeqs.push(cps.map(uPlus).join(' '));
      }
    }
  }
  if (escParts.length === 0 && multiSeqs.length === 0) return null;

  const lines = [
    `<orthography id="${lgrScript || 'Latn'}" unicodeVersion="17.0">`,
    '  <definitions>',
    '    <!-- Imported from RFC 7940 LGR XML repertoire -->',
  ];
  const branches = [];
  if (escParts.length > 0) {
    lines.push(`    <set id="repertoire" value="[${escParts.join(' ')}]"/>`);
    branches.push('repertoire');
  }
  branches.push(...multiSeqs);
  // Sequence patterns take no parentheses, so a label unit that is a choice
  // or a multi-code-point sequence is named before it is repeated.
  let labelUnit = 'repertoire';
  if (!(branches.length === 1 && branches[0] === 'repertoire')) {
    lines.push(
        '    <!-- One label unit: a repertoire code point or an imported multi-code-point sequence -->',
        `    <pattern id="label_unit" match="${branches.join(' | ')}"/>`);
    labelUnit = 'label_unit';
  }
  lines.push(
      '  </definitions>',
      '  <validation>',
      '    <!-- Whole-label repertoire check imported from LGR <data> -->',
      `    <accept match="${labelUnit}+"/>`,
      '  </validation>', '</orthography>');
  return lines.join('\n');
}

/**
 * Parse UCD DoNotEmit.txt format lines (2-field or 3-field) into {from,
 * to, kind} records. Supports both "093E 0947 ; 094B" (◌ा + ◌े → ◌ो) and UCD
 * 3-field "0905 093E; 0906; Indic_Vowel_Letter # ..." (अ + ◌ा → आ).
 * @param {*} text
 * @return {*}
 */
function parseDoNotEmitToOrthography(text) {
  const lineRe =
      /^[ \t]*([0-9A-Fa-f]{4,6}(?:[ \t]+[0-9A-Fa-f]{4,6})*)[ \t]*;[ \t]*([0-9A-Fa-f]{4,6}(?:[ \t]+[0-9A-Fa-f]{4,6})*)(?:[ \t]*;[ \t]*([A-Za-z0-9_]+))?[ \t]*(?:#.*)?\r?$/gm;
  const rules = [];
  let m;
  while ((m = lineRe.exec(text)) !== null) {
    const fromCps = m[1].trim().split(/\s+/).map(h => parseInt(h, 16));
    const toCps = m[2].trim().split(/\s+/).map(h => parseInt(h, 16));
    if (!fromCps.every(isScalar) || !toCps.every(isScalar)) continue;
    rules.push({from: fromCps, to: toCps, kind: m[3] || ''});
  }
  return rules;
}

// Shared tolerant XML comment/tag scanners reused by the demo UI
// (highlighting, comment stripping, Cmd+/ toggling, and hover indexing).
const XML_COMMENTED_EL_RE = new RegExp(
    '^\\s*<\\/?(?:' +
    PRIMITIVE_TAG_NAMES
        .concat([
          'definitions', 'validation', 'visual', 'reading', 'matching',
          'skeleton', 'orthography'
        ])
        .join('|') +
    ')\\b');

const XML_LEAF_TAG_SCAN_RE_SRC =
    '<!--[\\s\\S]*?(?:-->|$)|<(?:' + PRIMITIVE_TAG_NAMES.join('|') +
    ')\\b(?:"[^"]*"|\'[^\']*\'|[^>"\'<])*?\\/>';

const XML_TOKEN_SCAN_RE_SRC =
    '<!--[\\s\\S]*?(?:-->|$)|<\\/?[A-Za-z_:](?:"[^"]*"|\'[^\']*\'|[^>"\'<])*>';

/**
 * Creates a fresh global scanner regex matching XML comments and tags.
 * @return {!RegExp}
 */
function createXmlTokenScanRe() {
  return new RegExp(XML_TOKEN_SCAN_RE_SRC, 'g');
}

/**
 * Escapes consecutive hyphens in XML comment text for XML 1.0 validity.
 * @param {string} s
 * @return {string}
 */
function escapeCommentDashes(s) {
  return String(s).replace(/-(?= *(?:-|$))/g, '- ');
}

/**
 * Unescapes hyphen pairs produced by `escapeCommentDashes`.
 * @param {string} s
 * @return {string}
 */
function unescapeCommentDashes(s) {
  return String(s).replace(/- (?= *(?:-|$))/g, '-');
}

/**
 * Strips comment delimiters and normalizes whitespace in a raw XML comment.
 * @param {string} rawComment
 * @return {string}
 */
function cleanXmlCommentText(rawComment) {
  return rawComment.replace(/^<!--/, '')
      .replace(/-->$/, '')
      .split('\n')
      .map(ln => ln.trim())
      .filter(Boolean)
      .join(' ');
}

/**
 * Strips XML comments and collapses vacated blank lines, optionally retaining
 * commented-out rule elements.
 * @param {string} xml
 * @param {*=} opts
 * @return {string}
 */
function stripXmlComments(xml, opts) {
  const keepEls = Boolean(opts && opts.keepCommentedElements);
  const S = '\uE000';
  const E = '\uE001';
  const marked = String(xml).replace(/<!--[\s\S]*?-->/g, match => {
    if (keepEls && XML_COMMENTED_EL_RE.test(match.slice(4, -3))) {
      return match;
    }
    return S + '\n'.repeat((match.match(/\n/g) || []).length) + E;
  });
  const keptLines = [];
  let inComment = false;
  for (const rawLine of marked.split('\n')) {
    let line = rawLine;
    let hadMarker = false;
    if (inComment) {
      hadMarker = true;
      const endIdx = line.indexOf(E);
      if (endIdx < 0) continue;
      line = line.slice(endIdx + 1);
      inComment = false;
    }
    if (line.includes(S)) {
      hadMarker = true;
      line = line.replace(/\uE000[^\uE001]*\uE001/g, '');
      const openIdx = line.indexOf(S);
      if (openIdx >= 0) {
        line = line.slice(0, openIdx);
        inComment = true;
      }
    }
    if (hadMarker) {
      const cleaned = line.replace(/[ \t]+$/, '');
      if (cleaned.trim()) keptLines.push(cleaned);
    } else {
      keptLines.push(line);
    }
  }
  const openTagRe =
      /^([ \t]*<(?:orthography|definitions|validation|visual|reading|matching|skeleton|wellFormedness|visualNormalization|readingNormalization|indexNormalization|ldml)\b[^>]*>)\n(?:[ \t]*\n)+/gm;
  const closeTagRe =
      /\n(?:[ \t]*\n)+([ \t]*<\/(?:orthography|definitions|validation|visual|reading|matching|skeleton|wellFormedness|visualNormalization|readingNormalization|indexNormalization|ldml)\s*>)/gm;
  return keptLines.join('\n')
             .replace(/\n(?:[ \t]*\n){2,}/g, '\n\n')
             .replace(openTagRe, '$1\n')
             .replace(closeTagRe, '\n$1')
             .trim() +
      '\n';
}

const _XML_PRIM_TAG_SET = new Set(PRIMITIVE_TAG_NAMES);

/**
 * Parses tag names, line spans, and id attributes for XML tags in `xml`.
 * @param {string} xml
 * @return {!Array<*>}
 */
function parseXmlTagMetaList(xml) {
  const tokenRe = createXmlTokenScanRe();
  const lineStarts = [0];
  for (let i = 0; i < xml.length; i++) {
    if (xml.charCodeAt(i) === 10) lineStarts.push(i + 1);
  }
  const line1At = off => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= off)
        lo = mid;
      else
        hi = mid - 1;
    }
    return lo + 1;
  };
  const tags = [];
  const openStack = [];
  let pendingComments = [];
  let groupComment = '';
  let groupTag = '';
  let prevEnd = 0;
  let lastElem = null;
  let primOrd = 0;
  let m;

  while ((m = tokenRe.exec(xml)) !== null) {
    const between = xml.slice(prevEnd, m.index);
    const hasBlankGap = /\n[ \t]*\n/.test(between);
    const sameLineAsPrev = lastElem !== null && !between.includes('\n');
    const tok = m[0];
    prevEnd = m.index + tok.length;

    if (tok.startsWith('<!--')) {
      const cleaned = cleanXmlCommentText(tok);
      if (!cleaned) continue;
      if (sameLineAsPrev) {
        lastElem.inlineComment = lastElem.inlineComment ?
            `${lastElem.inlineComment} ${cleaned}` :
            cleaned;
        lastElem.groupComment = '';
        groupComment = '';
      } else {
        if (hasBlankGap) {
          if (openStack.length === 1 && openStack[0].tag === 'orthography' &&
              !openStack[0].ownComment && pendingComments.length > 0) {
            openStack[0].ownComment = pendingComments.join(' ');
          }
          pendingComments = [];
          groupComment = '';
        }
        pendingComments.push(cleaned);
      }
      continue;
    }

    lastElem = null;
    if (hasBlankGap) {
      if (openStack.length === 1 && openStack[0].tag === 'orthography' &&
          !openStack[0].ownComment && pendingComments.length > 0) {
        openStack[0].ownComment = pendingComments.join(' ');
        pendingComments = [];
      }
      groupComment = '';
    }

    const closeM = /^<\/([A-Za-z_:][-A-Za-z0-9._:]*)\s*>$/.exec(tok);
    if (closeM) {
      const tName = closeM[1];
      let matchedOpen = null;
      for (let k = openStack.length - 1; k >= 0; k--) {
        if (openStack[k].tag === tName) {
          matchedOpen = openStack.splice(k, 1)[0];
          break;
        }
      }
      pendingComments = [];
      groupComment = '';
      tags.push(matchedOpen || {
        tag: tName,
        attrs: Object.create(null),
        ord: null,
        line: line1At(m.index),
        ownComment: '',
        inlineComment: '',
        groupComment: '',
      });
      continue;
    }

    const openM = /^<([A-Za-z_:][-A-Za-z0-9._:]*)([\s\S]*?)(\/?)>$/.exec(tok);
    if (!openM) {
      tags.push({
        tag: 'orthography',
        attrs: Object.create(null),
        ord: null,
        line: line1At(m.index),
        ownComment: '',
        inlineComment: '',
        groupComment: '',
      });
      continue;
    }
    const [, tName, attrPart, selfSlash] = openM;
    const attrs = Object.create(null);
    const attrRe =
        /([A-Za-z_:][-A-Za-z0-9._:]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let am;
    while ((am = attrRe.exec(attrPart)) !== null) {
      attrs[am[1]] = am[2] !== undefined ? am[2] : am[3];
    }
    const ownComment = pendingComments.join(' ');
    pendingComments = [];
    if (ownComment) {
      groupComment = ownComment;
      groupTag = tName;
    } else if (groupTag !== tName) {
      groupComment = '';
    }
    const entry = {
      tag: tName,
      attrs,
      ord: _XML_PRIM_TAG_SET.has(tName) ? primOrd++ : null,
      line: line1At(m.index),
      ownComment,
      inlineComment: '',
      groupComment: !ownComment && groupTag === tName ? groupComment : '',
    };
    tags.push(entry);
    lastElem = entry;
    if (!selfSlash) openStack.push(entry);
  }
  return tags;
}

export {
  Source,
  XmlParser,
  extractOrthographies,
  formatXmlForWidth,
  isBlankText,
  parseDoNotEmitToOrthography,
  parseLgrToOrthography,
  parseXmlDocument,
  unwrapXmlTags,
};
export {XML_COMMENTED_EL_RE};
export {XML_LEAF_TAG_SCAN_RE_SRC};
export {XML_TOKEN_SCAN_RE_SRC};
export {createXmlTokenScanRe};
export {escapeCommentDashes};
export {unescapeCommentDashes};
export {cleanXmlCommentText};
export {stripXmlComments};
export {parseXmlTagMetaList};
