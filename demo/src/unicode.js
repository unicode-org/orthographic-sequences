/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * unicode.js: Unicode character name resolution, short token helpers, script inference, and NFC composition tables.
 */

import {
  ANY_SET,
  PatternError,
  RESERVED,
  UPPER_CHAR_RE,
  chr,
  fromCps,
  hex4,
  isScalar,
  rangesNormalize,
  setDiff,
  setHas,
  setIntersect,
  setSize,
  toCps,
} from './core.js';
import {
  UCD_GC_BLOBS,
  UCD_GC_LONG_NAMES,
  UCD_JT_BLOBS,
  UCD_JT_LONG_NAMES,
  UCD_PROPS_VERSION,
  UCD_SCRIPT_BLOBS,
  UCD_SCRIPT_LONG_NAMES,
} from './data/ucd_props.js';
import {
  ALL_UCD_SCRIPTS,
  GENERIC_UNICODE_MODIFIER_TOKENS,
  ISO_SCRIPT_TO_UCD,
  LIKELY_SCRIPT_BY_LANG,
  LIKELY_SCRIPT_BY_LANG_REGION,
  NFC_COMP_SCAN_RANGES,
  SCRIPT_META,
  SHORT_CHAR_ABBREVS,
  SHORT_UNICODE_SYLLABLE_TOKENS,
  UCD_FORMAL_ALIASES_BLOB,
  UCD_NAME_BLOB,
  UCD_NAME_PREFIXES,
  UCD_WORD_TOKENS,
  UND_LATN_REGIONS,
  UNICODE_NAME_ALIASES,
  UNSUPPORTED_ISO_SCRIPTS,
} from './data/ucd_names.js';

let _ucdNameMap = null;

let _ucdIndexedList = null;

/**
 * Builds and memoizes the packed Unicode character-name map.
 * @return {!Map<number, string>}
 */
function getUcdNameMap() {
  if (_ucdNameMap) return _ucdNameMap;
  _ucdNameMap = new Map();
  const prefMap = new Map(UCD_NAME_PREFIXES);
  const wordMap = new Map(UCD_WORD_TOKENS);
  let cp = 0;
  for (const entry of UCD_NAME_BLOB.split(';')) {
    if (!entry) continue;
    let body = entry;
    const colon = entry.indexOf(':');
    if (colon >= 0) {
      cp += parseInt(entry.slice(0, colon), 16);
      body = entry.slice(colon + 1);
    } else {
      cp += 1;
    }
    if (body.startsWith('~') && prefMap.has(body.slice(0, 2))) {
      body = prefMap.get(body.slice(0, 2)) + body.slice(2);
    }
    body = body.replace(
        /(?:![0-9A-Za-z]|~[a-z])/g, tok => wordMap.get(tok) || tok);
    _ucdNameMap.set(cp, body);
  }
  for (let i = 1; i <= 16; i++) {
    _ucdNameMap.set(0xFE00 + i - 1, `VARIATION SELECTOR-${i}|VS${i}`);
  }
  for (let i = 17; i <= 256; i++) {
    _ucdNameMap.set(0xE0100 + i - 17, `VARIATION SELECTOR-${i}|VS${i}`);
  }
  _ucdNameMap.set(0x11FC0, 'TAMIL FRACTION ONE THREE-HUNDRED-AND-TWENTIETH');
_ucdNameMap.set(0x11FC1, 'TAMIL FRACTION ONE ONE-HUNDRED-AND-SIXTIETH');
_ucdNameMap.set(0x11FC2, 'TAMIL FRACTION ONE EIGHTIETH');
_ucdNameMap.set(0x11FC3, 'TAMIL FRACTION ONE SIXTY-FOURTH');
_ucdNameMap.set(0x11FC4, 'TAMIL FRACTION ONE FORTIETH');
_ucdNameMap.set(0x11FC5, 'TAMIL FRACTION ONE THIRTY-SECOND');
_ucdNameMap.set(0x11FC6, 'TAMIL FRACTION THREE EIGHTIETHS');
_ucdNameMap.set(0x11FC7, 'TAMIL FRACTION THREE SIXTY-FOURTHS');
_ucdNameMap.set(0x11FC8, 'TAMIL FRACTION ONE TWENTIETH');
_ucdNameMap.set(0x11FC9, 'TAMIL FRACTION ONE SIXTEENTH-1');
_ucdNameMap.set(0x11FCA, 'TAMIL FRACTION ONE SIXTEENTH-2');
_ucdNameMap.set(0x11FCB, 'TAMIL FRACTION ONE TENTH');
_ucdNameMap.set(0x11FCC, 'TAMIL FRACTION ONE EIGHTH');
_ucdNameMap.set(0x11FCD, 'TAMIL FRACTION THREE TWENTIETHS');
_ucdNameMap.set(0x11FCE, 'TAMIL FRACTION THREE SIXTEENTHS');
_ucdNameMap.set(0x11FCF, 'TAMIL FRACTION ONE FIFTH');
_ucdNameMap.set(0x11FD0, 'TAMIL FRACTION ONE QUARTER');
_ucdNameMap.set(0x11FD1, 'TAMIL FRACTION ONE HALF-1');
_ucdNameMap.set(0x11FD2, 'TAMIL FRACTION ONE HALF-2');
_ucdNameMap.set(0x11FD3, 'TAMIL FRACTION THREE QUARTERS');
_ucdNameMap.set(0x11FD4, 'TAMIL FRACTION DOWNSCALING FACTOR KIIZH');
_ucdNameMap.set(0x11FD5, 'TAMIL SIGN NEL');
_ucdNameMap.set(0x11FD6, 'TAMIL SIGN CEVITU');
_ucdNameMap.set(0x11FD7, 'TAMIL SIGN AAZHAAKKU');
_ucdNameMap.set(0x11FD8, 'TAMIL SIGN UZHAKKU');
_ucdNameMap.set(0x11FD9, 'TAMIL SIGN MUUVUZHAKKU');
_ucdNameMap.set(0x11FDA, 'TAMIL SIGN KURUNI');
_ucdNameMap.set(0x11FDB, 'TAMIL SIGN PATHAKKU');
_ucdNameMap.set(0x11FDC, 'TAMIL SIGN MUKKURUNI');
_ucdNameMap.set(0x11FDD, 'TAMIL SIGN KAACU');
_ucdNameMap.set(0x11FDE, 'TAMIL SIGN PANAM');
_ucdNameMap.set(0x11FDF, 'TAMIL SIGN PON');
_ucdNameMap.set(0x11FE0, 'TAMIL SIGN VARAAKAN');
_ucdNameMap.set(0x11FE1, 'TAMIL SIGN PAARAM');
_ucdNameMap.set(0x11FE2, 'TAMIL SIGN KUZHI');
_ucdNameMap.set(0x11FE3, 'TAMIL SIGN VELI');
_ucdNameMap.set(0x11FE4, 'TAMIL WET CULTIVATION SIGN');
_ucdNameMap.set(0x11FE5, 'TAMIL DRY CULTIVATION SIGN');
_ucdNameMap.set(0x11FE6, 'TAMIL LAND SIGN');
_ucdNameMap.set(0x11FE7, 'TAMIL SALT PAN SIGN');
_ucdNameMap.set(0x11FE8, 'TAMIL TRADITIONAL CREDIT SIGN');
_ucdNameMap.set(0x11FE9, 'TAMIL TRADITIONAL NUMBER SIGN');
_ucdNameMap.set(0x11FEA, 'TAMIL CURRENT SIGN');
_ucdNameMap.set(0x11FEB, 'TAMIL AND ODD SIGN');
_ucdNameMap.set(0x11FEC, 'TAMIL SPENT SIGN');
_ucdNameMap.set(0x11FED, 'TAMIL TOTAL SIGN');
_ucdNameMap.set(0x11FEE, 'TAMIL IN POSSESSION SIGN');
_ucdNameMap.set(0x11FEF, 'TAMIL STARTING FROM SIGN');
_ucdNameMap.set(0x11FF0, 'TAMIL SIGN MUTHALIYA');
_ucdNameMap.set(0x11FF1, 'TAMIL SIGN VAKAIYARAA');
_ucdNameMap.set(0x11FFF, 'TAMIL PUNCTUATION END OF TEXT');
_ucdNameMap.set(0x111E1, 'SINHALA ARCHAIC DIGIT ONE');
_ucdNameMap.set(0x111E2, 'SINHALA ARCHAIC DIGIT TWO');
_ucdNameMap.set(0x111E3, 'SINHALA ARCHAIC DIGIT THREE');
_ucdNameMap.set(0x111E4, 'SINHALA ARCHAIC DIGIT FOUR');
_ucdNameMap.set(0x111E5, 'SINHALA ARCHAIC DIGIT FIVE');
_ucdNameMap.set(0x111E6, 'SINHALA ARCHAIC DIGIT SIX');
_ucdNameMap.set(0x111E7, 'SINHALA ARCHAIC DIGIT SEVEN');
_ucdNameMap.set(0x111E8, 'SINHALA ARCHAIC DIGIT EIGHT');
_ucdNameMap.set(0x111E9, 'SINHALA ARCHAIC DIGIT NINE');
_ucdNameMap.set(0x111EA, 'SINHALA ARCHAIC NUMBER TEN');
_ucdNameMap.set(0x111EB, 'SINHALA ARCHAIC NUMBER TWENTY');
_ucdNameMap.set(0x111EC, 'SINHALA ARCHAIC NUMBER THIRTY');
_ucdNameMap.set(0x111ED, 'SINHALA ARCHAIC NUMBER FORTY');
_ucdNameMap.set(0x111EE, 'SINHALA ARCHAIC NUMBER FIFTY');
_ucdNameMap.set(0x111EF, 'SINHALA ARCHAIC NUMBER SIXTY');
_ucdNameMap.set(0x111F0, 'SINHALA ARCHAIC NUMBER SEVENTY');
_ucdNameMap.set(0x111F1, 'SINHALA ARCHAIC NUMBER EIGHTY');
_ucdNameMap.set(0x111F2, 'SINHALA ARCHAIC NUMBER NINETY');
_ucdNameMap.set(0x111F3, 'SINHALA ARCHAIC NUMBER ONE HUNDRED');
_ucdNameMap.set(0x111F4, 'SINHALA ARCHAIC NUMBER ONE THOUSAND');
_ucdNameMap.set(0xA830, 'NORTH INDIC FRACTION ONE QUARTER');
_ucdNameMap.set(0xA831, 'NORTH INDIC FRACTION ONE HALF');
_ucdNameMap.set(0xA832, 'NORTH INDIC FRACTION THREE QUARTERS');
_ucdNameMap.set(0xA833, 'NORTH INDIC FRACTION ONE SIXTEENTH');
_ucdNameMap.set(0xA834, 'NORTH INDIC FRACTION ONE EIGHTH');
_ucdNameMap.set(0xA835, 'NORTH INDIC FRACTION THREE SIXTEENTHS');
_ucdNameMap.set(0xA836, 'NORTH INDIC QUARTER MARK');
_ucdNameMap.set(0xA837, 'NORTH INDIC PLACEHOLDER MARK');
_ucdNameMap.set(0xA838, 'NORTH INDIC RUPEE MARK');
_ucdNameMap.set(0xA839, 'NORTH INDIC QUANTITY MARK');
_ucdNameMap.set(0x11301, 'GRANTHA SIGN CANDRABINDU');
_ucdNameMap.set(0x11303, 'GRANTHA SIGN VISARGA');
_ucdNameMap.set(0x1133B, 'COMBINING BINDU BELOW');
_ucdNameMap.set(0x1133C, 'GRANTHA SIGN NUKTA');
_ucdNameMap.set(0x1D00, 'LATIN LETTER SMALL CAPITAL A');
_ucdNameMap.set(0x1D01, 'LATIN LETTER SMALL CAPITAL AE');
_ucdNameMap.set(0x1D02, 'LATIN SMALL LETTER TURNED AE');
_ucdNameMap.set(0x1D03, 'LATIN LETTER SMALL CAPITAL BARRED B');
_ucdNameMap.set(0x1D04, 'LATIN LETTER SMALL CAPITAL C');
_ucdNameMap.set(0x1D05, 'LATIN LETTER SMALL CAPITAL D');
_ucdNameMap.set(0x1D06, 'LATIN LETTER SMALL CAPITAL ETH');
_ucdNameMap.set(0x1D07, 'LATIN LETTER SMALL CAPITAL E');
_ucdNameMap.set(0x1D08, 'LATIN SMALL LETTER TURNED OPEN E');
_ucdNameMap.set(0x1D09, 'LATIN SMALL LETTER TURNED I');
_ucdNameMap.set(0x1D0A, 'LATIN LETTER SMALL CAPITAL J');
_ucdNameMap.set(0x1D0B, 'LATIN LETTER SMALL CAPITAL K');
_ucdNameMap.set(0x1D0C, 'LATIN LETTER SMALL CAPITAL L WITH STROKE');
_ucdNameMap.set(0x1D0D, 'LATIN LETTER SMALL CAPITAL M');
_ucdNameMap.set(0x1D0E, 'LATIN LETTER SMALL CAPITAL REVERSED N');
_ucdNameMap.set(0x1D0F, 'LATIN LETTER SMALL CAPITAL O');
_ucdNameMap.set(0x1D10, 'LATIN LETTER SMALL CAPITAL OPEN O');
_ucdNameMap.set(0x1D11, 'LATIN SMALL LETTER SIDEWAYS O');
_ucdNameMap.set(0x1D12, 'LATIN SMALL LETTER SIDEWAYS OPEN O');
_ucdNameMap.set(0x1D13, 'LATIN SMALL LETTER SIDEWAYS O WITH STROKE');
_ucdNameMap.set(0x1D14, 'LATIN SMALL LETTER TURNED OE');
_ucdNameMap.set(0x1D15, 'LATIN LETTER SMALL CAPITAL OU');
_ucdNameMap.set(0x1D16, 'LATIN SMALL LETTER TOP HALF O');
_ucdNameMap.set(0x1D17, 'LATIN SMALL LETTER BOTTOM HALF O');
_ucdNameMap.set(0x1D18, 'LATIN LETTER SMALL CAPITAL P');
_ucdNameMap.set(0x1D19, 'LATIN LETTER SMALL CAPITAL REVERSED R');
_ucdNameMap.set(0x1D1A, 'LATIN LETTER SMALL CAPITAL TURNED R');
_ucdNameMap.set(0x1D1B, 'LATIN LETTER SMALL CAPITAL T');
_ucdNameMap.set(0x1D1C, 'LATIN LETTER SMALL CAPITAL U');
_ucdNameMap.set(0x1D1D, 'LATIN SMALL LETTER SIDEWAYS U');
_ucdNameMap.set(0x1D1E, 'LATIN SMALL LETTER SIDEWAYS DIAERESIZED U');
_ucdNameMap.set(0x1D1F, 'LATIN SMALL LETTER SIDEWAYS TURNED M');
_ucdNameMap.set(0x1D20, 'LATIN LETTER SMALL CAPITAL V');
_ucdNameMap.set(0x1D21, 'LATIN LETTER SMALL CAPITAL W');
_ucdNameMap.set(0x1D22, 'LATIN LETTER SMALL CAPITAL Z');
_ucdNameMap.set(0x1D23, 'LATIN LETTER SMALL CAPITAL EZH');
_ucdNameMap.set(0x1D24, 'LATIN LETTER VOICED LARYNGEAL SPIRANT');
_ucdNameMap.set(0x1D25, 'LATIN LETTER AIN');
_ucdNameMap.set(0x1D26, 'GREEK LETTER SMALL CAPITAL GAMMA');
_ucdNameMap.set(0x1D27, 'GREEK LETTER SMALL CAPITAL LAMDA');
_ucdNameMap.set(0x1D28, 'GREEK LETTER SMALL CAPITAL PI');
_ucdNameMap.set(0x1D29, 'GREEK LETTER SMALL CAPITAL RHO');
_ucdNameMap.set(0x1D2A, 'GREEK LETTER SMALL CAPITAL PSI');
_ucdNameMap.set(0x1D2B, 'CYRILLIC LETTER SMALL CAPITAL EL');
_ucdNameMap.set(0x1D2C, 'MODIFIER LETTER CAPITAL A');
_ucdNameMap.set(0x1D2D, 'MODIFIER LETTER CAPITAL AE');
_ucdNameMap.set(0x1D2E, 'MODIFIER LETTER CAPITAL B');
_ucdNameMap.set(0x1D2F, 'MODIFIER LETTER CAPITAL BARRED B');
_ucdNameMap.set(0x1D30, 'MODIFIER LETTER CAPITAL D');
_ucdNameMap.set(0x1D31, 'MODIFIER LETTER CAPITAL E');
_ucdNameMap.set(0x1D32, 'MODIFIER LETTER CAPITAL REVERSED E');
_ucdNameMap.set(0x1D33, 'MODIFIER LETTER CAPITAL G');
_ucdNameMap.set(0x1D34, 'MODIFIER LETTER CAPITAL H');
_ucdNameMap.set(0x1D35, 'MODIFIER LETTER CAPITAL I');
_ucdNameMap.set(0x1D36, 'MODIFIER LETTER CAPITAL J');
_ucdNameMap.set(0x1D37, 'MODIFIER LETTER CAPITAL K');
_ucdNameMap.set(0x1D38, 'MODIFIER LETTER CAPITAL L');
_ucdNameMap.set(0x1D39, 'MODIFIER LETTER CAPITAL M');
_ucdNameMap.set(0x1D3A, 'MODIFIER LETTER CAPITAL N');
_ucdNameMap.set(0x1D3B, 'MODIFIER LETTER CAPITAL REVERSED N');
_ucdNameMap.set(0x1D3C, 'MODIFIER LETTER CAPITAL O');
_ucdNameMap.set(0x1D3D, 'MODIFIER LETTER CAPITAL OU');
_ucdNameMap.set(0x1D3E, 'MODIFIER LETTER CAPITAL P');
_ucdNameMap.set(0x1D3F, 'MODIFIER LETTER CAPITAL R');
_ucdNameMap.set(0x1D40, 'MODIFIER LETTER CAPITAL T');
_ucdNameMap.set(0x1D41, 'MODIFIER LETTER CAPITAL U');
_ucdNameMap.set(0x1D42, 'MODIFIER LETTER CAPITAL W');
_ucdNameMap.set(0x1D43, 'MODIFIER LETTER SMALL A');
_ucdNameMap.set(0x1D44, 'MODIFIER LETTER SMALL TURNED A');
_ucdNameMap.set(0x1D45, 'MODIFIER LETTER SMALL ALPHA');
_ucdNameMap.set(0x1D46, 'MODIFIER LETTER SMALL TURNED AE');
_ucdNameMap.set(0x1D47, 'MODIFIER LETTER SMALL B');
_ucdNameMap.set(0x1D48, 'MODIFIER LETTER SMALL D');
_ucdNameMap.set(0x1D49, 'MODIFIER LETTER SMALL E');
_ucdNameMap.set(0x1D4A, 'MODIFIER LETTER SMALL SCHWA');
_ucdNameMap.set(0x1D4B, 'MODIFIER LETTER SMALL OPEN E');
_ucdNameMap.set(0x1D4C, 'MODIFIER LETTER SMALL TURNED OPEN E');
_ucdNameMap.set(0x1D4D, 'MODIFIER LETTER SMALL G');
_ucdNameMap.set(0x1D4E, 'MODIFIER LETTER SMALL TURNED I');
_ucdNameMap.set(0x1D4F, 'MODIFIER LETTER SMALL K');
_ucdNameMap.set(0x1D50, 'MODIFIER LETTER SMALL M');
_ucdNameMap.set(0x1D51, 'MODIFIER LETTER SMALL ENG');
_ucdNameMap.set(0x1D52, 'MODIFIER LETTER SMALL O');
_ucdNameMap.set(0x1D53, 'MODIFIER LETTER SMALL OPEN O');
_ucdNameMap.set(0x1D54, 'MODIFIER LETTER SMALL TOP HALF O');
_ucdNameMap.set(0x1D55, 'MODIFIER LETTER SMALL BOTTOM HALF O');
_ucdNameMap.set(0x1D56, 'MODIFIER LETTER SMALL P');
_ucdNameMap.set(0x1D57, 'MODIFIER LETTER SMALL T');
_ucdNameMap.set(0x1D58, 'MODIFIER LETTER SMALL U');
_ucdNameMap.set(0x1D59, 'MODIFIER LETTER SMALL SIDEWAYS U');
_ucdNameMap.set(0x1D5A, 'MODIFIER LETTER SMALL TURNED M');
_ucdNameMap.set(0x1D5B, 'MODIFIER LETTER SMALL V');
_ucdNameMap.set(0x1D5C, 'MODIFIER LETTER SMALL AIN');
_ucdNameMap.set(0x1D5D, 'MODIFIER LETTER SMALL BETA');
_ucdNameMap.set(0x1D5E, 'MODIFIER LETTER SMALL GREEK GAMMA');
_ucdNameMap.set(0x1D5F, 'MODIFIER LETTER SMALL DELTA');
_ucdNameMap.set(0x1D60, 'MODIFIER LETTER SMALL GREEK PHI');
_ucdNameMap.set(0x1D61, 'MODIFIER LETTER SMALL CHI');
_ucdNameMap.set(0x1D62, 'LATIN SUBSCRIPT SMALL LETTER I');
_ucdNameMap.set(0x1D63, 'LATIN SUBSCRIPT SMALL LETTER R');
_ucdNameMap.set(0x1D64, 'LATIN SUBSCRIPT SMALL LETTER U');
_ucdNameMap.set(0x1D65, 'LATIN SUBSCRIPT SMALL LETTER V');
_ucdNameMap.set(0x1D66, 'GREEK SUBSCRIPT SMALL LETTER BETA');
_ucdNameMap.set(0x1D67, 'GREEK SUBSCRIPT SMALL LETTER GAMMA');
_ucdNameMap.set(0x1D68, 'GREEK SUBSCRIPT SMALL LETTER RHO');
_ucdNameMap.set(0x1D69, 'GREEK SUBSCRIPT SMALL LETTER PHI');
_ucdNameMap.set(0x1D6A, 'GREEK SUBSCRIPT SMALL LETTER CHI');
_ucdNameMap.set(0x1D6B, 'LATIN SMALL LETTER UE');
_ucdNameMap.set(0x1D6C, 'LATIN SMALL LETTER B WITH MIDDLE TILDE');
_ucdNameMap.set(0x1D6D, 'LATIN SMALL LETTER D WITH MIDDLE TILDE');
_ucdNameMap.set(0x1D6E, 'LATIN SMALL LETTER F WITH MIDDLE TILDE');
_ucdNameMap.set(0x1D6F, 'LATIN SMALL LETTER M WITH MIDDLE TILDE');
_ucdNameMap.set(0x1D70, 'LATIN SMALL LETTER N WITH MIDDLE TILDE');
_ucdNameMap.set(0x1D71, 'LATIN SMALL LETTER P WITH MIDDLE TILDE');
_ucdNameMap.set(0x1D72, 'LATIN SMALL LETTER R WITH MIDDLE TILDE');
_ucdNameMap.set(0x1D73, 'LATIN SMALL LETTER R WITH FISHHOOK AND MIDDLE TILDE');
_ucdNameMap.set(0x1D74, 'LATIN SMALL LETTER S WITH MIDDLE TILDE');
_ucdNameMap.set(0x1D75, 'LATIN SMALL LETTER T WITH MIDDLE TILDE');
_ucdNameMap.set(0x1D76, 'LATIN SMALL LETTER Z WITH MIDDLE TILDE');
_ucdNameMap.set(0x1D77, 'LATIN SMALL LETTER TURNED G');
_ucdNameMap.set(0x1D78, 'MODIFIER LETTER CYRILLIC EN');
_ucdNameMap.set(0x1D79, 'LATIN SMALL LETTER INSULAR G');
_ucdNameMap.set(0x1D7A, 'LATIN SMALL LETTER TH WITH STRIKETHROUGH');
_ucdNameMap.set(0x1D7B, 'LATIN SMALL CAPITAL LETTER I WITH STROKE');
_ucdNameMap.set(0x1D7C, 'LATIN SMALL LETTER IOTA WITH STROKE');
_ucdNameMap.set(0x1D7D, 'LATIN SMALL LETTER P WITH STROKE');
_ucdNameMap.set(0x1D7E, 'LATIN SMALL CAPITAL LETTER U WITH STROKE');
_ucdNameMap.set(0x1D7F, 'LATIN SMALL LETTER UPSILON WITH STROKE');
_ucdNameMap.set(0x1D80, 'LATIN SMALL LETTER B WITH PALATAL HOOK');
_ucdNameMap.set(0x1D81, 'LATIN SMALL LETTER D WITH PALATAL HOOK');
_ucdNameMap.set(0x1D82, 'LATIN SMALL LETTER F WITH PALATAL HOOK');
_ucdNameMap.set(0x1D83, 'LATIN SMALL LETTER G WITH PALATAL HOOK');
_ucdNameMap.set(0x1D84, 'LATIN SMALL LETTER K WITH PALATAL HOOK');
_ucdNameMap.set(0x1D85, 'LATIN SMALL LETTER L WITH PALATAL HOOK');
_ucdNameMap.set(0x1D86, 'LATIN SMALL LETTER M WITH PALATAL HOOK');
_ucdNameMap.set(0x1D87, 'LATIN SMALL LETTER N WITH PALATAL HOOK');
_ucdNameMap.set(0x1D88, 'LATIN SMALL LETTER P WITH PALATAL HOOK');
_ucdNameMap.set(0x1D89, 'LATIN SMALL LETTER R WITH PALATAL HOOK');
_ucdNameMap.set(0x1D8A, 'LATIN SMALL LETTER S WITH PALATAL HOOK');
_ucdNameMap.set(0x1D8B, 'LATIN SMALL LETTER ESH WITH PALATAL HOOK');
_ucdNameMap.set(0x1D8C, 'LATIN SMALL LETTER V WITH PALATAL HOOK');
_ucdNameMap.set(0x1D8D, 'LATIN SMALL LETTER X WITH PALATAL HOOK');
_ucdNameMap.set(0x1D8E, 'LATIN SMALL LETTER Z WITH PALATAL HOOK');
_ucdNameMap.set(0x1D8F, 'LATIN SMALL LETTER A WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1D90, 'LATIN SMALL LETTER ALPHA WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1D91, 'LATIN SMALL LETTER D WITH HOOK AND TAIL');
_ucdNameMap.set(0x1D92, 'LATIN SMALL LETTER E WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1D93, 'LATIN SMALL LETTER OPEN E WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1D94, 'LATIN SMALL LETTER REVERSED OPEN E WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1D95, 'LATIN SMALL LETTER SCHWA WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1D96, 'LATIN SMALL LETTER I WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1D97, 'LATIN SMALL LETTER OPEN O WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1D98, 'LATIN SMALL LETTER ESH WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1D99, 'LATIN SMALL LETTER U WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1D9A, 'LATIN SMALL LETTER EZH WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1D9B, 'MODIFIER LETTER SMALL TURNED ALPHA');
_ucdNameMap.set(0x1D9C, 'MODIFIER LETTER SMALL C');
_ucdNameMap.set(0x1D9D, 'MODIFIER LETTER SMALL C WITH CURL');
_ucdNameMap.set(0x1D9E, 'MODIFIER LETTER SMALL ETH');
_ucdNameMap.set(0x1D9F, 'MODIFIER LETTER SMALL REVERSED OPEN E');
_ucdNameMap.set(0x1DA0, 'MODIFIER LETTER SMALL F');
_ucdNameMap.set(0x1DA1, 'MODIFIER LETTER SMALL DOTLESS J WITH STROKE');
_ucdNameMap.set(0x1DA2, 'MODIFIER LETTER SMALL SCRIPT G');
_ucdNameMap.set(0x1DA3, 'MODIFIER LETTER SMALL TURNED H');
_ucdNameMap.set(0x1DA4, 'MODIFIER LETTER SMALL I WITH STROKE');
_ucdNameMap.set(0x1DA5, 'MODIFIER LETTER SMALL IOTA');
_ucdNameMap.set(0x1DA6, 'MODIFIER LETTER SMALL CAPITAL I');
_ucdNameMap.set(0x1DA7, 'MODIFIER LETTER SMALL CAPITAL I WITH STROKE');
_ucdNameMap.set(0x1DA8, 'MODIFIER LETTER SMALL J WITH CROSSED-TAIL');
_ucdNameMap.set(0x1DA9, 'MODIFIER LETTER SMALL L WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1DAA, 'MODIFIER LETTER SMALL L WITH PALATAL HOOK');
_ucdNameMap.set(0x1DAB, 'MODIFIER LETTER SMALL CAPITAL L');
_ucdNameMap.set(0x1DAC, 'MODIFIER LETTER SMALL M WITH HOOK');
_ucdNameMap.set(0x1DAD, 'MODIFIER LETTER SMALL TURNED M WITH LONG LEG');
_ucdNameMap.set(0x1DAE, 'MODIFIER LETTER SMALL N WITH LEFT HOOK');
_ucdNameMap.set(0x1DAF, 'MODIFIER LETTER SMALL N WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1DB0, 'MODIFIER LETTER SMALL CAPITAL N');
_ucdNameMap.set(0x1DB1, 'MODIFIER LETTER SMALL BARRED O');
_ucdNameMap.set(0x1DB2, 'MODIFIER LETTER SMALL PHI');
_ucdNameMap.set(0x1DB3, 'MODIFIER LETTER SMALL S WITH HOOK');
_ucdNameMap.set(0x1DB4, 'MODIFIER LETTER SMALL ESH');
_ucdNameMap.set(0x1DB5, 'MODIFIER LETTER SMALL T WITH PALATAL HOOK');
_ucdNameMap.set(0x1DB6, 'MODIFIER LETTER SMALL U BAR');
_ucdNameMap.set(0x1DB7, 'MODIFIER LETTER SMALL UPSILON');
_ucdNameMap.set(0x1DB8, 'MODIFIER LETTER SMALL CAPITAL U');
_ucdNameMap.set(0x1DB9, 'MODIFIER LETTER SMALL V WITH HOOK');
_ucdNameMap.set(0x1DBA, 'MODIFIER LETTER SMALL TURNED V');
_ucdNameMap.set(0x1DBB, 'MODIFIER LETTER SMALL Z');
_ucdNameMap.set(0x1DBC, 'MODIFIER LETTER SMALL Z WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1DBD, 'MODIFIER LETTER SMALL Z WITH CURL');
_ucdNameMap.set(0x1DBE, 'MODIFIER LETTER SMALL EZH');
_ucdNameMap.set(0x1DBF, 'MODIFIER LETTER SMALL THETA');
_ucdNameMap.set(0xAB30, 'LATIN SMALL LETTER BARRED ALPHA');
_ucdNameMap.set(0xAB31, 'LATIN SMALL LETTER A REVERSED-SCHWA');
_ucdNameMap.set(0xAB32, 'LATIN SMALL LETTER BLACKLETTER E');
_ucdNameMap.set(0xAB33, 'LATIN SMALL LETTER BARRED E');
_ucdNameMap.set(0xAB34, 'LATIN SMALL LETTER E WITH FLOURISH');
_ucdNameMap.set(0xAB35, 'LATIN SMALL LETTER LENIS F');
_ucdNameMap.set(0xAB36, 'LATIN SMALL LETTER SCRIPT G WITH CROSSED-TAIL');
_ucdNameMap.set(0xAB37, 'LATIN SMALL LETTER L WITH INVERTED LAZY S');
_ucdNameMap.set(0xAB38, 'LATIN SMALL LETTER L WITH DOUBLE MIDDLE TILDE');
_ucdNameMap.set(0xAB39, 'LATIN SMALL LETTER L WITH MIDDLE RING');
_ucdNameMap.set(0xAB3A, 'LATIN SMALL LETTER M WITH CROSSED-TAIL');
_ucdNameMap.set(0xAB3B, 'LATIN SMALL LETTER N WITH CROSSED-TAIL');
_ucdNameMap.set(0xAB3C, 'LATIN SMALL LETTER ENG WITH CROSSED-TAIL');
_ucdNameMap.set(0xAB3D, 'LATIN SMALL LETTER BLACKLETTER O');
_ucdNameMap.set(0xAB3E, 'LATIN SMALL LETTER BLACKLETTER O WITH STROKE');
_ucdNameMap.set(0xAB3F, 'LATIN SMALL LETTER OPEN O WITH STROKE');
_ucdNameMap.set(0xAB40, 'LATIN SMALL LETTER INVERTED OE');
_ucdNameMap.set(0xAB41, 'LATIN SMALL LETTER TURNED OE WITH STROKE');
_ucdNameMap.set(0xAB42, 'LATIN SMALL LETTER TURNED OE WITH HORIZONTAL STROKE');
_ucdNameMap.set(0xAB43, 'LATIN SMALL LETTER TURNED O OPEN-O');
_ucdNameMap.set(0xAB44, 'LATIN SMALL LETTER TURNED O OPEN-O WITH STROKE');
_ucdNameMap.set(0xAB45, 'LATIN SMALL LETTER STIRRUP R');
_ucdNameMap.set(0xAB46, 'LATIN LETTER SMALL CAPITAL R WITH RIGHT LEG');
_ucdNameMap.set(0xAB47, 'LATIN SMALL LETTER R WITHOUT HANDLE');
_ucdNameMap.set(0xAB48, 'LATIN SMALL LETTER DOUBLE R');
_ucdNameMap.set(0xAB49, 'LATIN SMALL LETTER R WITH CROSSED-TAIL');
_ucdNameMap.set(0xAB4A, 'LATIN SMALL LETTER DOUBLE R WITH CROSSED-TAIL');
_ucdNameMap.set(0xAB4B, 'LATIN SMALL LETTER SCRIPT R');
_ucdNameMap.set(0xAB4C, 'LATIN SMALL LETTER SCRIPT R WITH RING');
_ucdNameMap.set(0xAB4D, 'LATIN SMALL LETTER BASELINE ESH');
_ucdNameMap.set(0xAB4E, 'LATIN SMALL LETTER U WITH SHORT RIGHT LEG');
_ucdNameMap.set(0xAB4F, 'LATIN SMALL LETTER U BAR WITH SHORT RIGHT LEG');
_ucdNameMap.set(0xAB50, 'LATIN SMALL LETTER UI');
_ucdNameMap.set(0xAB51, 'LATIN SMALL LETTER TURNED UI');
_ucdNameMap.set(0xAB52, 'LATIN SMALL LETTER U WITH LEFT HOOK');
_ucdNameMap.set(0xAB53, 'LATIN SMALL LETTER CHI');
_ucdNameMap.set(0xAB54, 'LATIN SMALL LETTER CHI WITH LOW RIGHT RING');
_ucdNameMap.set(0xAB55, 'LATIN SMALL LETTER CHI WITH LOW LEFT SERIF');
_ucdNameMap.set(0xAB56, 'LATIN SMALL LETTER X WITH LOW RIGHT RING');
_ucdNameMap.set(0xAB57, 'LATIN SMALL LETTER X WITH LONG LEFT LEG');
_ucdNameMap.set(0xAB58, 'LATIN SMALL LETTER X WITH LONG LEFT LEG AND LOW RIGHT RING');
_ucdNameMap.set(0xAB59, 'LATIN SMALL LETTER X WITH LONG LEFT LEG WITH SERIF');
_ucdNameMap.set(0xAB5A, 'LATIN SMALL LETTER Y WITH SHORT RIGHT LEG');
_ucdNameMap.set(0xAB5B, 'MODIFIER BREVE WITH INVERTED BREVE');
_ucdNameMap.set(0xAB5C, 'MODIFIER LETTER SMALL HENG');
_ucdNameMap.set(0xAB5D, 'MODIFIER LETTER SMALL L WITH INVERTED LAZY S');
_ucdNameMap.set(0xAB5E, 'MODIFIER LETTER SMALL L WITH MIDDLE TILDE');
_ucdNameMap.set(0xAB5F, 'MODIFIER LETTER SMALL U WITH LEFT HOOK');
_ucdNameMap.set(0xAB60, 'LATIN SMALL LETTER SAKHA YAT');
_ucdNameMap.set(0xAB61, 'LATIN SMALL LETTER IOTIFIED E');
_ucdNameMap.set(0xAB62, 'LATIN SMALL LETTER OPEN OE');
_ucdNameMap.set(0xAB63, 'LATIN SMALL LETTER UO');
_ucdNameMap.set(0xAB64, 'LATIN SMALL LETTER INVERTED ALPHA');
_ucdNameMap.set(0xAB65, 'GREEK LETTER SMALL CAPITAL OMEGA');
_ucdNameMap.set(0xAB66, 'LATIN SMALL LETTER DZ DIGRAPH WITH RETROFLEX HOOK');
_ucdNameMap.set(0xAB67, 'LATIN SMALL LETTER TS DIGRAPH WITH RETROFLEX HOOK');
_ucdNameMap.set(0xAB68, 'LATIN SMALL LETTER TURNED R WITH MIDDLE TILDE');
_ucdNameMap.set(0xAB69, 'MODIFIER LETTER SMALL TURNED W');
_ucdNameMap.set(0xAB6A, 'MODIFIER LETTER LEFT TACK');
_ucdNameMap.set(0xAB6B, 'MODIFIER LETTER RIGHT TACK');
_ucdNameMap.set(0x10780, 'MODIFIER LETTER SMALL CAPITAL AA');
_ucdNameMap.set(0x10781, 'MODIFIER LETTER SUPERSCRIPT TRIANGULAR COLON');
_ucdNameMap.set(0x10782, 'MODIFIER LETTER SUPERSCRIPT HALF TRIANGULAR COLON');
_ucdNameMap.set(0x10783, 'MODIFIER LETTER SMALL AE');
_ucdNameMap.set(0x10784, 'MODIFIER LETTER SMALL CAPITAL B');
_ucdNameMap.set(0x10785, 'MODIFIER LETTER SMALL B WITH HOOK');
_ucdNameMap.set(0x10787, 'MODIFIER LETTER SMALL DZ DIGRAPH');
_ucdNameMap.set(0x10788, 'MODIFIER LETTER SMALL DZ DIGRAPH WITH RETROFLEX HOOK');
_ucdNameMap.set(0x10789, 'MODIFIER LETTER SMALL DZ DIGRAPH WITH CURL');
_ucdNameMap.set(0x1078A, 'MODIFIER LETTER SMALL DEZH DIGRAPH');
_ucdNameMap.set(0x1078B, 'MODIFIER LETTER SMALL D WITH TAIL');
_ucdNameMap.set(0x1078C, 'MODIFIER LETTER SMALL D WITH HOOK');
_ucdNameMap.set(0x1078D, 'MODIFIER LETTER SMALL D WITH HOOK AND TAIL');
_ucdNameMap.set(0x1078E, 'MODIFIER LETTER SMALL REVERSED E');
_ucdNameMap.set(0x1078F, 'MODIFIER LETTER SMALL CLOSED REVERSED OPEN E');
_ucdNameMap.set(0x10790, 'MODIFIER LETTER SMALL FENG DIGRAPH');
_ucdNameMap.set(0x10791, 'MODIFIER LETTER SMALL RAMS HORN');
_ucdNameMap.set(0x10792, 'MODIFIER LETTER SMALL CAPITAL G');
_ucdNameMap.set(0x10793, 'MODIFIER LETTER SMALL G WITH HOOK');
_ucdNameMap.set(0x10794, 'MODIFIER LETTER SMALL CAPITAL G WITH HOOK');
_ucdNameMap.set(0x10795, 'MODIFIER LETTER SMALL H WITH STROKE');
_ucdNameMap.set(0x10796, 'MODIFIER LETTER SMALL CAPITAL H');
_ucdNameMap.set(0x10797, 'MODIFIER LETTER SMALL HENG WITH HOOK');
_ucdNameMap.set(0x10798, 'MODIFIER LETTER SMALL DOTLESS J WITH STROKE AND HOOK');
_ucdNameMap.set(0x10799, 'MODIFIER LETTER SMALL LS DIGRAPH');
_ucdNameMap.set(0x1079A, 'MODIFIER LETTER SMALL LZ DIGRAPH');
_ucdNameMap.set(0x1079B, 'MODIFIER LETTER SMALL L WITH BELT');
_ucdNameMap.set(0x1079C, 'MODIFIER LETTER SMALL CAPITAL L WITH BELT');
_ucdNameMap.set(0x1079D, 'MODIFIER LETTER SMALL L WITH RETROFLEX HOOK AND BELT');
_ucdNameMap.set(0x1079E, 'MODIFIER LETTER SMALL LEZH');
_ucdNameMap.set(0x1079F, 'MODIFIER LETTER SMALL LEZH WITH RETROFLEX HOOK');
_ucdNameMap.set(0x107A0, 'MODIFIER LETTER SMALL TURNED Y');
_ucdNameMap.set(0x107A1, 'MODIFIER LETTER SMALL TURNED Y WITH BELT');
_ucdNameMap.set(0x107A2, 'MODIFIER LETTER SMALL O WITH STROKE');
_ucdNameMap.set(0x107A3, 'MODIFIER LETTER SMALL CAPITAL OE');
_ucdNameMap.set(0x107A4, 'MODIFIER LETTER SMALL CLOSED OMEGA');
_ucdNameMap.set(0x107A5, 'MODIFIER LETTER SMALL Q');
_ucdNameMap.set(0x107A6, 'MODIFIER LETTER SMALL TURNED R WITH LONG LEG');
_ucdNameMap.set(0x107A7, 'MODIFIER LETTER SMALL TURNED R WITH LONG LEG AND RETROFLEX HOOK');
_ucdNameMap.set(0x107A8, 'MODIFIER LETTER SMALL R WITH TAIL');
_ucdNameMap.set(0x107A9, 'MODIFIER LETTER SMALL R WITH FISHHOOK');
_ucdNameMap.set(0x107AA, 'MODIFIER LETTER SMALL CAPITAL R');
_ucdNameMap.set(0x107AB, 'MODIFIER LETTER SMALL TC DIGRAPH WITH CURL');
_ucdNameMap.set(0x107AC, 'MODIFIER LETTER SMALL TS DIGRAPH');
_ucdNameMap.set(0x107AD, 'MODIFIER LETTER SMALL TS DIGRAPH WITH RETROFLEX HOOK');
_ucdNameMap.set(0x107AE, 'MODIFIER LETTER SMALL TESH DIGRAPH');
_ucdNameMap.set(0x107AF, 'MODIFIER LETTER SMALL T WITH RETROFLEX HOOK');
_ucdNameMap.set(0x107B0, 'MODIFIER LETTER SMALL V WITH RIGHT HOOK');
_ucdNameMap.set(0x107B2, 'MODIFIER LETTER SMALL CAPITAL Y');
_ucdNameMap.set(0x107B3, 'MODIFIER LETTER GLOTTAL STOP WITH STROKE');
_ucdNameMap.set(0x107B4, 'MODIFIER LETTER REVERSED GLOTTAL STOP WITH STROKE');
_ucdNameMap.set(0x107B5, 'MODIFIER LETTER BILABIAL CLICK');
_ucdNameMap.set(0x107B6, 'MODIFIER LETTER DENTAL CLICK');
_ucdNameMap.set(0x107B7, 'MODIFIER LETTER LATERAL CLICK');
_ucdNameMap.set(0x107B8, 'MODIFIER LETTER ALVEOLAR CLICK');
_ucdNameMap.set(0x107B9, 'MODIFIER LETTER RETROFLEX CLICK WITH RETROFLEX HOOK');
_ucdNameMap.set(0x107BA, 'MODIFIER LETTER SMALL S WITH CURL');
_ucdNameMap.set(0x1DF00, 'LATIN SMALL LETTER FENG DIGRAPH WITH TRILL');
_ucdNameMap.set(0x1DF01, 'LATIN SMALL LETTER REVERSED SCRIPT G');
_ucdNameMap.set(0x1DF02, 'LATIN LETTER SMALL CAPITAL TURNED G');
_ucdNameMap.set(0x1DF03, 'LATIN SMALL LETTER REVERSED K');
_ucdNameMap.set(0x1DF04, 'LATIN LETTER SMALL CAPITAL L WITH BELT');
_ucdNameMap.set(0x1DF05, 'LATIN SMALL LETTER LEZH WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1DF06, 'LATIN SMALL LETTER TURNED Y WITH BELT');
_ucdNameMap.set(0x1DF07, 'LATIN SMALL LETTER REVERSED ENG');
_ucdNameMap.set(0x1DF08, 'LATIN SMALL LETTER TURNED R WITH LONG LEG AND RETROFLEX HOOK');
_ucdNameMap.set(0x1DF09, 'LATIN SMALL LETTER T WITH HOOK AND RETROFLEX HOOK');
_ucdNameMap.set(0x1DF0A, 'LATIN LETTER RETROFLEX CLICK WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1DF0B, 'LATIN SMALL LETTER ESH WITH DOUBLE BAR');
_ucdNameMap.set(0x1DF0C, 'LATIN SMALL LETTER ESH WITH DOUBLE BAR AND CURL');
_ucdNameMap.set(0x1DF0D, 'LATIN SMALL LETTER TURNED T WITH CURL');
_ucdNameMap.set(0x1DF0E, 'LATIN LETTER INVERTED GLOTTAL STOP WITH CURL');
_ucdNameMap.set(0x1DF0F, 'LATIN LETTER STRETCHED C WITH CURL');
_ucdNameMap.set(0x1DF10, 'LATIN LETTER SMALL CAPITAL TURNED K');
_ucdNameMap.set(0x1DF11, 'LATIN SMALL LETTER L WITH FISHHOOK');
_ucdNameMap.set(0x1DF12, 'LATIN SMALL LETTER DEZH DIGRAPH WITH PALATAL HOOK');
_ucdNameMap.set(0x1DF13, 'LATIN SMALL LETTER L WITH BELT AND PALATAL HOOK');
_ucdNameMap.set(0x1DF14, 'LATIN SMALL LETTER ENG WITH PALATAL HOOK');
_ucdNameMap.set(0x1DF15, 'LATIN SMALL LETTER TURNED R WITH PALATAL HOOK');
_ucdNameMap.set(0x1DF16, 'LATIN SMALL LETTER R WITH FISHHOOK AND PALATAL HOOK');
_ucdNameMap.set(0x1DF17, 'LATIN SMALL LETTER TESH DIGRAPH WITH PALATAL HOOK');
_ucdNameMap.set(0x1DF18, 'LATIN SMALL LETTER EZH WITH PALATAL HOOK');
_ucdNameMap.set(0x1DF19, 'LATIN SMALL LETTER DEZH DIGRAPH WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1DF1A, 'LATIN SMALL LETTER I WITH STROKE AND RETROFLEX HOOK');
_ucdNameMap.set(0x1DF1B, 'LATIN SMALL LETTER O WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1DF1C, 'LATIN SMALL LETTER TESH DIGRAPH WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1DF1D, 'LATIN SMALL LETTER C WITH RETROFLEX HOOK');
_ucdNameMap.set(0x1DF1E, 'LATIN SMALL LETTER S WITH CURL');
_ucdNameMap.set(0x1DF25, 'LATIN SMALL LETTER D WITH MID-HEIGHT LEFT HOOK');
_ucdNameMap.set(0x1DF26, 'LATIN SMALL LETTER L WITH MID-HEIGHT LEFT HOOK');
_ucdNameMap.set(0x1DF27, 'LATIN SMALL LETTER N WITH MID-HEIGHT LEFT HOOK');
_ucdNameMap.set(0x1DF28, 'LATIN SMALL LETTER R WITH MID-HEIGHT LEFT HOOK');
_ucdNameMap.set(0x1DF29, 'LATIN SMALL LETTER S WITH MID-HEIGHT LEFT HOOK');
_ucdNameMap.set(0x1DF2A, 'LATIN SMALL LETTER T WITH MID-HEIGHT LEFT HOOK');
  return _ucdNameMap;
}

/**
 * Splits a Unicode character name or token into normalized uppercase words.
 * @param {string} s
 * @return {!Array<string>}
 */
function splitNameWords(s) {
  // Preserve UAX #44 §5.7 space-hyphen distinctions (such as TIBETAN LETTER -A
  // འ [U+0F60] vs TIBETAN LETTER A ཨ [U+0F68], encoded as double underscore
  // `__A` in UPPER_SNAKE_CASE tokens).
  const norm = String(s)
                   .toUpperCase()
                   .replace(/(?:^|\s)-([A-Z0-9])/g, ' -$1')
                   .replace(/__([A-Z0-9])/g, ' -$1');
  return norm.split(/[\s_]+/)
      .flatMap(w => w.startsWith('-') ? [w] : w.split('-'))
      .filter(Boolean);
}

/**
 * Returns whether word array `words` starts with prefix `pref`.
 * @param {!Array<string>} words
 * @param {!Array<string>} pref
 * @return {boolean}
 */
function wordsStartWith(words, pref) {
  if (words.length < pref.length) return false;
  for (let i = 0; i < pref.length; i++)
    if (words[i] !== pref[i]) return false;
  return true;
}

// Deterministic script-prefix categories stripped from stability-guaranteed
// UnicodeData.txt / NameAliases.txt names under a root `<orthography id="<Script>">`.
const UCD_SCRIPT_STRIP_PREFIXES = Object.freeze([
  '',
  'LETTER_',
  'VOWEL_',
  'SIGN_',
  'STRESS_SIGN_',
  'DIGIT_',
  'POINT_',
  'SYLLABLE_',
  'PUNCTUATION_',
  'CHARACTER_',
]);

const UCD_SCRIPT_STRIP_WORD_PREFIXES = Object.freeze(
    UCD_SCRIPT_STRIP_PREFIXES.map(
        p => p ? p.slice(0, -1).split('_') : []));

// Longest category prefix first when producing concise tokens in shortCharToken().
const UCD_SCRIPT_STRIP_SHORT_ORDER = Object.freeze([
  'STRESS_SIGN_',
  'PUNCTUATION_',
  'SYLLABLE_',
  'CHARACTER_',
  'LETTER_',
  'VOWEL_',
  'DIGIT_',
  'POINT_',
  'SIGN_',
  '',
]);

/**
 * Parses a semicolon-separated `CP_HEX:ALIAS1|ALIAS2` blob into a code-point map
 * of pre-tokenized uppercase word arrays.
 * @param {string} blob
 * @return {!Map<number, !Array<!Array<string>>>}
 */
function parseUcdAliasBlob(blob) {
  const map = new Map();
  if (!blob) return map;
  for (const entry of blob.split(';')) {
    if (!entry) continue;
    const c = entry.indexOf(':');
    if (c < 0) continue;
    const cp = parseInt(entry.slice(0, c), 16);
    const parts =
        entry.slice(c + 1).split('|').filter(Boolean).map(splitNameWords);
    if (parts.length) {
      const prev = map.get(cp);
      map.set(cp, prev ? prev.concat(parts) : parts);
    }
  }
  return map;
}

/**
 * Extracts the UCD script name from a character's primary name word array, or
 * `null` for Common/Inherited/unscripted names.
 * @param {!Array<string>} words
 * @return {?string}
 */
function ucdEntryScript(words) {
  let w = words;
  if (wordsStartWith(w, ['MODIFIER', 'LETTER']) && w.length > 2) {
    w = w.slice(2);
  } else if (w[0] === 'MODIFIER' && w.length > 1) {
    w = w.slice(1);
  }
  if (wordsStartWith(w, ['ARABIC', 'INDIC']) ||
      wordsStartWith(w, ['EXTENDED', 'ARABIC', 'INDIC'])) {
    return 'ARABIC';
  }
  for (const sc of ALL_UCD_SCRIPTS) {
    if (wordsStartWith(w, sc.words)) return sc.name;
  }
  return null;
}

/**
 * Returns whether `words` names a `COMBINING <SCRIPT> ...` mark.
 * @param {!Array<string>} words
 * @return {boolean}
 */
function isCombiningScriptEntry(words) {
  return words.length >= 2 && words[0] === 'COMBINING' &&
      ALL_UCD_SCRIPTS.some(sc => wordsStartWith(words.slice(1), sc.words));
}

/**
 * Returns whether `code` is a supported 4-letter ISO 15924 script identifier
 * (valid as a root `<orthography id="<Script>">`).
 * @param {*} code
 * @return {boolean}
 */
function isSupportedIsoScript(code) {
  return typeof code === 'string' &&
      Object.prototype.hasOwnProperty.call(ISO_SCRIPT_TO_UCD, code);
}

let _ucdLookupIndex = null;

/**
 * Builds and caches pre-tokenized UCD entries with script classifications.
 * @return {!Array<*>}
 */
function getUcdIndexedList() {
  if (_ucdIndexedList) return _ucdIndexedList;
  _ucdIndexedList = [];
  const formalAliasMap = parseUcdAliasBlob(UCD_FORMAL_ALIASES_BLOB);
  for (const [cp, full] of getUcdNameMap().entries()) {
    const rawParts = full.split('|').filter(Boolean);
    const wordParts = rawParts.map(splitNameWords);
    const primary = wordParts[0];
    const extraFormal = formalAliasMap.get(cp);
    const aliases =
        extraFormal ? wordParts.slice(1).concat(extraFormal) : wordParts.slice(1);
    const combScript = isCombiningScriptEntry(primary);
    let entryScr = ucdEntryScript(primary);
    if (entryScr === null && !combScript) {
      const ch = chr(cp);
      if (!/\p{Script=Common}|\p{Script=Inherited}/u.test(ch)) {
        if (/\p{Script=Latin}/u.test(ch)) {
          entryScr = 'LATIN';
        } else {
          const iso = inferIsoScriptFromCp(cp);
          entryScr = (iso && ISO_SCRIPT_TO_UCD[iso]) || 'OTHER';
        }
      }
    }
    _ucdIndexedList.push({
      cp,
      rawName: rawParts[0],
      primary,
      aliases,
      script: entryScr,
      combScript,
    });
  }
  return _ucdIndexedList;
}

/**
 * Infers an ISO 15924 script code from scalar code point `cp`, or `null`.
 * @param {number} cp
 * @return {?string}
 */
function inferIsoScriptFromCp(cp) {
  // Common/Inherited shared Indic marks and dandas (U+0951..U+0952,
  // U+0964..U+0965, U+1CD0..U+1CFF) should not force Devanagari when scanning
  // cross-Indic files.
  if (cp === 0x0951 || cp === 0x0952 || cp === 0x0964 || cp === 0x0965 ||
      (cp >= 0x1CD0 && cp <= 0x1CFF)) {
    return null;
  }
  for (const sm of SCRIPT_META) {
    if (sm.code === 'Latn') continue;
    if (setHas(sm.range, cp)) return sm.code;
  }
  
  if (cp > 0x7F && cp <= 0x10FFFF && !(cp >= 0xD800 && cp <= 0xDFFF) && /\p{Script=Latin}/u.test(String.fromCodePoint(cp))) {
    return 'Latn';
  }
  return null;
}

/**
 * Infers an ISO 15924 script code from a filename, URL, or BCP 47 hint.
 * @param {?string=} hint
 * @return {?string}
 */
function inferIsoScriptFromHint(hint) {
  if (!hint) return null;
  // Strip URI schemes ("blob:", "url:", "https://") and directory prefixes.
  const noScheme =
      String(hint).replace(/^[A-Za-z][A-Za-z0-9+.-]*:(?:\/\/)?/, '');
  if (!noScheme) return null;
  const rawWithExt =
      noScheme.split(/[?#]/)[0].split('/').filter(Boolean).pop() || noScheme;
  if (!rawWithExt) return null;
  // Strip BCP 47 -u-, -t-, -x- extension tails before subtag scanning so
  // e.g. hi-u-nu-latn resolves to Deva and ar-x-deva resolves to Arab.
  const raw = rawWithExt.replace(/(?:[-_][utx][-_].*?$)/i, '');
  if (!raw) return null;
  const norm4 = s => { let c = s[0].toUpperCase() + s.slice(1, 4).toLowerCase(); return c === 'Aran' ? 'Arab' : c; };
  if (raw.length === 4 && /^[A-Za-z]{4}$/.test(raw)) {
    const c = norm4(raw);
    return ISO_SCRIPT_TO_UCD[c] ? c : null;
  }
  const NON_SCRIPT_WORDS = new Set([
    'cldr',
    'html',
    'json',
    'text',
    'test',
    'rule',
    'main',
    'full',
    'demo',
    'orth',
    'data',
    'copy',
    'temp',
    'orig',
    'part',
  ]);
  // Check for an explicit supported 4-letter ISO 15924 script subtag anywhere
  // in the hint (e.g. hi_Deva, sat_Olck, hi-latn, und_Deva.CLDR.xml).
  for (const m of raw.matchAll(/(?:^|[_.-])([A-Za-z]{4})(?=$|[^A-Za-z0-9])/g)) {
    const tok = m[1];
    if (NON_SCRIPT_WORDS.has(tok.toLowerCase())) continue;
    const code = norm4(tok);
    if (ISO_SCRIPT_TO_UCD[code]) return code;
  }
  // If the subtag immediately following `<lang>[_-]` is shaped like a Titlecase
  // ISO 15924 script (`sd_Mult`, `ks_Mahj`) or names a known unsupported ISO
  // 15924 script (`zh_hans`, `sd_mult`), return null rather than falling back
  // to the language's default script, while preserving language fallback on
  // filenames like `ce-test.xml` or `ce_rule.xml`.
  const secondSubM = /^([A-Za-z]{2,3})[_-]([A-Za-z]{4})(?=$|[-_.\s(])/.exec(raw);
  if (secondSubM) {
    const s2 = secondSubM[2];
    const low2 = s2.toLowerCase();
    if (!NON_SCRIPT_WORDS.has(low2) &&
        (/^[A-Z][a-z]{3}$/.test(s2) ||
         UNSUPPORTED_ISO_SCRIPTS.has(norm4(s2)))) {
      return null;
    }
  }
  
  const aliasMap = {
    'prs': 'fa_af', 'pes': 'fa', 'fas': 'fa', 'per': 'fa',
    'pnb': 'lah_arab_pk', 'pus': 'ps', 'pbu': 'ps',
    'arb': 'ar', 'ara': 'ar', 'urd': 'ur', 'snd': 'sd',
    'kas': 'ks', 'uig': 'ug', 'ji': 'yi',
    'iw': 'he', 'in': 'id', 'jw': 'jv', 'hin': 'hi',
    'ben': 'bn', 'rus': 'ru', 'heb': 'he', 'sh': 'sr_latn',
    'cnr': 'sr_me', 'tl': 'fil', 'als': 'sq', 'bod': 'bo',
    'tib': 'bo', 'ell': 'el', 'gre': 'el', 'fra': 'fr',
    'fre': 'fr', 'deu': 'de', 'ger': 'de', 'spa': 'es',
    'por': 'pt', 'ita': 'it', 'nld': 'nl', 'dut': 'nl',
    'pol': 'pl', 'ukr': 'uk', 'zho': 'zh', 'chi': 'zh',
    'jpn': 'ja', 'kor': 'ko'
  };
  let low = raw.toLowerCase();
  for (const [k, v] of Object.entries(aliasMap)) {
    const re = new RegExp(`^${k}(?=$|[-_.\\s(])`, 'i');
    if (re.test(low)) {
      low = v + low.slice(k.length);
      break;
    }
  }

  const lrM = /^([a-z]{2,3})[_-]([a-z]{2}|\d{3}|[a-z]{4}_[a-z]{2})(?=$|[-_.\s(])/.exec(low);
  if (lrM) {
    let lrKey = `${lrM[1]}_${lrM[2]}`;
    if (lrKey.includes('_arab_')) return 'Arab';
    if (Object.prototype.hasOwnProperty.call(
            LIKELY_SCRIPT_BY_LANG_REGION, lrKey)) {
      return LIKELY_SCRIPT_BY_LANG_REGION[lrKey] || null;
    }
    if (lrM[1] === 'und') {
      if (UND_LATN_REGIONS.has(lrM[2])) return 'Latn';
      return null;
    }
  }
  const langM = /^([a-z]{2,3})(?=$|[-_.\s(])/.exec(low);
  if (langM) {
    let l = langM[1];
    if (l === 'yi') return 'Hebr';
    if (LIKELY_SCRIPT_BY_LANG[l]) return LIKELY_SCRIPT_BY_LANG[l];
  }
  return null;
}

const _resolveCharNameCache = new Map();

/**
 * Builds and caches exact O(1) lookup tables over stability-guaranteed
 * `UnicodeData.txt` primary names and normative `NameAliases.txt` aliases, plus
 * a cross-script stripped-name index for script-required diagnostics and
 * inheritance deferral.
 * @return {{
 *   byExactKey: !Map<string, !Array<*>>,
 *   byStrippedAll: !Map<string, !Array<*>>,
 * }}
 */
function getUcdLookupIndex() {
  if (_ucdLookupIndex) return _ucdLookupIndex;
  const all = getUcdIndexedList();
  const byExactKey = new Map();
  const byStrippedAll = new Map();
  const supportedUcdScripts = new Set(Object.values(ISO_SCRIPT_TO_UCD));
  const pushUnique = (map, key, item) => {
    let arr = map.get(key);
    if (!arr) {
      arr = [];
      map.set(key, arr);
    }
    if (!arr.some(x => x.cp === item.cp)) arr.push(item);
  };
  for (const item of all) {
    const names = [item.primary].concat(item.aliases);
    for (const nm of names) {
      const key = nm.join(' ');
      pushUnique(byExactKey, key, item);
      if (item.script && supportedUcdScripts.has(item.script)) {
        const sw = item.script.split(' ');
        if (wordsStartWith(nm, sw)) {
          const afterScr = nm.slice(sw.length);
          for (const catWords of UCD_SCRIPT_STRIP_WORD_PREFIXES) {
            if (catWords.length === 0) {
              if (afterScr.length > 0) {
                pushUnique(byStrippedAll, afterScr.join(' '), item);
              }
            } else if (
                afterScr.length > catWords.length &&
                wordsStartWith(afterScr, catWords)) {
              pushUnique(
                  byStrippedAll, afterScr.slice(catWords.length).join(' '),
                  item);
            }
          }
        }
      }
    }
  }
  _ucdLookupIndex = {byExactKey, byStrippedAll};
  return _ucdLookupIndex;
}

/**
 * Resolves a stability-guaranteed Unicode character name token (`KA`, `VIRAMA`,
 * `SIGN_AA`, `ZWJ`, `ZWSP`, `DEVANAGARI_LETTER_KA`, `LATIN_CAPITAL_LETTER_I`,
 * `HYPHEN_MINUS`) strictly against `UnicodeData.txt` primary names, normative
 * `NameAliases.txt` aliases, and deterministic `<SCRIPT>` category-prefix
 * stripping (`UCD_SCRIPT_STRIP_PREFIXES`). Throws `PatternError` on unknown or
 * ambiguous names, or returns `null` when `opts.allowDefer` is true and a
 * script-stripped token awaits an inherited script context.
 * @param {string} token
 * @param {?string=} scriptTag
 * @param {{idx: (number|undefined), allowDefer: (boolean|undefined)}=} opts
 * @return {?number}
 */
function resolveUnicodeCharName(token, scriptTag, opts) {
  const idx = (opts && opts.idx !== undefined) ? opts.idx : 0;
  const allowDefer = Boolean(opts && opts.allowDefer);
  const tokUp = String(token || '').trim().toUpperCase();
  if (Object.prototype.hasOwnProperty.call(UNICODE_NAME_ALIASES, tokUp)) {
    return UNICODE_NAME_ALIASES[tokUp];
  }
  const targetScr = scriptTag ?
      (ISO_SCRIPT_TO_UCD[scriptTag] || String(scriptTag).toUpperCase()) :
      '';
  const cacheKey = `${targetScr}\0${tokUp}`;
  let cached = _resolveCharNameCache.get(cacheKey);
  if (!cached) {
    const qw = splitNameWords(tokUp);
    if (!qw.length) {
      throw new PatternError(`empty character name '${token}' in <set>`, idx);
    }
    const qKey = qw.join(' ');
    const lookup = getUcdLookupIndex();
    const exact = lookup.byExactKey.get(qKey) || [];
    const prefixed = [];
    if (targetScr) {
      const seen = new Set(exact.map(e => e.cp));
      for (const catWords of UCD_SCRIPT_STRIP_WORD_PREFIXES) {
        const candKey = catWords.length ?
            `${targetScr} ${catWords.join(' ')} ${qKey}` :
            `${targetScr} ${qKey}`;
        const hits = lookup.byExactKey.get(candKey);
        if (!hits) continue;
        for (const it of hits) {
          if (!seen.has(it.cp)) {
            seen.add(it.cp);
            prefixed.push(it);
          }
        }
      }
    }
    if (exact.length > 0 && prefixed.length > 0) {
      cached = {ok: false, hits: exact.concat(prefixed), punctConflict: true};
    } else if (exact.length === 1) {
      cached = {ok: true, cp: exact[0].cp};
    } else if (exact.length > 1) {
      cached = {ok: false, hits: exact};
    } else if (prefixed.length === 1) {
      cached = {ok: true, cp: prefixed[0].cp};
    } else if (prefixed.length > 1) {
      cached = {ok: false, hits: prefixed};
    } else if (!targetScr) {
      const strippedHits = lookup.byStrippedAll.get(qKey) || [];
      cached = {
        ok: false,
        hits: strippedHits,
        needsScript: strippedHits.length > 0,
      };
    } else {
      cached = {ok: false, hits: []};
    }
    _resolveCharNameCache.set(cacheKey, cached);
  }

  if (cached.ok) return cached.cp;
  if (!targetScr && cached.needsScript) {
    if (allowDefer) return null;
    const byScript = new Map();
    for (const h of cached.hits) {
      const sKey = h.script || 'COMMON';
      if (!byScript.has(sKey)) byScript.set(sKey, h);
    }
    const sample = Array.from(byScript.values())
                       .slice(0, 3)
                       .map(h => `${h.rawName} [U+${hex4(h.cp)}]`)
                       .join(', ');
    if (byScript.size > 1) {
      throw new PatternError(
          `character name '${
              token}' in <orthography> matches multiple scripts (${
              sample}); declare a root script <orthography id="<Script>" ...> (e.g. id="Deva") or prefix the script name`,
          idx);
    }
    throw new PatternError(
        `character name '${
            token}' in <orthography> requires a script context (${
            sample}); declare a root script <orthography id="<Script>" ...> or use the full Unicode name`,
        idx);
  }
  if (cached.hits.length === 0) {
    throw new PatternError(
        `unknown Unicode character name '${token}' in <orthography>${
            targetScr ?
                ` (script ${
                    targetScr}; prefix another script's name if cross-script, or bind via <char>)` :
                ''}`,
        idx);
  }
  const sample = cached.hits.slice(0, 3)
                     .map(h => `${h.rawName} [U+${hex4(h.cp)}]`)
                     .join(', ');
  let disambigHint = '';
  if (cached.punctConflict && cached.hits.length >= 2) {
    const h0 = cached.hits[0];
    const h1 = cached.hits[cached.hits.length - 1];
    disambigHint = `; write U+${hex4(h0.cp)} or ${
        toUpperSnakeCharToken(h1.primary.join(' '))}`;
  }
  throw new PatternError(
      `ambiguous Unicode character name '${token}' in <orthography> (${
          cached.hits.length} matches: ${sample}${disambigHint})`,
      idx);
}

const SHORT_NAME_SCRIPTS_ALT =
    'DEVANAGARI|BENGALI|GURMUKHI|GUJARATI|ORIYA|TAMIL|TELUGU|KANNADA|MALAYALAM|SINHALA|TIBETAN|MYANMAR|KHMER|THAI|LAO|OL CHIKI|MEETEI MAYEK|CHAKMA|ADLAM|TIFINAGH|GEORGIAN|ARMENIAN|GREEK|CYRILLIC|SYRIAC|THAANA|NKO|MONGOLIAN|CHEROKEE|HANGUL|BRAHMI|SHARADA|TAKRI|KHOJKI|KHUDAWADI|TIRHUTA|MODI|ARABIC-INDIC|ARABIC|HEBREW|ETHIOPIC|VEDIC';

const SHORT_NAME_STRIP_RE = new RegExp(`^(?:${
    SHORT_NAME_SCRIPTS_ALT})\\s+(?:(VOWEL\\s+SIGN)|(?:LETTER|SYLLABLE|CHARACTER|STRESS\\s+SIGN|DIGIT|SIGN|POINT))\\s+(.+)$`);

const SHORT_NAME_SCRIPT_RE =
    new RegExp(`^(?:${SHORT_NAME_SCRIPTS_ALT})\\s+(.+)$`);

/**
 * Returns uppercase UCD name + aliases separated by '|' (e.g. 'DEVANAGARI
 * LETTER YA', 'ZERO WIDTH JOINER|ZWJ'), or ''.
 * @param {*} cp
 * @return {*}
 */
function unicodeCharName(cp) {
  if (!Number.isInteger(cp) || !isScalar(cp)) return '';
  return getUcdNameMap().get(cp) || '';
}

/**
 * Returns the concise differentiating part of a character's Unicode name
 * (e.g. क [U+0915] -> 'KA', ◌् [U+094D] -> 'VIRAMA', ZWJ [U+200D] -> 'ZWJ',
 * ष [U+0937] -> 'SSA', ◌ा [U+093E] -> 'SIGN AA').
 * @param {*} cp
 * @return {*}
 */
function shortCharName(cp) {
  if (!Number.isInteger(cp) || !isScalar(cp)) return '';
  if (SHORT_CHAR_ABBREVS[cp]) return SHORT_CHAR_ABBREVS[cp];
  const full = unicodeCharName(cp);
  if (!full) return 'U+' + hex4(cp);
  const primary = full.split('|')[0];
  if (primary.startsWith('EXTENDED ARABIC-INDIC DIGIT ')) {
    return 'EXTENDED ' + primary.slice('EXTENDED ARABIC-INDIC DIGIT '.length);
  }
  if (primary.startsWith('LATIN SMALL LETTER ')) {
    return 'LATIN ' + primary.slice('LATIN SMALL LETTER '.length).toLowerCase();
  }
  if (primary.startsWith('LATIN CAPITAL LETTER ')) {
    return 'LATIN ' + primary.slice('LATIN CAPITAL LETTER '.length);
  }
  if (primary.startsWith('CYRILLIC SMALL LETTER ')) {
    return 'CYRILLIC ' +
        primary.slice('CYRILLIC SMALL LETTER '.length).toLowerCase();
  }
  if (primary.startsWith('CYRILLIC CAPITAL LETTER ')) {
    return 'CYRILLIC ' + primary.slice('CYRILLIC CAPITAL LETTER '.length);
  }
  const mStrip = SHORT_NAME_STRIP_RE.exec(primary);
  if (mStrip) {
    return mStrip[1] ? 'SIGN ' + mStrip[2] : mStrip[2];
  }
  const mScript = SHORT_NAME_SCRIPT_RE.exec(primary);
  if (mScript) return mScript[1];
  return primary;
}

/**
 * Formats a string's differentiating character names as "KA VIRAMA ZWJ SSA" (or
 * "[empty]").
 * @param {*} s
 * @return {*}
 */
function formatShortCharNames(s) {
  const cps = toCps(s);
  if (!cps.length) return '[empty]';
  return cps.map(shortCharName).join(' ');
}

let _shortCharTokenCache = null;

/**
 * Normalizes a character name into an UPPER_SNAKE_CASE identifier token.
 * @param {string} raw
 * @return {string}
 */
function toUpperSnakeCharToken(raw) {
  return String(raw)
      .toUpperCase()
      .replace(/\s+-([A-Z0-9])/g, '__$1')
      .replace(/^-([A-Z0-9])/, '__$1')
      .replace(/[\s-]+/g, '_');
}

/**
 * Returns the concise UPPER_SNAKE_CASE Unicode character-name token for `cp`
 * under `targetScript` (e.g. क [U+0915] -> 'KA', ◌ा [U+093E] -> 'SIGN_AA',
 * ॸ [U+0978] -> 'MARWARI_DDA', I [U+0049] -> 'LATIN_CAPITAL_LETTER_I',
 * - [U+002D] -> 'HYPHEN_MINUS', [U+200B] -> 'ZWSP'). Falls back to the full
 * primary UCD token whenever the script-stripped form would collide with a
 * Common/ASCII name (e.g. ◌॓ [U+0953] -> 'DEVANAGARI_GRAVE_ACCENT').
 * @param {number} cp
 * @param {string=} targetScript
 * @return {string}
 */
function shortCharToken(cp, targetScript) {
  if (!Number.isInteger(cp) || !isScalar(cp)) return '';
  if (!_shortCharTokenCache) _shortCharTokenCache = new Map();
  const scrArg =
      typeof targetScript === 'string' && targetScript ? targetScript : '';
  const cacheKey = scrArg ? `${scrArg}:${cp}` : cp;
  if (_shortCharTokenCache.has(cacheKey)) {
    return _shortCharTokenCache.get(cacheKey);
  }
  let out = '';
  if (SHORT_CHAR_ABBREVS[cp]) {
    out = toUpperSnakeCharToken(SHORT_CHAR_ABBREVS[cp]);
  } else {
    const full = unicodeCharName(cp);
    if (!full) {
      out = 'U+' + hex4(cp);
    } else {
      const primary = full.split('|')[0];
      const effScr = scrArg || null;
      const ucdScr = effScr ? ISO_SCRIPT_TO_UCD[effScr] : null;
      const tryCand = cand => {
        if (!UPPER_CHAR_RE.test(cand) || RESERVED.has(cand) || cand === 'ANY') {
          return false;
        }
        try {
          return resolveUnicodeCharName(cand, effScr) === cp;
        } catch (_) {
          return false;
        }
      };
      if (ucdScr && primary.startsWith(ucdScr + ' ')) {
        const rest = toUpperSnakeCharToken(primary.slice(ucdScr.length + 1));
        for (const pref of UCD_SCRIPT_STRIP_SHORT_ORDER) {
          if (pref && !rest.startsWith(pref)) continue;
          const cand = pref ? rest.slice(pref.length) : rest;
          if (tryCand(cand)) {
            out = cand;
            break;
          }
        }
      }
      if (!out) {
        const fullTok = toUpperSnakeCharToken(primary);
        if (tryCand(fullTok)) {
          out = fullTok;
        } else {
          out = 'U+' + hex4(cp);
        }
      }
    }
  }
  _shortCharTokenCache.set(cacheKey, out);
  return out;
}

/**
 * Formats a string's UPPER_SNAKE_CASE character-name tokens as
 * "KHA VIRAMA ZWJ SIGN_AA" (or "[empty]").
 * @param {string} s
 * @param {?string=} targetScript
 * @return {string}
 */
function formatShortCharTokens(s, targetScript) {
  const cps = toCps(s);
  if (!cps.length) return '[empty]';
  return cps.map(cp => shortCharToken(cp, targetScript || undefined)).join(' ');
}

let _ucdPhraseSet = null;

/**
 * Builds and caches the set of valid 1-to-5 word Unicode name phrases.
 * @return {!Set<string>}
 */
function getUcdPhraseSet() {
  if (_ucdPhraseSet) return _ucdPhraseSet;
  _ucdPhraseSet = new Set();
  const addPhraseWords = raw => {
    const ws = raw.replace(/-/g, ' ').trim().toUpperCase().split(/\s+/).filter(
        Boolean);
    for (let i = 0; i < ws.length; i++) {
      for (let j = i + 1; j <= Math.min(ws.length, i + 5); j++) {
        _ucdPhraseSet.add(ws.slice(i, j).join(' '));
      }
    }
  };
  for (const [cp, val] of getUcdNameMap().entries()) {
    for (const part of val.split('|')) addPhraseWords(part);
    addPhraseWords(shortCharName(cp));
  }
  return _ucdPhraseSet;
}

/**
 * True when `qWords` partitions completely into valid Unicode character-name
 * spans (used so multi-name queries like `KA ZWJ` or `ZWJ ZWJ` do not fall back
 * to prose substring matching).
 * @param {*} qWords
 * @return {*}
 */
function canParseAsUnicodeCharNames(qWords) {
  if (!Array.isArray(qWords)) return false;
  const k = qWords.length;
  if (k === 0) return false;
  const phrases = getUcdPhraseSet();
  const dp = new Array(k + 1).fill(false);
  dp[k] = true;
  for (let pos = k - 1; pos >= 0; pos--) {
    const maxEnd = Math.min(k, pos + 5);
    for (let end = maxEnd; end > pos; end--) {
      if (!dp[end]) continue;
      const span = qWords.slice(pos, end);
      const isWhole = pos === 0 && end === k;
      if (!isWhole && span.every(isGenericUnicodeModifierToken)) continue;
      if (phrases.has(span.join(' '))) {
        dp[pos] = true;
        break;
      }
    }
  }
  return dp[0];
}

/**
 * Returns whether `word` is a short phonetic/syllable UCD token.
 * @param {string} word
 * @return {boolean}
 */
function isShortUnicodeNameToken(word) {
  return SHORT_UNICODE_SYLLABLE_TOKENS.has(String(word).toUpperCase());
}

/**
 * Returns whether `word` is a generic Unicode character modifier keyword.
 * @param {string} word
 * @return {boolean}
 */
function isGenericUnicodeModifierToken(word) {
  return GENERIC_UNICODE_MODIFIER_TOKENS.has(String(word).toUpperCase());
}


// ===========================================================================
// 3. Source positions and errors.

let _nfcCompTables = null;

/**
 * Builds and caches primary NFC starter/combiner lookup tables.
 * @return {{starters: !Set<number>, seconds: !Set<number>, startersBySecond: !Map<number, !Set<number>>}}
 */
function getNfcCompTables() {
  if (_nfcCompTables) return _nfcCompTables;
  const starters = new Set();
  const seconds = new Set();
  const startersBySecond = new Map();
  const secondsByBase = new Map();
  const precomposedStarters = [];
  const addPair = (st, sec) => {
    starters.add(st);
    seconds.add(sec);
    let set = startersBySecond.get(sec);
    if (!set) {
      set = new Set();
      startersBySecond.set(sec, set);
    }
    set.add(st);
  };
  // Hangul algorithmic NFC pairs (L+V -> LV and LV+T -> LVT)
  const hangulLs = [];
  for (let cp = 0x1100; cp <= 0x1112; cp++) {
    starters.add(cp);
    hangulLs.push(cp);
  }
  const hangulLvs = [];
  for (let cp = 0xAC00; cp <= 0xD7A3; cp += 28) {
    starters.add(cp);
    hangulLvs.push(cp);
  }
  for (let cp = 0x1161; cp <= 0x1175; cp++) {
    seconds.add(cp);
    startersBySecond.set(cp, new Set(hangulLs));
  }
  for (let cp = 0x11A8; cp <= 0x11C2; cp++) {
    seconds.add(cp);
    startersBySecond.set(cp, new Set(hangulLvs));
  }
  for (const [rLo, rHi] of NFC_COMP_SCAN_RANGES) {
    for (let cp = rLo; cp <= rHi; cp++) {
      const s = chr(cp);
      const nfd = s.normalize('NFD');
      if (nfd !== s && s.normalize('NFC') === s) {
        const cps = toCps(nfd);
        if (!isTrueNonZeroCcc(cp)) {
          precomposedStarters.push([cp, s, cps[0]]);
        }
        let bSet = secondsByBase.get(cps[0]);
        if (!bSet) {
          bSet = new Set();
          secondsByBase.set(cps[0], bSet);
        }
        for (let i = 1; i < cps.length; i++) {
          addPair(cps[0], cps[i]);
          bSet.add(cps[i]);
          if (i >= 2) {
            const prevNfc = toCps(fromCps(cps.slice(0, i)).normalize('NFC'));
            if (prevNfc.length === 1) addPair(prevNfc[0], cps[i]);
          }
        }
      }
    }
  }
  // Catch precomposed starters (e.g. é, ā, ȩ, ᾳ) that compose further or
  // canonically reorder+compose when followed by another mark on the same base.
  for (const [cp, s, base0] of precomposedStarters) {
    const bSecs = secondsByBase.get(base0);
    if (!bSecs) continue;
    for (const sec of bSecs) {
      const pair = s + chr(sec);
      if (pair.normalize('NFC') !== pair) {
        addPair(cp, sec);
      }
    }
  }
  _nfcCompTables = {starters, seconds, startersBySecond};
  return _nfcCompTables;
}

/**
 * Returns whether scalar `cp` has a non-zero Canonical Combining Class.
 * @param {number} cp
 * @return {boolean}
 */
function isTrueNonZeroCcc(cp) {
  if (cp === 0x0345) return true;
  const ch = chr(cp);
  const nfd = ch.normalize('NFD');
  return ('\u0345' + ch).normalize('NFD') !== '\u0345' + nfd;
}

/**
 * Looks up script metadata by 4-letter ISO 15924 script code.
 * @param {?string} code
 * @return {?{code: string, name: string, range: !Array<!Array<number>>}}
 */
function findScriptMetaByCode(code) {
  if (!code) return null;
  const up = code[0].toUpperCase() + code.slice(1, 4).toLowerCase();
  for (const sm of SCRIPT_META) {
    if (sm.code === up) return sm;
  }
  if (ISO_SCRIPT_TO_UCD[up]) {
    const nm = ISO_SCRIPT_TO_UCD[up];
    return {
      code: up,
      name: nm[0] + nm.slice(1).toLowerCase(),
      range: [],
    };
  }
  return null;
}

/**
 * Detects the dominant script metadata of `ruleset` or `localeHint`.
 * @param {?Object} ruleset
 * @param {?string=} localeHint
 * @return {?Object}
 */
function detectRulesetScript(ruleset, localeHint) {
  if (ruleset && ruleset.script) {
    const explicit = findScriptMetaByCode(ruleset.script);
    if (explicit) return explicit;
  }
  const hintCode = inferIsoScriptFromHint(localeHint);
  if (hintCode) {
    const fromHint = findScriptMetaByCode(hintCode);
    if (fromHint) return fromHint;
  }
  const hint = String(localeHint || '');
  for (const sm of SCRIPT_META) {
    if (new RegExp(`(?:^|_|-)${sm.code}(?:$|_|-)`, 'i').test(hint)) return sm;
  }
  if (ruleset && ruleset.classes) {
    let best = null;
    let bestHits = 0;
    for (const sm of SCRIPT_META) {
      let hits = 0;
      for (const [, set] of ruleset.classes) {
        if (setSize(set) > 20000) continue;
        hits += setSize(setIntersect(set, sm.range));
      }
      if (hits > bestHits) {
        bestHits = hits;
        best = sm;
      }
    }
    if (best) return best;
  }
  return {code: '', name: 'Unknown', range: []};
}

const _scriptCharTokensCache = new Map();

/**
 * Lists valid `UPPER_SNAKE_CASE` character tokens for `scriptTag` (script-local
 * letters/marks/digits/signs first, followed by universal joiners, whitespace,
 * controls, and ASCII/common punctuation) for live editor autocomplete.
 * Example: `listScriptCharTokens('Deva')` includes `{token: 'KHA', cp: 0x0916,
 * isScript: true}` and `{token: 'ZWJ', cp: 0x200D, isScript: false}`.
 * @param {?string=} scriptTag
 * @return {!Array<{token: string, cp: number, isScript: boolean}>}
 */
function listScriptCharTokens(scriptTag) {
  const sc = scriptTag || 'Deva';
  if (_scriptCharTokensCache.has(sc)) {
    return _scriptCharTokensCache.get(sc).slice();
  }
  const nameMap = getUcdNameMap();
  const ucdScript = ISO_SCRIPT_TO_UCD[sc] || '';
  const sm = findScriptMetaByCode(sc);
  const scriptRanges = (sm && sm.range) ? sm.range : [];
  const candidates = new Map();

  const tryAdd = (cp, isScript) => {
    if (!isScalar(cp)) return;
    // Exclude NFC_QC=No singleton decompositions (e.g. QA 0958, DDDHA 095C) and
    // deprecated format/letter scalars so autocomplete suggestions compile
    // without triggering unreachable-NFC or deprecated-scalar warnings.
    const ch = chr(cp);
    if (ch.normalize('NFC') !== ch) return;
    if ((cp >= 0x206A && cp <= 0x206F) || cp === 0x0673 || cp === 0x0149 ||
        cp === 0x0F77 || cp === 0x0F79 || cp === 0x17A3 || cp === 0x17A4) {
      return;
    }
    const tok = shortCharToken(cp, sc);
    if (!UPPER_CHAR_RE.test(tok) || RESERVED.has(tok) || tok === 'ANY') return;
    try {
      const resolved = resolveUnicodeCharName(tok, sc, {allowDefer: false});
      if (resolved !== cp) return;
    } catch (_) {
      return;
    }
    const prev = candidates.get(tok);
    if (!prev || (isScript && !prev.isScript)) {
      candidates.set(
          tok, Object.freeze({token: tok, cp, isScript: Boolean(isScript)}));
    }
  };

  for (const [lo, hi] of scriptRanges) {
    for (let cp = lo; cp <= hi; cp++) tryAdd(cp, true);
  }
  if (sc === 'Deva') {
    for (let cp = 0x1CD0; cp <= 0x1CFF; cp++) tryAdd(cp, true);
    for (let cp = 0xA8E0; cp <= 0xA8FF; cp++) tryAdd(cp, true);
  } else if (sc === 'Shrd') {
    tryAdd(0x0951, true);
    tryAdd(0x0952, true);
    for (let cp = 0xA830; cp <= 0xA839; cp++) tryAdd(cp, true);
  } else if (sc === 'Latn' || sc === 'Cyrl' || sc === 'Grek') {
    for (let cp = 0x0300; cp <= 0x036F; cp++) tryAdd(cp, true);
  }
  if (ucdScript) {
    const prefix = ucdScript + ' ';
    for (const [cp, rawBody] of nameMap.entries()) {
      const primary = rawBody.split('|')[0];
      if (primary.startsWith(prefix)) tryAdd(cp, true);
    }
  }
  for (const cpStr of Object.keys(SHORT_CHAR_ABBREVS)) {
    tryAdd(Number(cpStr), false);
  }
  for (let cp = 0x0021; cp <= 0x007E; cp++) tryAdd(cp, false);
  for (let cp = 0x00A0; cp <= 0x00BF; cp++) tryAdd(cp, false);
  for (let cp = 0x2000; cp <= 0x2069; cp++) tryAdd(cp, false);
  for (let cp = 0x20A0; cp <= 0x20CF; cp++) tryAdd(cp, false);

  const list = Array.from(candidates.values()).sort((a, b) => {
    if (a.isScript !== b.isScript) return a.isScript ? -1 : 1;
    return a.cp - b.cp;
  });
  _scriptCharTokensCache.set(sc, list);
  return list.slice();
}

const SUPPORTED_UCD_PROP_KEYS = new Set(['sc', 'gc', 'jt']);

const UCD_GC_GROUPS = Object.freeze({
  L: ['Lu', 'Ll', 'Lt', 'Lm', 'Lo'],
  LC: ['Lu', 'Ll', 'Lt'],
  M: ['Mn', 'Mc', 'Me'],
  N: ['Nd', 'Nl', 'No'],
  P: ['Pc', 'Pd', 'Ps', 'Pe', 'Pi', 'Pf', 'Po'],
  S: ['Sm', 'Sc', 'Sk', 'So'],
  Z: ['Zs', 'Zl', 'Zp'],
  C: ['Cc', 'Cf', 'Co', 'Cn'],
});

const _ucdPropCache = new Map();
let _ucdScriptLongToShort = null;

/**
 * Decodes base36 gap:length-1 interval string into sorted `[lo, hi]` ranges.
 * @param {string} blob
 * @return {!Array<!Array<number>>}
 */
function decodeB36PropRanges(blob) {
  if (!blob) return [];
  const out = [];
  let prevEnd = -1;
  for (const tok of blob.split(',')) {
    if (!tok) continue;
    const colon = tok.indexOf(':');
    const gap = parseInt(colon >= 0 ? tok.slice(0, colon) : tok, 36);
    const len = colon >= 0 ? parseInt(tok.slice(colon + 1), 36) : 0;
    const lo = prevEnd + 1 + gap;
    const hi = lo + len;
    out.push([lo, hi]);
    prevEnd = hi;
  }
  return out;
}

/**
 * Resolves a UCD short Script code (or `Zzzz`) to sorted `[lo, hi]` ranges.
 * @param {string} val
 * @return {?Array<!Array<number>>}
 */
function getUcdScriptSet(val) {
  const key = `sc=${val}`;
  if (_ucdPropCache.has(key)) return _ucdPropCache.get(key);
  let set = null;
  if (val === 'Zzzz') {
    const all = [];
    for (const scCode of Object.keys(UCD_SCRIPT_BLOBS)) {
      all.push(...getUcdScriptSet(scCode));
    }
    set = setDiff(ANY_SET, rangesNormalize(all));
  } else if (Object.prototype.hasOwnProperty.call(UCD_SCRIPT_BLOBS, val)) {
    set = decodeB36PropRanges(UCD_SCRIPT_BLOBS[val]);
  }
  if (set) _ucdPropCache.set(key, set);
  return set;
}

/**
 * Resolves a UCD General Category code/group to sorted `[lo, hi]` ranges.
 * @param {string} val
 * @return {?Array<!Array<number>>}
 */
function getUcdGcSet(val) {
  const key = `gc=${val}`;
  if (_ucdPropCache.has(key)) return _ucdPropCache.get(key);
  let set = null;
  if (val === 'Cs') {
    // Orthography rules operate strictly on Unicode scalars (ANY_SET).
    set = [];
  } else if (val === 'Cn') {
    const assigned = [];
    for (const gcCode of Object.keys(UCD_GC_BLOBS)) {
      assigned.push(...getUcdGcSet(gcCode));
    }
    set = setDiff(ANY_SET, rangesNormalize(assigned));
  } else if (Object.prototype.hasOwnProperty.call(UCD_GC_BLOBS, val)) {
    set = decodeB36PropRanges(UCD_GC_BLOBS[val]);
  } else if (Object.prototype.hasOwnProperty.call(UCD_GC_GROUPS, val)) {
    const parts = [];
    for (const sub of UCD_GC_GROUPS[val]) parts.push(...getUcdGcSet(sub));
    set = rangesNormalize(parts);
  }
  if (set) _ucdPropCache.set(key, set);
  return set;
}

/**
 * Resolves a UCD Joining_Type code (`D`, `R`, `U`) to `[lo, hi]` ranges.
 * @param {string} val
 * @return {?Array<!Array<number>>}
 */
function getUcdJtSet(val) {
  const key = `jt=${val}`;
  if (_ucdPropCache.has(key)) return _ucdPropCache.get(key);
  let set = null;
  if (val === 'U') {
    const joining = [];
    for (const jtCode of Object.keys(UCD_JT_BLOBS)) {
      joining.push(...getUcdJtSet(jtCode));
    }
    set = setDiff(ANY_SET, rangesNormalize(joining));
  } else if (Object.prototype.hasOwnProperty.call(UCD_JT_BLOBS, val)) {
    set = decodeB36PropRanges(UCD_JT_BLOBS[val]);
  }
  if (set) _ucdPropCache.set(key, set);
  return set;
}

/**
 * Maps a UCD long or short Script name to its 4-letter ISO-15924 code.
 * @param {string} rawVal
 * @return {?string}
 */
function suggestScriptShortCode(rawVal) {
  if (!_ucdScriptLongToShort) {
    _ucdScriptLongToShort = new Map();
    for (const [shortCode, longName] of Object.entries(UCD_SCRIPT_LONG_NAMES)) {
      _ucdScriptLongToShort.set(shortCode.toLowerCase(), shortCode);
      _ucdScriptLongToShort.set(longName.toLowerCase(), shortCode);
      _ucdScriptLongToShort.set(
          longName.toLowerCase().replace(/_/g, ''), shortCode);
    }
  }
  const norm = String(rawVal || '').trim().toLowerCase();
  return _ucdScriptLongToShort.get(norm) ||
      _ucdScriptLongToShort.get(norm.replace(/_/g, '')) || null;
}

/**
 * Returns whether `ver` matches the bundled Unicode 17.0 property tables.
 * @param {?string=} ver
 * @return {boolean}
 */
function isSupportedUcdVersionForProps(ver) {
  return ver === UCD_PROPS_VERSION || ver === `${UCD_PROPS_VERSION}.0`;
}

/**
 * Parses and validates comma-separated `key=val` predicates inside `[...]`.
 * Only `sc`, `gc`, and `jt` are supported (`[sc=Cyrl, gc=Ll]`, `[jt=T]`).
 * @param {string} innerRaw
 * @param {number=} offsetBase
 * @return {!Array<{key: string, val: string, longName: string, propLabel: string}>}
 */
function parseUnicodePropertyPredicates(innerRaw, offsetBase = 0) {
  const parts = String(innerRaw || '').split(',');
  const out = [];
  let cursor = 0;
  for (const part of parts) {
    const partStart = cursor;
    cursor += part.length + 1;
    const trimmed = part.trim();
    const leadWs = part.length - part.trimStart().length;
    const pOff = offsetBase + partStart + leadWs;
    if (!trimmed) {
      throw new PatternError(
          'empty predicate inside \'[...]\'; expected \'sc=...\', \'gc=...\', or \'jt=...\'',
          pOff);
    }
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx < 0) {
      throw new PatternError(
          `cannot mix property predicates and character token '${
              trimmed}' inside '[...]'; write '[sc=..., gc=...] | [...]' outside '[...]'`,
          pOff);
    }
    if (trimmed.indexOf('=', eqIdx + 1) >= 0) {
      throw new PatternError(
          `separate property predicates inside '[...]' with ',' for intersection (e.g. '[sc=Cyrl, gc=Ll]') or use '|' outside '[...]' for union (e.g. '[jt=D] | [jt=R]')`,
          pOff);
    }
    if (eqIdx === 0 || eqIdx === trimmed.length - 1) {
      throw new PatternError(
          `invalid property predicate '${
              trimmed}' inside '[...]'; expected key=value using sc, gc, or jt (e.g. [sc=Cyrl, gc=Ll])`,
          pOff);
    }
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (/\s/.test(key) || /\s/.test(val)) {
      throw new PatternError(
          `cannot mix property predicates and extra tokens in '${
              trimmed}' inside '[...]'; use ',' between predicates (e.g. '[sc=Cyrl, gc=Ll]') or '|' outside '[...]'`,
          pOff);
    }
    if (!SUPPORTED_UCD_PROP_KEYS.has(key)) {
      let hint = '';
      const kl = key.toLowerCase();
      if (kl === 'script') hint = '; write \'sc\'';
      else if (kl === 'general_category') hint = '; write \'gc\'';
      else if (kl === 'joining_type') hint = '; write \'jt\'';
      else if (kl === 'scx' || kl === 'script_extensions') {
        hint = '; only sc, gc, and jt are supported in this schema version';
      }
      throw new PatternError(
          `unsupported Unicode property '${
              key}' in '[${trimmed}]'${
              hint} (supported keys: sc, gc, jt)`,
          pOff);
    }
    if (key === 'sc') {
      const longName = UCD_SCRIPT_LONG_NAMES[val];
      if (!longName) {
        const sug = suggestScriptShortCode(val);
        throw new PatternError(
            `unknown script code '${val}' in '[sc=${val}]'${
                sug ? `; write 4-letter ISO 15924 code '${sug}'` :
                      ' (use 4-letter ISO 15924 codes like Cyrl, Deva, Arab, Zyyy, Zinh)'}`,
            pOff);
      }
      out.push({key, val, longName, propLabel: 'Script'});
    } else if (key === 'gc') {
      const longName = UCD_GC_LONG_NAMES[val];
      if (!longName) {
        throw new PatternError(
            `unknown General_Category '${val}' in '[gc=${
                val}]' (use short UCD codes such as Lu, Ll, Lt, Lm, Lo, L, Mn, Mc, Me, M, Nd, Cf, or Zs)`,
            pOff);
      }
      out.push({key, val, longName, propLabel: 'General Category'});
    } else {
      const longName = UCD_JT_LONG_NAMES[val];
      if (!longName) {
        throw new PatternError(
            `unknown Joining_Type '${val}' in '[jt=${
                val}]' (use C, D, L, R, T, or U)`,
            pOff);
      }
      out.push({key, val, longName, propLabel: 'Joining Type'});
    }
  }
  return out;
}

/**
 * Resolves a `[sc=..., gc=..., jt=...]` Unicode property intersection against
 * the root's pinned `unicodeVersion` (`"17.0"`). Comma separates intersected
 * predicates (`[sc=Cyrl, gc=Ll]` = Cyrl ∩ Ll).
 * @param {string} innerRaw Text between `[` and `]`.
 * @param {*=} opts
 * @return {{set: ?Array<!Array<number>>, deferred: boolean,
 *     predicates: !Array<*>}}
 */
function resolveUnicodePropertyExpr(innerRaw, opts) {
  const offsetBase = (opts && typeof opts.offsetBase === 'number') ?
      opts.offsetBase :
      0;
  const predicates = parseUnicodePropertyPredicates(innerRaw, offsetBase);
  const ver = opts && opts.unicodeVersion;
  if (!ver && opts && opts.deferVersion) {
    return {set: null, deferred: true, predicates};
  }
  if (ver && !isSupportedUcdVersionForProps(ver)) {
    throw new PatternError(
        `Unicode property set '[${innerRaw.trim()}]' is pinned to root unicodeVersion="${
            ver}", which does not match bundled UCD ${UCD_PROPS_VERSION} tables`,
        offsetBase);
  }
  let cur = null;
  for (const p of predicates) {
    const s = p.key === 'sc' ? getUcdScriptSet(p.val) :
        (p.key === 'gc' ? getUcdGcSet(p.val) : getUcdJtSet(p.val));
    cur = cur === null ? s : setIntersect(cur, s);
  }
  return {set: cur || [], deferred: false, predicates};
}

export {
  canParseAsUnicodeCharNames,
  detectRulesetScript,
  findScriptMetaByCode,
  formatShortCharNames,
  formatShortCharTokens,
  getNfcCompTables,
  getUcdNameMap,
  inferIsoScriptFromCp,
  inferIsoScriptFromHint,
  isGenericUnicodeModifierToken,
  isShortUnicodeNameToken,
  isSupportedIsoScript,
  isTrueNonZeroCcc,
  listScriptCharTokens,
  parseUnicodePropertyPredicates,
  resolveUnicodeCharName,
  resolveUnicodePropertyExpr,
  shortCharName,
  shortCharToken,
  toUpperSnakeCharToken,
  unicodeCharName,
};
export {SCRIPT_META, LIKELY_SCRIPT_BY_LANG, LIKELY_SCRIPT_BY_LANG_REGION} from './data/ucd_names.js';
export {
  UCD_GC_LONG_NAMES,
  UCD_JT_LONG_NAMES,
  UCD_PROPS_VERSION,
  UCD_SCRIPT_LONG_NAMES,
} from './data/ucd_props.js';
