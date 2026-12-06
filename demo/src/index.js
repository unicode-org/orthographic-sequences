/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * index.js: Frozen public API surface for the CLDR <orthography> engine.
 */

import {findUnusedDeclarations} from './ast.js';
import {
  toICU,
} from './backends/icu.js';
import {
  toDoNotEmit,
  toLGR,
} from './backends/lgr.js';
import {
  buildPyniniNfcLines,
  toPynini,
} from './backends/pynini.js';
import {
  checkWellFormed,
  compile,
  inheritanceChainKey,
  normalize,
  parseOrthography,
} from './compiler.js';
import {
  PRIMITIVE_TAG_NAMES,
  canonicalProfile,
  formatCodePoints,
  fromCps,
  hex4,
  hexEsc,
  isMark,
  isVisibleStandalone,
  nfc,
  profileApplies,
  setCps,
  setDiff,
  setHas,
  setSize,
  toCps,
  uPlus,
} from './core.js';
import {
  SCRIPT_META,
} from './data/ucd_names.js';
import {
  analyzeDeadRules,
  checkSubset,
  checkVisualStability,
  fuzzIdempotence,
  generatePatternSamples,
  synthesizeEdgeCaseStrings,
} from './provers.js';
import {
  UCD_GC_LONG_NAMES,
  UCD_JT_LONG_NAMES,
  UCD_PROPS_VERSION,
  UCD_SCRIPT_LONG_NAMES,
  canParseAsUnicodeCharNames,
  formatShortCharNames,
  formatShortCharTokens,
  inferIsoScriptFromCp,
  inferIsoScriptFromHint,
  isGenericUnicodeModifierToken,
  isShortUnicodeNameToken,
  isSupportedIsoScript,
  listScriptCharTokens,
  parseUnicodePropertyPredicates,
  resolveUnicodeCharName,
  resolveUnicodePropertyExpr,
  shortCharName,
  shortCharToken,
  unicodeCharName,
} from './unicode.js';
import {
  XML_COMMENTED_EL_RE,
  XML_LEAF_TAG_SCAN_RE_SRC,
  XML_TOKEN_SCAN_RE_SRC,
  XmlParser,
  cleanXmlCommentText,
  createXmlTokenScanRe,
  escapeCommentDashes,
  extractOrthographies,
  formatXmlForWidth,
  parseDoNotEmitToOrthography,
  parseLgrToOrthography,
  parseXmlDocument,
  parseXmlTagMetaList,
  stripXmlComments,
  unescapeCommentDashes,
  unwrapXmlTags,
} from './xml.js';

/**
 * Shared XML parsing and tolerant comment/tag scanning helpers reused by app.js.
 */
const XmlHelpers = Object.freeze({
  XmlParser,
  parseXmlDocument,
  XML_COMMENTED_EL_RE,
  XML_LEAF_TAG_SCAN_RE_SRC,
  XML_TOKEN_SCAN_RE_SRC,
  createXmlTokenScanRe,
  escapeCommentDashes,
  unescapeCommentDashes,
  cleanXmlCommentText,
  stripXmlComments,
  parseXmlTagMetaList,
});

const _orthographyApi = {
  PRIMITIVE_TAG_NAMES,
  parseOrthography,
  extractOrthographies,
  compile,
  inheritanceChainKey,
  checkWellFormed,
  normalize,
  canonicalProfile,
  profileApplies,
  toICU,
  toPynini,
  buildPyniniNfcLines,
  toLGR,
  toDoNotEmit,
  formatXmlForWidth,
  unwrapXmlTags,
  checkSubset,
  checkVisualStability,
  fuzzIdempotence,
  analyzeDeadRules,
  findUnusedDeclarations,
  listScriptCharTokens,
  generatePatternSamples,
  synthesizeEdgeCaseStrings,
  parseLgrToOrthography,
  parseDoNotEmitToOrthography,
  isVisibleStandalone,
  isMark,
  formatCodePoints,
  resolveUnicodeCharName,
  parseUnicodePropertyPredicates,
  resolveUnicodePropertyExpr,
  inferIsoScriptFromCp,
  inferIsoScriptFromHint,
  unicodeCharName,
  shortCharName,
  formatShortCharNames,
  shortCharToken,
  formatShortCharTokens,
  canParseAsUnicodeCharNames,
  isShortUnicodeNameToken,
  isGenericUnicodeModifierToken,
  isSupportedIsoScript,
  toCps,
  fromCps,
  nfc,
  hex4,
  uPlus,
  hexEsc,
  setDiff,
  setHas,
  setSize,
  setCps,
  SCRIPT_META,
  UCD_PROPS_VERSION,
  UCD_SCRIPT_LONG_NAMES,
  UCD_GC_LONG_NAMES,
  UCD_JT_LONG_NAMES,
};

// Expose XmlHelpers non-enumerably so Object.keys(Orthography) lists the
// engine API only while browser scripts and vm sandboxes share xml.js.
Object.defineProperty(_orthographyApi, 'XmlHelpers', {
  value: XmlHelpers,
  enumerable: false,
});

/**
 * Frozen public Orthography API.
 */
const Orthography = Object.freeze(_orthographyApi);

export {
  PRIMITIVE_TAG_NAMES,
  parseOrthography,
  extractOrthographies,
  compile,
  inheritanceChainKey,
  checkWellFormed,
  normalize,
  canonicalProfile,
  profileApplies,
  toICU,
  toPynini,
  buildPyniniNfcLines,
  toLGR,
  toDoNotEmit,
  formatXmlForWidth,
  unwrapXmlTags,
  checkSubset,
  checkVisualStability,
  fuzzIdempotence,
  analyzeDeadRules,
  findUnusedDeclarations,
  listScriptCharTokens,
  generatePatternSamples,
  synthesizeEdgeCaseStrings,
  parseLgrToOrthography,
  parseDoNotEmitToOrthography,
  isVisibleStandalone,
  isMark,
  formatCodePoints,
  resolveUnicodeCharName,
  parseUnicodePropertyPredicates,
  resolveUnicodePropertyExpr,
  inferIsoScriptFromCp,
  inferIsoScriptFromHint,
  unicodeCharName,
  shortCharName,
  formatShortCharNames,
  shortCharToken,
  formatShortCharTokens,
  canParseAsUnicodeCharNames,
  isShortUnicodeNameToken,
  isGenericUnicodeModifierToken,
  isSupportedIsoScript,
  toCps,
  fromCps,
  nfc,
  hex4,
  uPlus,
  hexEsc,
  setDiff,
  setHas,
  setSize,
  setCps,
  SCRIPT_META,
  XmlHelpers,
  Orthography,
};

export default Orthography;
