/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 *
 * app.js: Interactive UI controller for the CLDR <orthography> specification
 * demo. Pure vanilla JS, zero third-party code dependencies; pairs with
 * src/index.js (and orthography.js).
 */
(function() {
'use strict';

const Orth = window.Orthography;
const LEGACY_STORAGE_KEYS = [
  'cldr_orthography_drafts_r38',
  'cldr_orthography_drafts_r49',
  'cldr_orthography_draft_bases_r49',
  'cldr_orthography_drafts_r51',
  'cldr_orthography_draft_bases_r51',
];
const STORAGE_EDITS_KEY = 'cldr_orthography_drafts_r52';
const STORAGE_EDIT_BASES_KEY = 'cldr_orthography_draft_bases_r52';
const STORAGE_CUSTOM_STRS_KEY = 'cldr_orthography_custom_strings_v1';
const STORAGE_SPLIT_W_KEY = 'cldr_orthography_split_w';
const COMMENT_EXAMPLES_CATEGORY = 'Comment examples (source & generated)';
const MAX_TEST_STRING_CPS = 4096;
const AUTO_EDGE_CASES_CATEGORY = 'Auto-generated edge cases';
const DEFAULT_SELECTED_ID = 'hi_Deva';
const PROFILE_IDS = ['validation', 'visual', 'reading', 'matching', 'skeleton'];
const WG_PROPOSAL_DOC_URL =
    'https://docs.google.com/document/d/1H6EpG6Ry6oCcZQ9ZGOFdYBraUjAubYFFXGZx7rY-9PE/edit';
const WG_COMPANION_SLIDES_URL =
    'https://docs.google.com/presentation/d/1oh79h0PdfQegJxHvcFPnKSTU9e6zd6Mn1KoTVJFvID0/edit?resourcekey=0-giATI9TwQyRpgOgnKNs_sQ';
const DEFAULT_CHECKED_IDS = ['hi_Deva', 'akshar_hi_Deva'];
const numFmt = new Intl.NumberFormat('en-US');

// Verified Google Doc heading anchors (`#heading=h.*`) for deep-linking section
// references (§1–§8.2).
const DOC_HEADING_IDS = {
  '1': 'h.ckx88hjjjydq',
  '2': 'h.5shf8giyx6mv',
  '2.1': 'h.koe00rd1h567',
  '2.2': 'h.1tvzm0wyp598',
  '2.3': 'h.tf2hh04c4obr',
  '2.4': 'h.etmt6mekp5q8',
  '3': 'h.han8qwca8ez7',
  '3.1': 'h.51qx0exr1y2',
  '3.2': 'h.cj5ramltrzsy',
  '3.3': 'h.ix5o1ru3zckz',
  '3.4': 'h.jp7uu8g4pua9',
  '4': 'h.bow7iy8bwawr',
  '4.1': 'h.z358kjjsfldw',
  '4.1.A': 'h.g0calqc02t7x',
  '4.1.B': 'h.hc3dh0p8k07k',
  '4.1.C': 'h.uy0ncniath60',
  '4.1.D': 'h.akooxvythe2s',
  '4.1.E': 'h.ck6mmb6snior',
  '4.2': 'h.ro2iglwvhji9',
  '4.2.A': 'h.nnp8jsapju8u',
  '4.2.B': 'h.zemmk9m7danj',
  '4.3': 'h.l8d4k0ezmfkx',
  '4.3.A': 'h.x7y3ib2z9ppy',
  '4.3.B': 'h.lwrsu2dibgwo',
  '4.4': 'h.bjq7kiacso43',
  '4.5': 'h.6ktuldcjyhk6',
  '5': 'h.3vfvig4sl5uw',
  '6': 'h.jxaotz6yr7xz',
  '6.1': 'h.9sigd92ro6fr',
  '6.1.1': 'h.xo9ly5uphdxw',
  '6.2': 'h.g497qhp6xwvj',
  '6.3': 'h.2tas4nc8ks0u',
  '6.4': 'h.qcd4ick21o5z',
  '6.5': 'h.cyuxtnx0set0',
  '6.6': 'h.j0hm4uqzxeay',
  '6.7': 'h.29qvt7u2nh2p',
  '6.8': 'h.1oyt5d6au2x7',
  '6.9': 'h.lrbi74blu4xd',
  '6.9.A': 'h.ol9225fvd05j',
  '6.9.B': 'h.i283dog9bhoq',
  '7': 'h.429y3d3fk3f4',
  '7.1': 'h.qd1l47fru7z',
  '7.2': 'h.k1qza4etq8ry',
  '8': 'h.9uynhy8uezk9',
  '8.1': 'h.x6t95l7n1xrv',
  '8.2': 'h.4q1ncwrctu90',
};

// ===========================================================================
// 1. Plain-language Glossary with Concrete Devanagari Examples
// ===========================================================================

const GLOSSARY = {
  orthography: {
    title: '<orthography>',
    badge: 'LDML Container (§6.1)',
    body:
        'Root LDML block holding optional <definitions> followed by <validation>, <visual>, <reading>, <matching>, and <skeleton> (all profiles run on Unicode NFC). Attributes: id (required on every ruleset — a 4-letter ISO 15924 script id on roots such as Deva, Arab, Cyrl, Sinh, Tibt to derive short character names for the root and all descendants, or a locale id such as hi or sd on children, where uniqueness is defined by the full inheritance chain), parent (optional inherited parent id), and unicodeVersion (required on root rulesets without parent, forbidden on children — pins the Unicode / DoNotEmit.txt release, e.g. 17.0).',
    example:
        '<orthography id="Deva" unicodeVersion="17.0"> inherited by <orthography id="hi" parent="Deva">.',
  },
  definitions: {
    title: '<definitions>',
    badge: 'Declarations Block (§6.1)',
    body:
        'Groups named <char>, <set>, and <pattern> declarations at the top of <orthography> (strict parent-slot textual order across inheritance: redeclaring an inherited id replaces it in its parent slot, making cycles impossible).',
    example:
        '<definitions> … </definitions> in und_Deva.xml and hi_Deva.xml.',
  },
  char: {
    title: '<char>',
    badge: 'Character Alias (§6.1)',
    body:
        'Optional alias inside <definitions> binding a readable UPPER_SNAKE_CASE id to a single Unicode scalar via U+XXXX or a stability-guaranteed Unicode name or normative alias (UnicodeData.txt or NameAliases.txt, with deterministic <SCRIPT> prefix stripping; bare literals remain prohibited). Legal anywhere a Character token is accepted (sets, ranges, patterns, and to=).',
    example:
        '<char id="AA_CHUNG" value="U+0F60"/> (Tibetan འ) or <char id="JHA" value="MAHAAPRAANA_JAYANNA"/> (Sinhala ඣ [U+0DA3]).',
  },
  set: {
    title: '<set>',
    badge: 'Character Set (§6.1)',
    body:
        'Names a finite set of single characters resolved at build time (Character ⊂ Set ⊂ Pattern). Supports UPPER_SNAKE_CASE Unicode character names ([KA - HA MARWARI_DDA - BBA], consonant - RA), U+XXXX codepoints, [sc=..., gc=..., jt=...] UCD property intersections (pinned to root unicodeVersion, e.g. [sc=Cyrl, gc=Ll] or [jt=T]), union (|), and difference (-); bare character literals are prohibited.',
    example:
        'syllable_modifier: value="syllable_modifier - INVERTED_CANDRABINDU" keeps the inherited ◌ँ ◌ं ◌ः in hi_Deva and drops Vedic ◌ऀ [INVERTED_CANDRABINDU].',
  },
  pattern: {
    title: '<pattern>',
    badge: 'Sequence Pattern (§6.2)',
    body:
        'Names a sequence in match= built from Character tokens (UPPER_SNAKE_CASE or U+XXXX), inline [...] sets, and declared <set> or <pattern> ids, with choices (A | B) and quantifiers (? * +) but no parentheses: a sub-sequence that is optional or repeated gets its own <pattern>. Strict parent-slot textual order; unambiguous.',
    example:
        'cluster_onset: match="dead_consonant joiner?" matches cluster onset links like स् [SA VIRAMA], क्‌ [KA VIRAMA ZWNJ], and क्‍ [KA VIRAMA ZWJ].',
  },
  validation: {
    title: '<validation>',
    badge: 'Validation Block (§3)',
    body:
        'Evaluated in the validation profile on NFC input: runs interleaved <keep> and <reject> rules per locale stage, then requires <accept> (if present) to match the full string.',
    example:
        'Refuses spoof ख्‍क [KHA VIRAMA ZWJ KA], non-academic nukta ट़ [TTA NUKTA], and double-matra काु [KA SIGN_AA SIGN_U].',
  },
  reject: {
    title: '<reject>',
    badge: 'Forbidden Substring (§3)',
    body:
        'Anonymous, append-only contextual check inside <validation> (lookbehind and lookahead optional; no id). Refuses the string if match occurs in NFC input and is not covered by an earlier <keep> in the same locale stage.',
    example:
        'Refuses spoof ख्‍क [KHA VIRAMA ZWJ KA]; <reject match="excess_cluster_viramas"/> caps cluster depth in und_Deva and hi_Deva.',
  },
  accept: {
    title: '<accept>',
    badge: 'Whole-String Grammar (§3)',
    body:
        'Anonymous whole-string syllable grammar inside <validation> (at most one <accept> per file; no id). Evaluated when no unshielded <reject> matches; inherited parent and child <accept> grammars must all match.',
    example: 'काु [KA SIGN_AA SIGN_U] is refused by <accept> in hi_Deva.',
  },
  visual: {
    title: '<visual>',
    badge: 'Visual Normalization (§4.1)',
    body:
        'Repairs visual look-alike spoofs and stray invisibles while preserving legitimate rendered appearance and every <validation>-accepted string (Visual(S) == S). Runs in the visual, reading, matching, and skeleton profiles.',
    example:
        'Repairs ख्‍ा [KHA VIRAMA ZWJ SIGN_AA] → ख [KHA] while keeping प्‍र [PA VIRAMA ZWJ RA] and Nepali गर्‍यो [GA RA VIRAMA ZWJ YA SIGN_O] intact in und_Deva.',
  },
  reading: {
    title: '<reading>',
    badge: 'Reading Normalization (§4.2)',
    body:
        'Unifies coexisting spellings into preferred user-visible orthography for newly generated output (LLM, MT, ASR, phonetic IME). Runs in the reading and matching profiles.',
    example:
        'Unifies Hindi गङ्गा [GA NGA VIRAMA GA SIGN_AA] → गंगा [GA ANUSVARA GA SIGN_AA], बिन्‍दु → बिंदु, and मैँ → मैं.',
  },
  matching: {
    title: '<matching>',
    badge: 'Matching Normalization (§4.3)',
    body:
        'Applies non-displayed search and matching key folds (such as dropping Perso-Arabic nuktas or word-final halants) for query/corpus recall. Runs in the matching profile only.',
    example:
        'Folds Hindi ज़रूरत → जरूरत (drops ◌़ [NUKTA]) and जगत् [JA GA TA VIRAMA] → जगत.',
  },
  skeleton: {
    title: '<skeleton>',
    badge: 'Identifier Skeleton Normalization (§4.4, §7.1)',
    body:
        'Non-displayed security and identifier confusable folds layered directly on <visual> (excluding <reading> and <matching>) before UTS #39 Skeleton(S). Unifies visually identical sequences that are valid in different sibling locales without altering display text.',
    example:
        'Folds Nepali R5a गर्‍यो [GA RA VIRAMA ZWJ YA SIGN_O] → गऱ्यो [GA RRA VIRAMA YA SIGN_O] so global UTS #39 skeletons match Marathi R5.',
  },
  keep: {
    title: '<keep>',
    badge: 'Contextual Shield (§6.1.1)',
    body:
        'Anonymous file-order exception inside <validation>, <visual>, <reading>, <matching>, or <skeleton> (no id). Not an early return: shields only the matched span (between optional lookbehind and lookahead) from subsequent <reject> or <replace> rules in the same locale stage, while later rules still inspect the rest of the string.',
    example:
        '<keep lookbehind="joiner_host" match="ZWJ" lookahead="RA"/> protects प्‍र [PA VIRAMA ZWJ RA] while a later <replace match="ZWJ"/> still strips any other ZWJ in the same word.',
  },
  replace: {
    title: '<replace>',
    badge: 'Contextual Replace (§6.1)',
    body:
        'Anonymous sequential left-to-right replacement rule (no id). Replaces match with space-separated Character tokens (UPPER_SNAKE_CASE or U+XXXX) in optional to= (omitting to deletes match) when optional lookbehind and lookahead match.',
    example:
        '<replace match="RA VIRAMA ZWJ" lookahead="consonant" to="RRA VIRAMA"/> replaces र + ◌् + ZWJ → ऱ्.',
  },
};

const FALLBACK_STRINGS = [
  {
    id: 'f1',
    cps: '0916 094D 200D 093E',
    source: 'Proposal §4.1.B',
    category: 'visual',
    note: 'Right-stem ख + ◌् + ZWJ + ◌ा spoof looks like ख [KHA]; repaired to ख.'
  },
  {
    id: 'f2',
    cps: '0915 094D 200D 0937',
    source: 'Proposal §6.3',
    category: 'joiners',
    note:
        'Contrastive half-form क्‍ष with ZWJ before ष: valid and kept.'
  },
  {
    id: 'f3',
    cps: '092A 094D 200D 0930',
    source: 'Proposal §6.3',
    category: 'joiners',
    note: 'Half-consonant प्‍र before र via <keep>: valid and kept.'
  },
  {
    id: 'f4',
    cps: '092A 094D 200D 200D 0930',
    source: 'Proposal §6.3',
    category: 'joiners',
    note:
        'Doubled ZWJ in प + ◌् + ZWJ + ZWJ + र: ZWJ deduplication activates <keep> → प्‍र.'
  },
  {
    id: 'f5',
    cps: '092A 200D 094D 200D 0930',
    source: 'Slide 24',
    category: 'joiners',
    note:
        'प + ZWJ + ◌् + ZWJ + र: distinguishes <keep> from 4-replace complement workaround.'
  },
  {
    id: 'f6',
    cps: '0930 094D 200D 092F',
    source: 'Proposal §6.5',
    category: 'visual',
    note:
        'Eyelash RA sequence र + ◌् + ZWJ + य: refused by <reject> in validation; visual replaces with ऱ्य [RRA VIRAMA YA].'
  },
  {
    id: 'f7',
    cps: '0915 093E 0941',
    source: 'Proposal §6.1',
    category: 'validation',
    note: 'Double vowel sign काु: refused by <accept> grammar.'
  },
  {
    id: 'f8',
    cps: '093E 0941',
    source: 'Proposal §6.3',
    category: 'validation',
    note: 'Leading double matra ◌ा◌ु: refused by phrase grammar.'
  },
  {
    id: 'f9',
    cps: '0915 093E 0930 094D 0924 094D 0938 094D 0928 094D 092F',
    source: 'Proposal §6.5',
    category: 'validation',
    note:
        'Sanskrit कार्त्स्न्य (4 viramas): valid in und_Deva and mr_Deva, refused in hi_Deva (≤ 3).'
  },
  {
    id: 'f10',
    cps: '091A 093C',
    source: 'Slide 17',
    category: 'validation',
    note:
        'Kashmiri च़ [CA NUKTA]: valid in pan-Devanagari und_Deva, narrowed out in hi_Deva.'
  },
  {
    id: 'f11',
    cps: '0906 093C',
    source: 'Proposal §4.5',
    category: 'validation',
    note:
        'Santali आ़ [AA NUKTA]: accepted in ICANN LGR-5 (V1), refused in und_Deva.'
  },
  {
    id: 'f12',
    cps: '0917 0919 094D 0917 093E',
    source: 'Proposal §4.2',
    category: 'reading',
    note: 'गङ्गा → गंगा in Hindi reading & matching profiles (homorganic nasal).'
  },
  {
    id: 'f13',
    cps: '092E 0948 0901',
    source: 'Proposal §4.2',
    category: 'reading',
    note:
        'मैँ → मैं in Hindi reading & matching profiles (candrabindu above headline).'
  },
  {
    id: 'f14',
    cps: '091C 093C 0930 0942 0930 0924',
    source: 'Proposal §4.3',
    category: 'matching',
    note: 'ज़रूरत → जरूरत in Hindi matching profile only (search-key nukta fold).'
  },
  {
    id: 'f15',
    cps: '091C 0917 0924 094D',
    source: 'Proposal §4.3',
    category: 'matching',
    note: 'जगत् → जगत in Hindi matching profile only (word-final halant fold).'
  },
  {
    id: 'f16',
    cps: '0917 0952',
    source: 'Proposal §6.7',
    category: 'visual',
    note:
        'ग + ◌॒ [GA ANUDATTA]: refused in sd_Deva validation; composes to Sindhi ॻ [GGA] in sd_Deva visual.'
  },
  {
    id: 'f17',
    cps: '0916 093C 094D 093E',
    source: 'Proposal §4.5',
    category: 'visual',
    note:
        'ख़्ा [KHA NUKTA VIRAMA SIGN_AA]: NFC ख + ◌़ in und_Deva vs. precomposed ख़ [KHHA] in Nisaba visual.'
  },
];

// ===========================================================================
// 2. Application State
// ===========================================================================

const state = {
  rulesets: [],  // [{id, file, label, system, lang, group, parent, description,
                 // originalXml}]
  byId: new Map(),                 // id -> metadata object
  edits: Object.create(null),      // id -> modified xml string
  editBases: Object.create(null),  // id -> FNV-1a hex hash of base originalXml
  isPermalinkSession: false,       // true when viewing a #state= permalink
  permalinkUrlRulesets: null,      // optional [{locale, xml, id}] from #state=
  editedWhileHidden: new Set(),    // ids edited while Hide comments was active
  undoHistory: [
  ],  // Chronological XML edit stack of {kind: 'edit', ...} (indefinite)
  redoHistory: [],             // Edit redo stack paired with undoHistory
  navHistory: [],              // Navigation jump history for ← Back button
  currentSnap: new Map(),      // id -> {value, selStart, selEnd, scrollTop,
                               // editedWhileHidden, ts, kind}
  seededDirtyUndo: new Set(),  // ids whose persisted initial edits were seeded
                               // into undoHistory
  hideComments: true,          // default ON ("Comments" checkbox unchecked)
  showNativeChars: false,  // default OFF ("Native chars" checkbox unchecked)
  parsed: new Map(),       // id -> parseOrthography result
  compiled: new Map(),     // id -> compile result {ok, ruleset, errors}
  checkedIds: new Set(DEFAULT_CHECKED_IDS),
  selectedId: DEFAULT_SELECTED_ID,
  editorView:
      'xml',  // 'donotemit' | 'xml' | 'icu' | 'pynini' | 'lgr'
  xmlHoverTags: [],  // tagIdx -> {title, badge, body, example}
  activeCompileError:
      null,  // {targetId, visibleLine, visibleCol, message, inCurrentBuffer,
             // lineStart, lineEnd, markStart, markEnd, caretOff}
  activeStaticIssues: [],  // findings listed in #issue-box, in row order
  profile: 'validation',  // 'validation' | 'visual' | 'reading' | 'matching'
  baseCorpusStrings: [],  // normalized items from testdata/test_strings.json
  jsSourceComments:
      [],  // [{fileLabel, text}] comment blocks from src/*.js & app.js
  testStrings: [],  // [{id, text, cpsHex, source, category, note, custom?}]
  searchQuery: '',
  categoryFilter: '',
  diffsOnly: false,
  sourceFilter: '',
  sortCol: null,   // null | 'string' | 'context' | <rulesetId>
  sortDir: 'asc',  // 'asc' | 'desc'
};

function hashXmlBase(xml) {
  const s = String(xml || '');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function loadPersistedEdits() {
  if (state.isPermalinkSession) return;
  try {
    for (const lk of LEGACY_STORAGE_KEYS) {
      window.localStorage.removeItem(lk);
    }
    const rawBases = window.localStorage.getItem(STORAGE_EDIT_BASES_KEY);
    if (rawBases) {
      const bObj = JSON.parse(rawBases);
      if (bObj && typeof bObj === 'object') {
        const cleanBases = Object.create(null);
        for (const bk of Object.keys(bObj)) {
          if (typeof bObj[bk] === 'string') cleanBases[bk] = bObj[bk];
        }
        state.editBases = cleanBases;
      }
    }
    const raw = window.localStorage.getItem(STORAGE_EDITS_KEY);
    if (raw) {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object') {
        const clean = Object.create(null);
        let repaired = false;
        for (const k of Object.keys(obj)) {
          if (typeof obj[k] !== 'string') continue;
          let draft = obj[k];
          if (draft.includes('<!--') && Orth.parseOrthography &&
              !Orth.parseOrthography(draft).orth) {
            const stripped = stripXmlComments(draft);
            if (Orth.parseOrthography(stripped).orth) {
              draft = stripped;
              repaired = true;
            }
          }
          if (/<(?:keep|replace|reject)\b[^>]*?\b(?:before|after)\s*=/.test(
                  draft) ||
              /\b(?:value|lookbehind|match|lookahead)\s*=\s*"[^"]*\b(?:START|END)\b/
                  .test(draft) ||
              (/<(?:set|pattern)\b/.test(draft) &&
               !/<definitions\b/.test(draft))) {
            const up =
                migrateLegacyOrthographyXml(draft, {injectMissingMeta: true});
            if (up !== draft) {
              draft = up;
              repaired = true;
            }
          }
          clean[k] = draft;
        }
        state.edits = clean;
        if (repaired) savePersistedEdits();
      }
    }
  } catch (_) { /* ignore storage errors */
  }
}

function savePersistedEdits() {
  if (state.isPermalinkSession) return;
  try {
    for (const bk of Object.keys(state.editBases)) {
      if (!Object.prototype.hasOwnProperty.call(state.edits, bk)) {
        delete state.editBases[bk];
      }
    }
    for (const ek of Object.keys(state.edits)) {
      if (!Object.prototype.hasOwnProperty.call(state.editBases, ek) &&
          state.byId.has(ek)) {
        state.editBases[ek] = hashXmlBase(state.byId.get(ek).originalXml);
      }
    }
    window.localStorage.setItem(STORAGE_EDITS_KEY, JSON.stringify(state.edits));
    window.localStorage.setItem(
        STORAGE_EDIT_BASES_KEY, JSON.stringify(state.editBases));
  } catch (_) { /* ignore storage errors */
  }
}

function loadPersistedCustomStrings() {
  if (state.isPermalinkSession) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_CUSTOM_STRS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    // Edge-case strings used to be pinned as custom rows by an "Auto-generate"
    // button. They now live in their own default category, so the old pinned
    // copies are dropped on load.
    const kept = arr.filter(s => !(s && s.source === 'Auto-generated'));
    if (kept.length !== arr.length) {
      window.localStorage.setItem(
          STORAGE_CUSTOM_STRS_KEY, JSON.stringify(kept));
    }
    return kept;
  } catch (_) {
    return [];
  }
}

function savePersistedCustomStrings() {
  if (state.isPermalinkSession) return;
  try {
    const custom =
        state.testStrings.filter(s => s.custom && s.persisted !== false);
    window.localStorage.setItem(
        STORAGE_CUSTOM_STRS_KEY, JSON.stringify(custom));
  } catch (_) { /* ignore */
  }
}

// ===========================================================================
// 3. Compilation, Inheritance Cascade & String Normalization Helpers
// ===========================================================================

function activeXml(id) {
  if (Object.prototype.hasOwnProperty.call(state.edits, id))
    return state.edits[id];
  const meta = state.byId.get(id);
  return meta ? meta.originalXml : '';
}

function isDirty(id) {
  const meta = state.byId.get(id);
  if (!meta || !Object.prototype.hasOwnProperty.call(state.edits, id))
    return false;
  return Orth.unwrapXmlTags(state.edits[id]) !==
      Orth.unwrapXmlTags(meta.originalXml);
}

function buildChainIds(id) {
  const chain = [];
  const seen = new Set();
  let cur = id;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    chain.unshift(cur);
    const meta = state.byId.get(cur);
    cur = meta ? meta.parent : null;
  }
  return chain;
}

/**
 * Returns the `<orthography id="...">` declared in the ruleset's active XML
 * (for example `Deva`, `hi`, `mr`, `sat`, `sd`), falling back to `meta.id`.
 * @param {string|?Object} metaOrId
 * @return {string}
 */
function displayOrthId(metaOrId) {
  const meta =
      typeof metaOrId === 'string' ? state.byId.get(metaOrId) : metaOrId;
  if (!meta) return typeof metaOrId === 'string' ? metaOrId : '';
  const attrs = extractOrthTagAttrs(activeXml(meta.id));
  return attrs.orthId || meta.id;
}

/**
 * Returns the `<orthography parent="...">` declared in the ruleset's active
 * XML (or the parent ruleset's `displayOrthId`), falling back to `meta.parent`.
 * @param {?Object} meta
 * @return {string}
 */
function displayOrthParent(meta) {
  if (!meta) return '';
  const attrs = extractOrthTagAttrs(activeXml(meta.id));
  if (attrs.parent) return attrs.parent;
  return meta.parent ? displayOrthId(meta.parent) : '';
}

/**
 * Formats a ruleset's display label for the sidebar and comparison table
 * headers, keeping CLDR locale entries aligned with their `<orthography id>`.
 * @param {?Object} meta
 * @return {string}
 */
function rulesetListingLabel(meta) {
  if (!meta) return '';
  if (isCldrLocaleRuleset(meta)) {
    const orthId = displayOrthId(meta);
    const raw = meta.label || orthId;
    const parenIdx = raw.indexOf(' (');
    if (orthId && parenIdx >= 0) return `${orthId}${raw.slice(parenIdx)}`;
    if (orthId) return orthId;
  }
  return meta.label || meta.id;
}

/**
 * Names a ruleset by the system it comes from and the language it covers, so
 * that reference conversions never read as locale codes.
 *
 * Examples: `hi_Deva` -> "CLDR · hi", `akshar_hi_Deva` -> "Akshar · Hindi",
 * `nisaba_Deva` -> "Nisaba · Devanagari", `lgr_Deva` -> "ICANN LGR ·
 * Devanagari".
 * @param {*} meta
 * @return {*}
 */
function rulesetDisplayName(meta) {
  if (!meta) return '';
  if (isCldrLocaleRuleset(meta)) {
    const orthId = displayOrthId(meta);
    return meta.system ? `${meta.system} · ${orthId}` : orthId;
  }
  if (meta.system && meta.lang) return `${meta.system} · ${meta.lang}`;
  return meta.label || meta.id;
}

/**
 * True for rulesets that are real CLDR locale files (`hi_Deva.xml`), false for
 * references and snippets.
 * @param {*} meta
 * @return {*}
 */
function isCldrLocaleRuleset(meta) {
  return Boolean(meta) && (meta.system === 'CLDR' || meta.system === 'Loaded');
}

function recompileAll() {
  state.parsed.clear();
  state.compiled.clear();
  if (typeof _editorProjCache !== 'undefined') _editorProjCache.clear();
  for (const meta of state.rulesets) {
    const xml = activeXml(meta.id);
    try {
      state.parsed.set(meta.id, Orth.parseOrthography(xml, {origin: meta.id}));
    } catch (err) {
      state.parsed.set(meta.id, {
        ok: false,
        orth: null,
        errors: [{
          message: String((err && err.message) || err),
          line: 1,
          col: 1,
          origin: meta.id,
        }],
      });
    }
  }
  for (const meta of state.rulesets) {
    const chainIds = buildChainIds(meta.id);
    const orthChain = [];
    let broken = null;
    for (const cid of chainIds) {
      const p = state.parsed.get(cid);
      if (!p || !p.orth) {
        broken = p ? p.errors :
                     [{message: `Missing ruleset ${cid}`, line: 1, col: 1}];
        break;
      }
      orthChain.push(p.orth);
    }
    if (broken) {
      state.compiled.set(meta.id, {ok: false, ruleset: null, errors: broken});
    } else {
      try {
        state.compiled.set(meta.id, Orth.compile(orthChain, {
          includeDoNotEmit: isCldrLocaleRuleset(meta),
          locale: (Orth.inferIsoScriptFromHint && Orth.inferIsoScriptFromHint(meta.lang)) ? meta.lang : meta.id,
        }));
      } catch (err) {
        state.compiled.set(meta.id, {
          ok: false,
          ruleset: null,
          errors: [{
            message: String((err && err.message) || err),
            line: 1,
            col: 1,
            origin: meta.id,
          }],
        });
      }
    }
  }
}

function buildCpSearchPhrases(cp) {
  const out = [];
  const rawNames = Orth.unicodeCharName ? Orth.unicodeCharName(cp) : '';
  if (rawNames) {
    for (const part of rawNames.split('|')) {
      const clean = part.replace(/-/g, ' ').trim().toUpperCase();
      if (clean && !out.includes(clean)) out.push(clean);
    }
  }
  if (Orth.shortCharName) {
    const shortClean =
        Orth.shortCharName(cp).replace(/-/g, ' ').trim().toUpperCase();
    if (shortClean && !out.includes(shortClean)) out.push(shortClean);
  }
  const hex = Orth.hex4 ? Orth.hex4(cp) : cp.toString(16).toUpperCase().padStart(4, '0');
  if (!out.includes(hex)) out.push(hex);
  return out;
}

/**
 * Normalizes a primary label and optional label array into a deduplicated,
 * non-empty array of strings preserving insertion order.
 * @param {*} primary
 * @param {*} list
 * @param {string} fallback
 * @return {!Array<string>}
 */
function normalizeTagList(primary, list, fallback) {
  const out = [];
  const add = val => {
    const s = typeof val === 'string' ? val.trim() : '';
    if (s && !out.includes(s)) out.push(s);
  };
  add(primary);
  if (Array.isArray(list)) {
    for (const entry of list) add(entry);
  }
  if (out.length === 0) out.push(fallback);
  return out;
}

/**
 * Deduplicates normalized test items by exact `text` while preserving multi-set
 * membership: overlapping strings appear once in the table but retain every
 * source and category they belong to so selecting any set reveals them.
 * Example:
 *   `[{text: 'क', source: 'A', category: 'c1'}, {text: 'क', source: 'B', category: 'c2'}]`
 *   -> `[{text: 'क', source: 'A', sources: ['A', 'B'], category: 'c1', categories: ['c1', 'c2']}]`
 * @param {!Array<!Object>} items
 * @return {!Array<!Object>}
 */
function dedupeTestItems(items) {
  const out = [];
  const byText = new Map();
  for (const item of items) {
    if (!item || typeof item.text !== 'string' || !item.text.length) continue;
    const sources = normalizeTagList(item.source, item.sources, 'Corpus');
    const categories =
        normalizeTagList(item.category, item.categories, 'general');
    const existing = byText.get(item.text);
    if (!existing) {
      const cloned = Object.assign({}, item, {
        source: sources[0],
        sources: sources.slice(),
        category: categories[0],
        categories: categories.slice(),
      });
      byText.set(item.text, cloned);
      out.push(cloned);
    } else {
      for (const s of sources) {
        if (!existing.sources.includes(s)) existing.sources.push(s);
      }
      for (const c of categories) {
        if (!existing.categories.includes(c)) existing.categories.push(c);
      }
    }
  }
  return out;
}

function normalizeTestItem(raw, idx) {
  if (!raw || typeof raw !== 'object') return null;
  let text = '';
  let cps = [];
  if (typeof raw.cps === 'string' && raw.cps.trim()) {
    cps = raw.cps.trim().split(/[\s,]+/).map(
        tok => parseInt(tok.replace(/^U\+/i, ''), 16));
    if (cps.some(
            n => Number.isNaN(n) || n < 0 || n > 0x10FFFF ||
                (n >= 0xD800 && n <= 0xDFFF))) {
      return null;
    }
    text = Orth.fromCps(cps);
  } else if (typeof raw.text === 'string' || typeof raw.string === 'string') {
    text = typeof raw.text === 'string' ? raw.text : raw.string;
    cps = Orth.toCps(text);
  } else {
    return null;
  }
  if (cps.length > MAX_TEST_STRING_CPS) {
    cps = cps.slice(0, MAX_TEST_STRING_CPS);
    text = Orth.fromCps(cps);
  }
  const cpsHexList = cps.map(Orth.hex4);
  const cpsHex = cpsHexList.join(' ');
  const perCpPhrases = cps.map(buildCpSearchPhrases);
  const charNamePhrases = [];
  for (const phList of perCpPhrases) {
    for (const ph of phList) {
      if (!charNamePhrases.includes(ph)) charNamePhrases.push(ph);
    }
  }
  const sources = normalizeTagList(raw.source, raw.sources, 'Corpus');
  const categories = normalizeTagList(raw.category, raw.categories, 'general');
  return {
    id: String(raw.id || `s_${idx + 1}`),
    text,
    cps,
    cpsHex,
    cpsHexList,
    perCpPhrases,
    charNamePhrases,
    source: sources[0],
    sources,
    category: categories[0],
    categories,
    note: String(raw.note || raw.description || ''),
    custom: Boolean(raw.custom),
    persisted: raw.persisted !== false,
  };
}

/**
 * Segments `qWords` into 1+ Unicode character-name spans (e.g. `['KA', 'ZWJ']`,
 * `['KA', 'VIRAMA', 'ZWJ', 'SSA']`, `['KHA', 'ZWJ', 'SIGN AA']`, `['LETTER
 * AA']`) and verifies that distinct code-point occurrences in `item` satisfy
 * ALL spans.
 * @param {*} item
 * @param {*} qWords
 * @return {*}
 */
function matchesAllCharacterNames(item, qWords) {
  const k = qWords.length;
  if (k === 0) return false;
  const cps = item.cps || Orth.toCps(item.text);
  const perCp = item.perCpPhrases || cps.map(buildCpSearchPhrases);
  if (perCp.length === 0) return false;
  const used = new Array(perCp.length).fill(false);
  const isGenMod = Orth.isGenericUnicodeModifierToken || (() => false);

  function dfs(pos) {
    if (pos === k) return true;
    const maxEnd = Math.min(k, pos + 5);
    for (let end = maxEnd; end > pos; end--) {
      const span = qWords.slice(pos, end);
      const isWholeQuery = pos === 0 && end === k;
      if (!isWholeQuery && span.every(isGenMod)) continue;
      const padded = ' ' + span.join(' ') + ' ';
      const triedCp = new Set();
      for (let idx = 0; idx < perCp.length; idx++) {
        if (used[idx] || triedCp.has(cps[idx])) continue;
        if (perCp[idx].some(ph => (' ' + ph + ' ').includes(padded))) {
          triedCp.add(cps[idx]);
          used[idx] = true;
          if (dfs(end)) return true;
          used[idx] = false;
        }
      }
    }
    return false;
  }

  return dfs(0);
}

/**
 * Matches a test string item against a filter query supporting:
 * 1. Native glyphs / substrings (e.g. `ख्‍ा`,
 * `कार्त्स्न्य`)
 * 2. Code point hex in bare (`0915` क, `0916 094D` ख्), `\u` (`\u0915`,
 * `\u0916\u094d`), `U+` (`U+0915`), or `0x` notation
 * 3. One or more differentiating Unicode character names (`KA ZWJ`, `KA VIRAMA
 * ZWJ SSA`, `SIGN AA`, `CANDRA E`)
 * 4. Notes, categories, sources, and test IDs (e.g. `marathi`, `spoof`,
 * `excess_cluster_viramas`)
 * @param {*} item
 * @param {*} rawQuery
 * @return {*}
 */
function matchesSearchFilter(item, rawQuery) {
  if (typeof item === 'string') {
    item = normalizeTestItem({text: item}, 0);
  }
  let qTrim = rawQuery.trim();
  if (!qTrim) return true;

  // Normalize U+XXXX / 0xXXXX / \uXXXX tokens in query to bare uppercase hex XXXX (padded to >= 4 digits)
  qTrim = qTrim.replace(
      /\\u\{([0-9A-Fa-f]{1,6})\}|\\U([0-9A-Fa-f]{1,8})|\\u([0-9A-Fa-f]{1,4})|[Uu]\+([0-9A-Fa-f]{1,6})|0[xX]([0-9A-Fa-f]{1,6})/g,
      (m, g1, g2, g3, g4, g5) => {
        const h = (g1 || g2 || g3 || g4 || g5).toUpperCase();
        return h.length < 4 ? h.padStart(4, '0') : h;
      });

  // 1. Hex / \uXXXX / \UXXXXXXXX / U+XXXX / 0xXXXX single or multi-codepoint
  // query
  const tokRe =
      /\\u\{([0-9A-Fa-f]{1,6})\}|\\U([0-9A-Fa-f]{1,8})|\\u([0-9A-Fa-f]{1,4})|[Uu]\+([0-9A-Fa-f]{1,6})|0[xX]([0-9A-Fa-f]{1,6})|\b([0-9A-Fa-f]{4,6})\b/g;
  let isHexQuery = false;
  const rawHexes = [];

  if (qTrim.length > 0) {
    const matched = qTrim.replace(
        /\\u\{[0-9A-Fa-f]{1,6}\}|\\U[0-9A-Fa-f]{1,8}|\\u[0-9A-Fa-f]{1,4}|[Uu]\+[0-9A-Fa-f]{1,6}|0[xX][0-9A-Fa-f]{1,6}|\b[0-9A-Fa-f]{4,6}\b|[\s,]+/g,
        '');
    if (matched === '') {
      isHexQuery = true;
      let hm;
      while ((hm = tokRe.exec(qTrim)) !== null) {
        rawHexes.push(
            (hm[1] || hm[2] || hm[3] || hm[4] || hm[5] || hm[6]).toUpperCase());
      }
    }
  }

  if (isHexQuery) {
    if (rawHexes.length === 1 && rawHexes[0].length < 4) {
      const pref = rawHexes[0];
      const cpVal = parseInt(pref, 16);
      const padded = Orth.hex4(cpVal);
      if (/^[\s,]*\\u\x7b/i.test(qTrim) || cpVal <= 0x7F) {
        return item.cpsHexList.includes(padded) ||
            item.note.toUpperCase().includes(padded);
      }
      return item.cpsHexList.includes(padded) ||
          item.cpsHexList.some(h => h.startsWith(pref));
    }
    const normHexes = rawHexes.map(h => parseInt(h, 16))
                          .filter(n => !Number.isNaN(n))
                          .map(Orth.hex4);
    if (normHexes.length === 1) {
      if (item.cpsHexList.includes(normHexes[0]) ||
          item.note.toUpperCase().includes(normHexes[0])) {
        return true;
      }
      if (/^[\s,]*(?:\\u|\\U|[Uu]\+|0[xX])/.test(qTrim)) {
        return false;
      }
    }
    if (normHexes.length > 1) {
      return item.cpsHex.includes(normHexes.join(' '));
    }
  }

  // 2. Direct native-script / non-ASCII substring match
  if (/[^\x00-\x7F]/.test(qTrim)) {
    return item.text.includes(qTrim) || item.note.includes(qTrim);
  }

  // 3. One or more differentiating Unicode character names (e.g. `KA ZWJ`, `KA
  // VIRAMA ZWJ SSA`, `YA`, `SIGN_AA`, `SIGN AA`)
  const qUpper =
      qTrim.toUpperCase().replace(/[,+;_-]/g, ' ').replace(/\s+/g, ' ').trim();
  const qWords = qUpper ? qUpper.split(' ') : [];
  if (qWords.length > 0 && matchesAllCharacterNames(item, qWords)) {
    return true;
  }

  // Keep short syllable tokens (`YA`, `LLA`, `SHA`) and space-separated
  // character-name lists (`KA ZWJ`, `ZWJ ZWJ`) scoped to character-name
  // matching, while letting snake_case test IDs (`sindhi_anudatta_gga`) and
  // hyphenated prose terms (`half-form`, `word-final`) fall through to Step 4.
  const hasIdOrHyphen = /_/.test(qTrim) || /[A-Za-z]-[A-Za-z]/.test(qTrim) ||
      (item.id && item.id.toLowerCase() === qTrim.toLowerCase());
  if (!hasIdOrHyphen && qWords.length > 0 &&
      ((Orth.isShortUnicodeNameToken &&
        qWords.every(Orth.isShortUnicodeNameToken)) ||
       (qWords.length >= 2 && Orth.canParseAsUnicodeCharNames &&
        Orth.canParseAsUnicodeCharNames(qWords)))) {
    return false;
  }

  // 4. General case-insensitive substring across character names, notes,
  // categories, sources, and IDs
  const qLower = qTrim.toLowerCase();
  const charPhrases = item.charNamePhrases || [];
  if (charPhrases.some(ph => ph.toLowerCase().includes(qLower))) return true;
  const hay = [
    item.text,
    item.cpsHex,
    Orth.formatCodePoints(item.text),
    Orth.formatShortCharNames ? Orth.formatShortCharNames(item.text) : '',
    item.id,
    item.note,
    (item.categories || [item.category]).join('\n'),
    (item.sources || [item.source]).join('\n'),
  ].join('\n').toLowerCase();
  return hay.includes(qLower);
}

/**
 * Parses user input into a string: accepts space/comma-separated Unicode
 * character-name tokens (such as "KA VIRAMA ZWJ SSA"), hex code points (such as
 * "0916 094D 200D 093E" or "U+0916 U+094D U+200D 093E" for "ख्‍ा"), or
 * literal text.
 * @param {*} raw
 * @return {*}
 */
function parseUserInputString(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const tokens = trimmed.split(/[\s,]+/);
  if (Orth.resolveUnicodeCharName && tokens.length > 0 &&
      tokens.every(t => /^[A-Z][A-Z0-9_]*$/.test(t))) {
    const scriptTag = activeScriptTag();
    try {
      const cps = tokens.map(
          t => Orth.resolveUnicodeCharName(t, scriptTag, {allowDefer: false}));
      if (cps.every(
              n => typeof n === 'number' && n >= 0 && n <= 0x10FFFF &&
                  !(n >= 0xD800 && n <= 0xDFFF))) {
        return Orth.fromCps(cps);
      }
    } catch (_) { /* fall back to hex / literal text */
    }
  }
  const escAllRe =
      /^(?:[\s,]*(?:\\u\x7b[0-9A-Fa-f]{1,6}\x7d|\\U[0-9A-Fa-f]{8}|\\u[0-9A-Fa-f]{4}|[Uu]\+[0-9A-Fa-f]{4,6}|0[xX][0-9A-Fa-f]{1,6}))+\s*$/;
  if (escAllRe.test(trimmed)) {
    const cps = [];
    const escTokRe =
        /\\u\x7b([0-9A-Fa-f]{1,6})\x7d|\\U([0-9A-Fa-f]{8})|\\u([0-9A-Fa-f]{4})|[Uu]\+([0-9A-Fa-f]{4,6})|0[xX]([0-9A-Fa-f]{1,6})/g;
    let m;
    while ((m = escTokRe.exec(trimmed)) !== null) {
      cps.push(parseInt(m[1] || m[2] || m[3] || m[4] || m[5], 16));
    }
    if (cps.length > 0 &&
        cps.every(
            n => !Number.isNaN(n) && n >= 0 && n <= 0x10FFFF &&
                !(n >= 0xD800 && n <= 0xDFFF))) {
      return Orth.fromCps(cps);
    }
  }
  const hasExplicitHexSignal =
      tokens.some(t => /[0-9]/.test(t) || /^(?:U\+|\\u|\\U|0x)/i.test(t));
  const allHex = hasExplicitHexSignal && tokens.length > 0 &&
      tokens.every(
          t =>
              /^(?:(?:U\+|0x)[0-9A-Fa-f]{1,6}|\\u[0-9A-Fa-f]{4}|\\U[0-9A-Fa-f]{8}|[0-9A-Fa-f]{4,6})$/i
                  .test(t));
  if (allHex) {
    const cps =
        tokens.map(t => parseInt(t.replace(/^(?:U\+|\\u|\\U|0x)/i, ''), 16));
    if (cps.every(
            n => !Number.isNaN(n) && n >= 0 && n <= 0x10FFFF &&
                !(n >= 0xD800 && n <= 0xDFFF))) {
      return Orth.fromCps(cps);
    }
  }
  return raw;
}

function escapeHtml(s) {
  return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
}

/**
 * Copies `text` to the clipboard and resolves to true when it worked.
 * `navigator.clipboard` exists only on https and localhost. When the page is
 * opened as `http://<machine>:8792/` it is undefined, so the text is copied
 * through a temporary off-screen textarea instead. Must be called from a click
 * handler (browsers require a user gesture).
 * @param {*} text
 * @return {*}
 */
async function copyTextToClipboard(text) {
  if (window.isSecureContext && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) { /* permission denied: try the textarea route below */
    }
  }
  const prevFocus = document.activeElement;
  const scratch = document.createElement('textarea');
  scratch.value = text;
  scratch.setAttribute('readonly', '');
  scratch.setAttribute('aria-hidden', 'true');
  // Fixed and to the left of the page: selecting it neither scrolls the page
  // nor widens it.
  scratch.style.cssText =
      'position:fixed;top:0;left:-9999px;width:1px;height:1px;opacity:0;';
  document.body.appendChild(scratch);
  scratch.focus({preventScroll: true});
  scratch.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch (_) {
    copied = false;
  }
  scratch.remove();
  if (prevFocus && typeof prevFocus.focus === 'function')
    prevFocus.focus({preventScroll: true});
  return copied;
}

/**
 * Hyperlinks section numbers (`§6.1`, `§4.1.B`, `Section 6.9.B`) and slide
 * references (`Slide 24`) inside already HTML-escaped text to their exact
 * anchors in the WG Google Doc and Companion Slides.
 * @param {*} escapedHtml
 * @return {*}
 */
function linkifyDocRefs(escapedHtml) {
  return String(escapedHtml)
      .replace(
          /(§\s*|\bSection\s+)(\d+(?:\.\d+)*(?:\.[A-Z])?(?:\.\d+)?)/g,
          (full, _prefix, secNum) => {
            const hid =
                Object.prototype.hasOwnProperty.call(DOC_HEADING_IDS, secNum) ?
                DOC_HEADING_IDS[secNum] :
                null;
            if (!hid) return full;
            return `<a class="sec-link" href="${WG_PROPOSAL_DOC_URL}#heading=${
                hid}" target="_blank" rel="noopener" title="Open Section ${
                secNum} in WG Proposal Google Doc ↗">${full}</a>`;
          })
      .replace(/\bSlide\s+(\d{1,2})\b/g, (full, slideNum) => {
        const n = Number(slideNum);
        if (!(n >= 1 && n <= 36)) return full;
        return `<a class="sec-link" href="${
            WG_COMPANION_SLIDES_URL}#slide=id.p${
            n}" target="_blank" rel="noopener" title="Open Slide ${
            n} in Companion Google Slides ↗">${full}</a>`;
      });
}

const _namedCharCpCache = new Map();
const NON_CHAR_UPPER_TOKENS = new Set([
  'START', 'END',    'EDGE',   'REJECT', 'ACCEPT', 'BOS', 'EOS',  'SYM_BOS',
  'SYM_EOS', 'CLDR', 'ICU',    'LGR',    'NFC',    'NFD', 'NFKC', 'NFKD',
  'HTML',    'XML',  'JSON',   'TSV',    'CSV',    'UTF', 'URL',  'HTTP',
  'WG',      'BIS',  'AKSHAR', 'ICANN',  'UCD',    'UTS', 'IDNA', 'DNS',
  'IME',     'ASR',  'OCR',    'LLM',    'MT',     'FST', 'DFA',  'NFA',
  'CCC',     'WLE',  'RFC',    'LITD',
]);

const INVISIBLE_FORMAT_OR_SPACE_RE =
    /[\p{Control}\p{Format}\p{Separator}\p{Default_Ignorable_Code_Point}]/u;

function isInvisibleFormatOrSpaceCp(cp) {
  if (typeof cp !== 'number' || !Number.isInteger(cp) || cp < 0 ||
      cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF)) {
    return false;
  }
  if (cp === 0xFFFC || cp === 0xFFFD) return false;
  // Visible Prepended_Concatenation_Mark characters carry General_Category=Cf
  // (\p{Format}) yet render visible subtending glyphs over following digits.
  if ((cp >= 0x0600 && cp <= 0x0605) || cp === 0x06DD || cp === 0x070F ||
      cp === 0x0890 || cp === 0x0891 || cp === 0x08E2 || cp === 0x110BD ||
      cp === 0x110CD) {
    return false;
  }
  if ((cp >= 0xFDD0 && cp <= 0xFDEF) || (cp & 0xFFFE) === 0xFFFE) return true;
  return INVISIBLE_FORMAT_OR_SPACE_RE.test(String.fromCodePoint(cp));
}

function isExtendedLatinCp(cp) {
  return cp > 0x7F && /\p{Script=Latin}/u.test(String.fromCodePoint(cp));
}

function activeScriptTag() {
  const selComp = state.compiled && state.compiled.get ?
      state.compiled.get(state.selectedId) :
      null;
  if (selComp && selComp.ruleset && selComp.ruleset.script) {
    return selComp.ruleset.script;
  }
  if (Orth.inferIsoScriptFromHint && state.selectedId) {
    const inferred = Orth.inferIsoScriptFromHint(state.selectedId);
    if (inferred) return inferred;
  }
  return 'Deva';
}

/**
 * Resolves a declared `<char id="...">` alias in `rulesetId` (defaulting to
 * the currently selected ruleset).
 * @param {string} tok
 * @param {?string=} rulesetId
 * @return {?number}
 */
function activeCharAliasCp(tok, rulesetId = state.selectedId) {
  const rid = rulesetId || state.selectedId;
  const selComp = state.compiled && state.compiled.get ?
      state.compiled.get(rid) :
      null;
  const aliases = selComp && selComp.ruleset && selComp.ruleset.charAliases;
  if (aliases && aliases.has(tok)) return aliases.get(tok);
  return null;
}

/**
 * Returns the first declared `<char id="...">` alias matching scalar `cp` in
 * `rulesetId` (defaulting to the currently selected ruleset).
 * @param {number} cp
 * @param {?string=} rulesetId
 * @return {?string}
 */
function activeCharAliasForCp(cp, rulesetId = state.selectedId) {
  const rid = rulesetId || state.selectedId;
  const selComp = state.compiled && state.compiled.get ?
      state.compiled.get(rid) :
      null;
  const aliases = selComp && selComp.ruleset && selComp.ruleset.charAliases;
  if (!aliases) return null;
  for (const [id, val] of aliases.entries()) {
    if (val === cp) return id;
  }
  return null;
}

/**
 * Resolves the scalar value of a `<char id="attrId" value="rawValue"/>`
 * declaration from compiled `rs.charAliases` first, then `U+XXXX` or UCD name.
 * Example: `('AA_CHUNG', 'U+0F60', null)` -> `0x0F60`; `('MY_KA', 'KA', rs)`
 * with `rs.script === 'Deva'` -> `0x0915`; an unresolvable value -> `null`.
 * @param {string} attrId
 * @param {?string} rawValue
 * @param {?Object} rs
 * @return {?number}
 */
function resolveCharDeclCp(attrId, rawValue, rs) {
  if (attrId && rs && rs.charAliases && rs.charAliases.has(attrId)) {
    const aliasCp = rs.charAliases.get(attrId);
    if (typeof aliasCp === 'number') return aliasCp;
  }
  const val = String(rawValue || '').trim();
  if (!val) return null;
  const uM = /^U\+([0-9A-Fa-f]{4,6})$/.exec(val);
  if (uM) return parseInt(uM[1], 16);
  if (/^[A-Z][A-Z0-9_]*$/.test(val) && Orth.resolveUnicodeCharName) {
    try {
      const cp = Orth.resolveUnicodeCharName(val, (rs && rs.script) || null);
      if (typeof cp === 'number') return cp;
    } catch (_) {
      // Unresolved name stays null.
    }
  }
  return null;
}

function resolveHoverNamedCharCp(token) {
  const tok = String(token || '').trim();
  if (!/^[A-Z][A-Z0-9_]*$/.test(tok) || NON_CHAR_UPPER_TOKENS.has(tok)) {
    return null;
  }
  const aliasCp = activeCharAliasCp(tok);
  if (typeof aliasCp === 'number') {
    return isInvisibleFormatOrSpaceCp(aliasCp) ? null : aliasCp;
  }
  if (!Orth.resolveUnicodeCharName) return null;
  const scriptTag = activeScriptTag();
  const key = `${scriptTag}:${tok}`;
  if (_namedCharCpCache.has(key)) return _namedCharCpCache.get(key);
  let cp = null;
  try {
    const resolved =
        Orth.resolveUnicodeCharName(tok, scriptTag, {allowDefer: false});
    if (typeof resolved === 'number' && resolved >= 0 && resolved <= 0x10FFFF &&
        !isInvisibleFormatOrSpaceCp(resolved)) {
      cp = resolved;
    }
  } catch (_) {
    cp = null;
  }
  _namedCharCpCache.set(key, cp);
  return cp;
}

/**
 * Reads the code point that one token of a written sequence stands for:
 * `U+094D` or `\u094D` anywhere; an UPPER_SNAKE_CASE name (`ZWJ`) in comments;
 * and, in the fields of a DoNotEmit entry, bare hex (`094D`) or the character
 * itself as "Native chars" shows it (`क`, `◌्`, `૰`, `។`).
 * @param {string} tok
 * @param {boolean} bareHex Whether `tok` sits in the hex fields of a DoNotEmit entry.
 * @param {string} scriptTag
 * @return {?number}
 */
function seqTokenCp(tok, bareHex, scriptTag) {
  const esc = /^(?:U\+|\\u|\\U)([0-9A-Fa-f]{4,8})$/.exec(tok);
  if (esc) return parseInt(esc[1], 16);
  if (bareHex) {
    if (/^[0-9A-Fa-f]{4,6}$/.test(tok)) return parseInt(tok, 16);
    const glyph = /^\u25CC?([^\x00-\x7F])$/u.exec(tok);
    const cp = glyph ? glyph[1].codePointAt(0) : null;
    return isDisplayableNativeCp(cp) ? cp : null;
  }
  if (/^[A-Z][A-Z0-9_]*$/.test(tok)) {
    return resolveAnyNamedCharCp(tok, scriptTag);
  }
  return null;
}

/**
 * Returns the sequence spelled by the tokens around offset `off` of `line`:
 * the token at `off` plus its neighbours that are separated by spaces only,
 * with the line offsets it spans. Returns null when that token stands alone.
 *
 * Example: in `क्‍ष [KA VIRAMA ZWJ SSA] vs. क—ह [KA—HA]`, any of the first
 * four names gives क्‍ष, while `KA` and `HA` of the range stay single. Names
 * that label separately written glyphs, as in `ड ढ [DDA DDHA]`, also stay
 * single: they list characters rather than spell a sequence.
 * @param {string} line
 * @param {number} off
 * @param {boolean} inDneEntry
 * @return {?{text: string, start: number, end: number}}
 */
function charSequenceInLine(line, off, inDneEntry) {
  const scriptTag = activeScriptTag();
  const commentAt = inDneEntry ? line.indexOf(' # ') : -1;
  // Escapes, then words of names or hex, then runs of native characters.
  const tokRe = new RegExp(
      '\\\\[uU][0-9A-Fa-f]{4,8}|U\\+[0-9A-Fa-f]{4,6}|' +
          '[A-Za-z0-9_]+|[^\\s\\x00-\\x7F]+',
      'g');
  const toks = [];
  let m;
  while ((m = tokRe.exec(line)) !== null) {
    const bareHex = inDneEntry && (commentAt < 0 || m.index < commentAt);
    const cp = seqTokenCp(m[0], bareHex, scriptTag);
    toks.push({
      a: m.index,
      b: m.index + m[0].length,
      cp: (cp !== null && cp <= 0x10FFFF && !(cp >= 0xD800 && cp <= 0xDFFF)) ?
          cp :
          null,
    });
  }
  const hit = toks.findIndex(t => t.a <= off && off < t.b);
  if (hit < 0 || toks[hit].cp === null) return null;
  const joined = (l, r) => l.cp !== null && r.cp !== null &&
      /^[ \t]+$/.test(line.slice(l.b, r.a));
  let lo = hit;
  let hi = hit;
  while (lo > 0 && joined(toks[lo - 1], toks[lo])) lo--;
  while (hi + 1 < toks.length && joined(toks[hi], toks[hi + 1])) hi++;
  if (lo === hi) return null;
  const cps = toks.slice(lo, hi + 1).map(t => t.cp);
  const lead = line.slice(0, toks[lo].a);
  if (!inDneEntry && /\[\s*$/.test(lead)) {
    const glyphs =
        lead.replace(/\[\s*$/, '').trim().split(/\s+/).slice(-cps.length);
    if (glyphs.length === cps.length &&
        glyphs.every(
            (g, i) => g.replace(/^[(\u25CC]+/, '') ===
                String.fromCodePoint(cps[i]))) {
      return null;
    }
  }
  return {
    text: String.fromCodePoint(...cps),
    start: toks[lo].a,
    end: toks[hi].b,
  };
}

/**
 * Locates the whole sequence that a code point or short-name token belongs to:
 * its characters and the DOM range that spells it, or null when the token
 * stands alone. Tokens form sequences only where the text writes one out: in
 * comments, in bracketed names within prose, and in DoNotEmit entries.
 * Example: any name of `[KA VIRAMA ZWJ SSA]` gives क्‍ष, and any code point of
 * `097A 094D 200D 093E` gives ॺ्‍ा. Attribute values and generated code keep
 * single characters, because `[...]` and `|` there list alternatives.
 * @param {?Element} tokEl
 * @return {?{text: string, range: !Range}}
 */
function charSequenceAt(tokEl) {
  if (!tokEl || !tokEl.closest) return null;
  const inDneEntry = Boolean(tokEl.closest('[data-dne-seq]'));
  if (!inDneEntry &&
      !tokEl.closest('.xml-comment, .hl-comment, .ctx-char-seq')) {
    return null;
  }
  const root = tokEl.closest('pre, td, p, div');
  if (!root) return null;
  // The token's line is gathered outwards from the token, one text node at a
  // time, so the cost does not grow with the size of the view.
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const leftParts = [];   // {node, from, len} before the token, reading order
  const rightParts = [];  // {node, len} after the token
  let left = '';
  let right = '';
  walker.currentNode = tokEl;
  for (let n = walker.previousNode(); n; n = walker.previousNode()) {
    const from = n.data.lastIndexOf('\n') + 1;
    left = n.data.slice(from) + left;
    leftParts.unshift({node: n, from, len: n.data.length - from});
    if (from > 0) break;
  }
  walker.currentNode = tokEl;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (tokEl.contains(n)) continue;
    const eol = n.data.indexOf('\n');
    const len = eol < 0 ? n.data.length : eol;
    right += n.data.slice(0, len);
    rightParts.push({node: n, len});
    if (eol >= 0) break;
  }
  const tokText = tokEl.textContent;
  const seq =
      charSequenceInLine(left + tokText + right, left.length, inDneEntry);
  if (!seq) return null;
  // The sequence contains the token, so each end lies either at the token's
  // edge or inside one of the gathered text nodes.
  const range = document.createRange();
  range.setStartBefore(tokEl);
  range.setEndAfter(tokEl);
  let at = 0;
  for (const p of leftParts) {
    if (seq.start >= at && seq.start < at + p.len) {
      range.setStart(p.node, p.from + seq.start - at);
    }
    at += p.len;
  }
  at = left.length + tokText.length;
  for (const p of rightParts) {
    if (seq.end > at && seq.end <= at + p.len) {
      range.setEnd(p.node, seq.end - at);
    }
    at += p.len;
  }
  return {text: seq.text, range};
}

// Tint for the written sequence under the pointer (CSS Custom Highlight API;
// where a browser lacks it, the hovered token keeps its own tint).
const seqHoverHighlight =
    (typeof Highlight !== 'undefined' && window.CSS && CSS.highlights) ?
    new Highlight() :
    null;
if (seqHoverHighlight) CSS.highlights.set('char-seq-hover', seqHoverHighlight);
let seqHoverTok = null;

/**
 * Tints the written sequence that `tokEl` belongs to, the same one a click
 * opens, or clears the tint when it belongs to none.
 * @param {?Element} tokEl
 * @return {boolean} Whether a sequence is tinted.
 */
function setSeqHover(tokEl) {
  if (!seqHoverHighlight) return false;
  if (tokEl === seqHoverTok) return seqHoverHighlight.size > 0;
  seqHoverTok = tokEl;
  seqHoverHighlight.clear();
  const seq = charSequenceAt(tokEl);
  if (seq) seqHoverHighlight.add(seq.range);
  document.body.classList.toggle('has-seq-hover', Boolean(seq));
  return Boolean(seq);
}

function wrapUpperCharTokensHtml(segment) {
  return String(segment).replace(/\b([A-Z][A-Z0-9_]*)\b/g, tok => {
    const cp = resolveHoverNamedCharCp(tok);
    if (cp !== null) {
      return `<span class="char-name-hover" data-cp="${Orth.hex4(cp)}">${
          tok}</span>`;
    }
    return tok;
  });
}

// Matches bracketed Unicode character-name sequences such as
// `[KHA VIRAMA SIGN_AA VIRAMA SIGN_AA]`, `[KHA]`, `[GA ANUDATTA → GGA]`, or
// `[KA—GA, JA, PHA]` inside already HTML-escaped prose so they render in
// Inconsolata (`var(--font-mono)`) matching the reference column's name grid,
// with each named character hoverable for font visualization.
const BRACKETED_CHAR_SEQ_RE =
    /\[[A-Z][A-Z0-9_]*(?:(?:\s*(?:,|;|\/|→|-\&gt;|—|–|-|\+)\s*|\s+)[A-Z][A-Z0-9_]*)*(?:\s*(?:\.{3}|…))?\]/g;

function formatBracketedCharNamesHtml(htmlStr, hoverable = true) {
  return String(htmlStr)
      .split(/(<[^>]+>)/g)
      .map(
          (part, idx) =>
              (idx % 2 === 1 ? part :
                               part.replace(
                                   BRACKETED_CHAR_SEQ_RE,
                                   m => `<span class="ctx-char-seq">${
                                       hoverable ? wrapUpperCharTokensHtml(m) :
                                                   m}</span>`)))
      .join('');
}

// Matches native-script spans (including optional leading dotted circle `◌` and
// internal joiners) inside prose, notes, and tooltips so hovering inspects
// their code points, names, and font renderings.
const NATIVE_PROSE_CHAR_CLASS =
    '\\p{M}\\u0900-\\u097F\\u1CD0-\\u1CFF\\uA8E0-\\uA8FF\\u{11B00}-\\u{11B5F}' +
    '\\u0600-\\u06FF\\u0750-\\u077F\\u0870-\\u08FF\\uFB50-\\uFDFF\\uFE70-\\uFEFE\\u{10EC0}-\\u{10EFF}' +
    '\\u0400-\\u052F\\u1C80-\\u1C8F\\u1D2B-\\u1D2B\\u1D78-\\u1D78\\u2DE0-\\u2DFF\\uA640-\\uA69F\\uFE2E-\\uFE2F\\u{1E030}-\\u{1E08F}' +
    '\\u0590-\\u05FF\\u1200-\\u139F\\u0980-\\u09FF\\u0A00-\\u0A7F\\u0A80-\\u0AFF\\u0B00-\\u0B7F\\u0B80-\\u0BFF\\u{11FC0}-\\u{11FFF}' +
    '\\u0C00-\\u0C7F\\u0C80-\\u0CFF\\u0D00-\\u0D7F\\u0D80-\\u0DFF\\u{111E0}-\\u{111FF}\\u0E00-\\u0E7F\\u0E80-\\u0EFF\\u0F00-\\u0FD4\\u0FD9-\\u0FFF' +
    '\\u1000-\\u109F\\u10A0-\\u10FF\\u1100-\\u11FF\\u3130-\\u318F\\uA960-\\uA97F\\uAC00-\\uD7A3\\uD7B0-\\uD7FF' +
    '\\u0370-\\u03FF\\u1F00-\\u1FFF\\u0530-\\u058F\\u0700-\\u074F\\u0780-\\u07BF\\u07C0-\\u07FF\\u1780-\\u17FF\\u19E0-\\u19FF\\u1800-\\u18AF' +
    '\\u1C50-\\u1C7F\\u13A0-\\u13FF\\uAB70-\\uABBF\\u2D30-\\u2D7F\\uAAE0-\\uAAFF\\uABC0-\\uABFF\\u3040-\\u309F\\u30A0-\\u30FF' +
    '\\u{11000}-\\u{1107F}\\u{11100}-\\u{1114F}\\u{11180}-\\u{111DF}\\u{11B60}-\\u{11B7F}\\u{11200}-\\u{1124F}\\u{112B0}-\\u{112FF}' +
    '\\u{11480}-\\u{114DF}\\u{11600}-\\u{1165F}\\u{11680}-\\u{116CF}\\u{1E900}-\\u{1E95F}\\uA830-\\uA83F' +
    '\\u00C0-\\u02FF\\u1D00-\\u1DBF\\u1E00-\\u1EFF\\u2C60-\\u2C7F\\uA720-\\uA7FF\\uAB30-\\uAB6F\\u2071\\u207F\\u2090-\\u209C\\u{10780}-\\u{107BF}\\u{1DF00}-\\u{1DFFF}';

const NATIVE_PROSE_RUN_RE = new RegExp(
    `(?:[A-Za-z](?=\\p{M})[\\p{M}\\u200C\\u200D]+|\\u25CC[${NATIVE_PROSE_CHAR_CLASS}\\u200B-\\u200D]*|[${NATIVE_PROSE_CHAR_CLASS}][${NATIVE_PROSE_CHAR_CLASS}\\u200B-\\u200D\\u25CC]*)`,
    'gu'
);

function wrapNativeTextHtml(htmlStr) {
  return String(htmlStr)
      .split(/(<[^>]+>)/g)
      .map(
          (part, idx) =>
              (idx % 2 === 1 ? part :
                               part.replace(
                                   NATIVE_PROSE_RUN_RE,
                                   '<span class="native-hover">$&</span>')))
      .join('');
}

/**
 * Renders a string as an intact shaped glyph run, prefixing dotted circle `◌`
 * inside the same text node when the first code point is a combining mark so
 * OpenType `mark`/`mkmk` anchors attach directly onto `◌`. Invisible joiners
 * are reported separately by `renderCtrlTagsHtml` so that a tag is never read
 * as a continuation of the string.
 * @param {*} text
 * @param {*=} rulesetId
 * @return {*}
 */
function renderGlyphHtml(text, rulesetId) {
  const cps = Orth.toCps(text);
  if (cps.length === 0) {
    return '<span class="empty-glyph">(empty)</span>';
  }
  const topFont = topFontForCps(cps, rulesetId);
  const fontStyle = topFont ? ` style="font-family: '${topFont}', var(--font-body);"` : '';
  if (Orth.isMark(cps[0])) {
    return `<span class="deva-glyph" dir="auto"${fontStyle}>${
        escapeHtml('\u25CC' + text)}</span>`;
  }
  return `<span class="deva-glyph" dir="auto"${fontStyle}>${escapeHtml(text)}</span>`;
}

/**
 * Renders invisible format/space control badges for a string, or '' when it has
 * none. Example: र्​‍य [RA VIRAMA ZWSP ZWJ YA] -> `ZWJ` `ZWSP`.
 * @param {*} text
 * @return {*}
 */
function renderCtrlTagsHtml(text) {
  const cps = Orth.toCps(text);
  const badges = [
    [0x200D, 'ZWJ', 'Contains Zero Width Joiner (U+200D)'],
    [0x200C, 'ZWNJ', 'Contains Zero Width Non-Joiner (U+200C)'],
    [0x200B, 'ZWSP', 'Contains Zero Width Space (U+200B)'],
    [0x034F, 'CGJ', 'Contains Combining Grapheme Joiner (U+034F)'],
    [0x061C, 'ALM', 'Contains Arabic Letter Mark (U+061C)'],
    [0x200E, 'LRM', 'Contains Left-to-Right Mark (U+200E)'],
    [0x200F, 'RLM', 'Contains Right-to-Left Mark (U+200F)'],
    [0x00AD, 'SHY', 'Contains Soft Hyphen (U+00AD)'],
    [0x2060, 'WJ', 'Contains Word Joiner (U+2060)'],
    [0xFEFF, 'BOM', 'Contains Zero Width No-Break Space / BOM (U+FEFF)'],
    [0x00A0, 'NBSP', 'Contains No-Break Space (U+00A0)'],
    [0x202F, 'NNBSP', 'Contains Narrow No-Break Space (U+202F)'],
    [0x2066, 'LRI', 'Contains Left-to-Right Isolate (U+2066)'],
    [0x2067, 'RLI', 'Contains Right-to-Left Isolate (U+2067)'],
    [0x2068, 'FSI', 'Contains First Strong Isolate (U+2068)'],
    [0x2069, 'PDI', 'Contains Pop Directional Isolate (U+2069)'],
  ];
  let html = '';
  for (const [cp, label, tip] of badges) {
    if (cps.includes(cp)) {
      html += `<span class="ctrl-badge" title="${tip}">${label}</span>`;
    }
  }
  return html;
}

/**
 * Renders the glyph on the left and, pushed to the right edge, its joiner tags
 * followed by `extraRightHtml` (for example a "Custom" pill or a "1 rule"
 * badge).
 * @param {*} text
 * @param {*} extraRightHtml
 * @param {*=} rulesetId
 * @return {*}
 */
function renderStringTopHtml(text, extraRightHtml, rulesetId) {
  const rightHtml = renderCtrlTagsHtml(text) + (extraRightHtml || '');
  return `<div class="str-top">${renderGlyphHtml(text, rulesetId)}` +
      `${rightHtml ? `<span class="str-tags">${rightHtml}</span>` : ''}</div>`;
}

/**
 * Renders one column per code point: the hex value (no `U+` prefix) with its
 * short character name directly underneath, so each code point lines up with
 * its name.
 *
 * Example: क्‍ष -> columns `0915`/`KA`, `094D`/`VIRAMA`, `200D`/`ZWJ`,
 * `0937`/`SSA`. The name is drawn from `data-nm` by CSS, so selecting and
 * copying yields just "0915 094D 200D 0937".
 * @param {*} text
 * @return {*}
 */
function renderCpGridHtml(text) {
  const cps = Orth.toCps(text);
  if (!cps.length) return '';
  const units = cps.map(
      cp => `<span class="cp-unit" data-nm="${
          escapeHtml(Orth.shortCharName(cp))}">${Orth.hex4(cp)}</span>`);
  return `<span class="cp-grid">${units.join(' ')}</span>`;
}

/**
 * Renders concise UPPER_SNAKE_CASE Unicode character-name tokens without hex
 * code points for comparison-table cells and trace diff rows (hex code points
 * remain available in `#font-popover` on native-string hover).
 * @param {*} text
 * @return {string}
 */
function renderNameGridHtml(text) {
  const cps = Orth.toCps(text);
  if (!cps.length) return '';
  const sc = activeScriptTag();
  const tokFn = Orth.shortCharToken || Orth.shortCharName;
  const units = cps.map(
      cp => `<span class="cp-name-tok" data-cp="${Orth.hex4(cp)}">${
          escapeHtml(tokFn(cp, sc))}</span>`);
  return `<span class="cp-grid cp-names-only">${units.join(' ')}</span>`;
}

/**
 * Full-name tooltip for one code point, e.g. क `U+0915 · DEVANAGARI LETTER KA`.
 * @param {*} cp
 * @return {*}
 */
function cpTooltipText(cp) {
  const fullRaw = Orth.unicodeCharName ? Orth.unicodeCharName(cp) : '';
  const primaryFull = fullRaw ? fullRaw.split('|')[0] : '';
  return primaryFull ? `U+${Orth.hex4(cp)} · ${primaryFull}` :
                       `U+${Orth.hex4(cp)}`;
}

/**
 * Strips XML comments, collapses runs of 2+ blank lines to 1, and removes blank
 * lines immediately inside opening/closing container tags (<orthography>,
 * <reading>, etc.).
 * @param {*} xml
 * @param {*=} opts
 * @return {*}
 */
function stripXmlComments(xml, opts) {
  return Orth.XmlHelpers.stripXmlComments(xml, opts);
}

function isValidProseXmlComment(tok) {
  if (!tok.startsWith('<!--') || !tok.endsWith('-->') || tok.length < 7) {
    return false;
  }
  const inner = tok.slice(4, -3);
  if (inner.includes('--') || inner.endsWith('-')) return false;
  // Do not harvest commented-out XML elements as backing prose comments.
  if (XML_COMMENTED_EL_RE.test(inner)) {
    return false;
  }
  return true;
}

function reattachBackingXmlComments(editedXml, backingSources) {
  const sources = (Array.isArray(backingSources) ? backingSources : [
                    backingSources
                  ]).filter(s => typeof s === 'string' && s.trim().length > 0);
  if (!sources.some(s => s.includes('<!--'))) return editedXml;
  // Never splice backing comments while editedXml contains an unclosed `<!--`.
  const withoutClosed = String(editedXml).replace(/<!--[\s\S]*?-->/g, '');
  if (withoutClosed.includes('<!--')) return editedXml;

  const blockTagRe =
      /^(?:definitions|validation|visual|reading|matching|skeleton|wellFormedness|visualNormalization|readingNormalization|indexNormalization)$/;
  const anonPrimRe = /^(?:reject|accept|keep|replace|rewrite)$/;
  const extractAttr = (attrStr, name) => {
    const m =
        new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attrStr);
    const raw = m ? (m[1] !== undefined ? m[1] : m[2]) : '';
    return raw.replace(/\s+/g, ' ').trim();
  };
  const commentKeyForTag = (tagName, attrStr, rawTok, occMap) => {
    const idVal = extractAttr(attrStr, 'id');
    if (idVal) return `${tagName}:${idVal}`;
    if (!rawTok.endsWith('/>') && blockTagRe.test(tagName)) {
      return `block:${tagName}`;
    }
    if (anonPrimRe.test(tagName)) {
      const sig = `${tagName}|${extractAttr(attrStr, 'lookbehind')}|${
          extractAttr(attrStr, 'match')}|${extractAttr(attrStr, 'lookahead')}|${
          extractAttr(attrStr, 'to')}`;
      const n = (occMap.get(sig) || 0) + 1;
      occMap.set(sig, n);
      return `sig:${sig}#${n}`;
    }
    return '';
  };
  const nextAnonOrd = (ordMap, scopePrefix, tagName, attrStr) => {
    if (!anonPrimRe.test(tagName) || extractAttr(attrStr, 'id')) return null;
    const bucket = `${scopePrefix}:${tagName}`;
    const idx = ordMap.get(bucket) || 0;
    ordMap.set(bucket, idx + 1);
    return {bucket, ordKey: `ord:${bucket}#${idx}`};
  };
  const parseCommentedOutOpenTag = tok => {
    if (!tok.startsWith('<!--') || !tok.endsWith('-->')) return null;
    const inner = unescapeCommentDashes(tok.slice(4, -3)).trim();
    if (!inner.startsWith('<') || inner.startsWith('</')) return null;
    const tm =
        /^<([A-Za-z_:][-A-Za-z0-9._:]*)((?:"[^"]*"|'[^']*'|[^>"'<])*?)(\/?>)/
            .exec(inner);
    if (!tm) return null;
    return {tagName: tm[1], attrStr: tm[2], rawTok: tm[0]};
  };
  const tokRe = createXmlTokenScanRe();
  let orthHeader = [];
  const byKey = new Map();
  const srcBucketMap = new Map();
  const srcOrdCounts = new Map();
  let preRootComments = [];

  for (const backingXml of sources) {
    if (preRootComments.length === 0) {
      const rootM = /<(?:ldml|orthography)\b/.exec(backingXml);
      if (rootM) {
        const preRootText = backingXml.slice(0, rootM.index);
        tokRe.lastIndex = 0;
        let pm;
        while ((pm = tokRe.exec(preRootText)) !== null) {
          if (pm[0].startsWith('<!--')) {
            preRootComments.push(pm[0]);
          }
        }
      }
    }
    orthHeader = [];
    srcBucketMap.clear();
    srcOrdCounts.clear();
    const occMap = new Map();
    let curBlock = '';
    let pending = [];
    let inOrthBeforeFirstEl = false;
    let prevEnd = 0;
    let lastRec = null;
    tokRe.lastIndex = 0;
    let m;
    while ((m = tokRe.exec(backingXml)) !== null) {
      const between = backingXml.slice(prevEnd, m.index);
      const tok = m[0];
      prevEnd = m.index + tok.length;
      if (tok.startsWith('<!--')) {
        if (!isValidProseXmlComment(tok)) {
          const innerOpen = parseCommentedOutOpenTag(tok);
          if (innerOpen) {
            lastRec = null;
            if (/\n[ \t]*\n/.test(between) && pending.length > 0) {
              if (inOrthBeforeFirstEl) orthHeader.push(...pending);
              pending = [];
            }
            inOrthBeforeFirstEl = false;
            const cKey = commentKeyForTag(
                innerOpen.tagName, innerOpen.attrStr, innerOpen.rawTok, occMap);
            const ordInfo = nextAnonOrd(
                srcOrdCounts, `cmt:${curBlock}`, innerOpen.tagName,
                innerOpen.attrStr);
            if (cKey) {
              const rec = {leading: pending.slice(), inline: '', claimed: false};
              byKey.set(cKey, rec);
              if (ordInfo) {
                if (!srcBucketMap.has(ordInfo.bucket)) {
                  srcBucketMap.set(ordInfo.bucket, []);
                }
                const bList = srcBucketMap.get(ordInfo.bucket);
                bList.push({rec, key: cKey, idx: bList.length});
              }
              lastRec = rec;
            }
          }
          pending = [];
          continue;
        }
        if (lastRec && !between.includes('\n')) {
          lastRec.inline = lastRec.inline ? `${lastRec.inline} ${tok}` : tok;
        } else {
          if (/\n[ \t]*\n/.test(between) && pending.length > 0) {
            if (inOrthBeforeFirstEl) {
              orthHeader.push(...pending);
            }
            pending = [];
          }
          pending.push(tok);
        }
        continue;
      }
      lastRec = null;
      if (/\n[ \t]*\n/.test(between) && pending.length > 0) {
        if (inOrthBeforeFirstEl) {
          orthHeader.push(...pending);
        }
        pending = [];
      }
      if (/^<orthography\b/.test(tok) && !tok.endsWith('/>')) {
        inOrthBeforeFirstEl = true;
        continue;
      }
      inOrthBeforeFirstEl = false;
      if (tok.startsWith('</')) {
        const closeM = /^<\/([A-Za-z_:][-A-Za-z0-9._:]*)/.exec(tok);
        if (closeM && blockTagRe.test(closeM[1])) curBlock = '';
        pending = [];
        continue;
      }
      const tagM = /^<([A-Za-z_:][-A-Za-z0-9._:]*)([\s\S]*?)\/?>$/.exec(tok);
      if (!tagM) {
        pending = [];
        continue;
      }
      if (!tok.endsWith('/>') && blockTagRe.test(tagM[1])) {
        curBlock = tagM[1];
      }
      const key = commentKeyForTag(tagM[1], tagM[2], tok, occMap);
      const ordInfo =
          nextAnonOrd(srcOrdCounts, `live:${curBlock}`, tagM[1], tagM[2]);
      if (key) {
        const rec = {leading: pending.slice(), inline: '', claimed: false};
        byKey.set(key, rec);
        if (ordInfo) {
          if (!srcBucketMap.has(ordInfo.bucket)) {
            srcBucketMap.set(ordInfo.bucket, []);
          }
          const bList = srcBucketMap.get(ordInfo.bucket);
          bList.push({rec, key, idx: bList.length});
        }
        lastRec = rec;
      }
      pending = [];
    }
  }
  const hasAnyStored = orthHeader.length > 0 || preRootComments.length > 0 ||
      Array.from(byKey.values()).some(r => r.leading.length > 0 || r.inline);
  if (!hasAnyStored) return editedXml;

  const editOccMap = new Map();
  const editOrdIdx = new Map();
  const editItems = [];

  {
    let scanBlock = '';
    tokRe.lastIndex = 0;
    let sm;
    while ((sm = tokRe.exec(editedXml)) !== null) {
      const sTok = sm[0];
      if (sTok.startsWith('<!--')) {
        if (!isValidProseXmlComment(sTok)) {
          const innerOpen = parseCommentedOutOpenTag(sTok);
          if (innerOpen) {
            const cKey = commentKeyForTag(
                innerOpen.tagName, innerOpen.attrStr, innerOpen.rawTok, editOccMap);
            const ordInfo = nextAnonOrd(
                editOrdIdx, `cmt:${scanBlock}`, innerOpen.tagName,
                innerOpen.attrStr);
            const bucket = ordInfo ? ordInfo.bucket : '';
            editItems.push({
              mIndex: sm.index,
              tok: sTok,
              key: cKey,
              bucket,
              matchedRec: null,
              matchedSrcIdx: -1,
            });
          }
        }
        continue;
      }
      if (sTok.startsWith('</')) {
        const closeM = /^<\/([A-Za-z_:][-A-Za-z0-9._:]*)/.exec(sTok);
        if (closeM && blockTagRe.test(closeM[1])) scanBlock = '';
        continue;
      }
      const sTagM = /^<([A-Za-z_:][-A-Za-z0-9._:]*)([\s\S]*?)\/?>$/.exec(sTok);
      if (!sTagM) continue;
      if (!sTok.endsWith('/>') && blockTagRe.test(sTagM[1])) {
        scanBlock = sTagM[1];
      }
      const key = commentKeyForTag(sTagM[1], sTagM[2], sTok, editOccMap);
      const ordInfo = nextAnonOrd(editOrdIdx, `live:${scanBlock}`, sTagM[1], sTagM[2]);
      const bucket = ordInfo ? ordInfo.bucket : '';
      editItems.push({
        mIndex: sm.index,
        tok: sTok,
        key,
        bucket,
        matchedRec: null,
        matchedSrcIdx: -1,
      });
    }
  }

  // Pass 1: Claim all exact byKey matches across editedXml
  for (const el of editItems) {
    if (el.key && byKey.has(el.key)) {
      const rec = byKey.get(el.key);
      if (!rec.claimed) {
        rec.claimed = true;
        el.matchedRec = rec;
        const srcList = srcBucketMap.get(el.bucket) || [];
        const sItem = srcList.find(s => s.rec === rec);
        el.matchedSrcIdx = sItem ? sItem.idx : -1;
      }
    }
  }

  // Pass 2: Anchor-partitioned relative order matching for unclaimed/unmatched within each bucket
  for (const [bucket, srcList] of srcBucketMap.entries()) {
    const editList = editItems.filter(e => e.bucket === bucket);
    if (editList.length === 0 || srcList.length === 0) continue;

    const matchedPairs = [];
    for (let i = 0; i < editList.length; i++) {
      if (editList[i].matchedRec && editList[i].matchedSrcIdx >= 0) {
        matchedPairs.push({editIdx: i, srcIdx: editList[i].matchedSrcIdx});
      }
    }

    let prevSrcIdx = -1;
    let prevEditIdx = -1;
    for (let p = 0; p <= matchedPairs.length; p++) {
      const nextSrcIdx = p < matchedPairs.length ? matchedPairs[p].srcIdx : srcList.length;
      const nextEditIdx = p < matchedPairs.length ? matchedPairs[p].editIdx : editList.length;

      const unSrc = srcList.slice(prevSrcIdx + 1, nextSrcIdx).filter(s => !s.rec.claimed);
      const unEdit = [];
      for (let e = prevEditIdx + 1; e < nextEditIdx; e++) {
        if (!editList[e].matchedRec) unEdit.push(editList[e]);
      }

      const n = Math.min(unSrc.length, unEdit.length);
      for (let k = 0; k < n; k++) {
        unSrc[k].rec.claimed = true;
        unEdit[k].matchedRec = unSrc[k].rec;
      }

      if (p < matchedPairs.length) {
        prevSrcIdx = matchedPairs[p].srcIdx;
        prevEditIdx = matchedPairs[p].editIdx;
      }
    }
  }

  const editRecByPos = new Map();
  for (const el of editItems) {
    if (el.matchedRec) editRecByPos.set(el.mIndex, el.matchedRec);
  }

  let out = '';
  let cur = 0;
  let sawLeadingCmt = false;
  let afterOrthOpen = false;

  const editRootM = /<(?:ldml|orthography)\b/.exec(editedXml);
  const editPreRoot = editRootM ? editedXml.slice(0, editRootM.index) : '';
  const editHasPreRoot = editPreRoot.includes('<!--');
  if (!editHasPreRoot && preRootComments.length > 0 && editRootM) {
    const beforeRoot = editedXml.slice(0, editRootM.index);
    out += preRootComments.join('\n') + (beforeRoot.startsWith('\n') ? '' : '\n');
  }

  tokRe.lastIndex = 0;
  let m;
  while ((m = tokRe.exec(editedXml)) !== null) {
    const between = editedXml.slice(cur, m.index);
    const tok = m[0];
    if (tok.startsWith('<!--')) {
      if (!isValidProseXmlComment(tok)) {
        if (afterOrthOpen && orthHeader.length > 0 && !sawLeadingCmt) {
          out += `\n  ${orthHeader.map(c => c.trimStart()).join('\n  ')}\n`;
        }
        const cRec = editRecByPos.get(m.index);
        if (cRec && cRec.leading.length > 0 && !sawLeadingCmt) {
          const indentM = /(?:^|\n)([ \t]*)$/.exec(between);
          const indent = indentM ? indentM[1] : '  ';
          const reindented =
              cRec.leading.map(c => c.trimStart()).join('\n' + indent);
          out += between + reindented + '\n' + indent + tok;
        } else {
          out += between + tok;
        }
        cur = m.index + tok.length;
        if (cRec && cRec.inline) {
          const restLine = editedXml.slice(cur).split('\n', 1)[0];
          if (!restLine.includes('<!--')) {
            out += ` ${cRec.inline}`;
          }
        }
        sawLeadingCmt = false;
        afterOrthOpen = false;
        continue;
      }
      out += between + tok;
      cur = m.index + tok.length;
      sawLeadingCmt = true;
      afterOrthOpen = false;
      continue;
    }
    if (afterOrthOpen && orthHeader.length > 0 && !sawLeadingCmt) {
      out += `\n  ${orthHeader.map(c => c.trimStart()).join('\n  ')}\n`;
    }
    afterOrthOpen = /^<orthography\b/.test(tok) && !tok.endsWith('/>');
    const rec = editRecByPos.get(m.index);

    if (rec && rec.leading.length > 0 && !sawLeadingCmt) {
      const indentM = /(?:^|\n)([ \t]*)$/.exec(between);
      const indent = indentM ? indentM[1] : '  ';
      const reindented =
          rec.leading.map(c => c.trimStart()).join('\n' + indent);
      out += between + reindented + '\n' + indent + tok;
    } else {
      out += between + tok;
    }
    cur = m.index + tok.length;
    if (rec && rec.inline) {
      const restLine = editedXml.slice(cur).split('\n', 1)[0];
      if (!restLine.includes('<!--')) {
        out += ` ${rec.inline}`;
      }
    }
    sawLeadingCmt = false;
  }
  out += editedXml.slice(cur);
  return out;
}

let cachedCharAdvPx = 0;
function measureEditorMaxCols() {
  const wrap = document.getElementById('xml-editor-wrap');
  if (!wrap || !wrap.clientWidth) return 96;
  if (!(cachedCharAdvPx > 3)) {
    const probe = document.createElement('span');
    probe.style.cssText =
        'position:absolute;visibility:hidden;pointer-events:none;white-space:pre;font-family:var(--font-mono),var(--font-deva);font-size:14px;font-weight:400;letter-spacing:0;';
    probe.textContent = 'MMMMMMMMMMMMMMMMMMMM';
    wrap.appendChild(probe);
    const w = probe.getBoundingClientRect().width / 20;
    probe.remove();
    if (w > 3) cachedCharAdvPx = w;
  }
  const adv = cachedCharAdvPx > 3 ? cachedCharAdvPx : 7;
  return Math.max(44, Math.floor((wrap.clientWidth - 36) / adv));
}

const NON_DISPLAYABLE_NATIVE_CP_RE = /\p{Unassigned}/u;

function isDisplayableNativeCp(cp) {
  if (typeof cp !== 'number' || !Number.isInteger(cp) || cp < 0x80 ||
      cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF)) {
    return false;
  }
  if (isInvisibleFormatOrSpaceCp(cp) || cp === 0x25CC) {
    return false;
  }
  return !NON_DISPLAYABLE_NATIVE_CP_RE.test(String.fromCodePoint(cp));
}

function resolveAnyNamedCharCp(token, scriptTag, rulesetId = state.selectedId) {
  const tok = String(token || '').trim();
  if (!/^[A-Z][A-Z0-9_]*$/.test(tok) || NON_CHAR_UPPER_TOKENS.has(tok)) {
    return null;
  }
  const aliasCp = activeCharAliasCp(tok, rulesetId);
  if (typeof aliasCp === 'number') return aliasCp;
  if (!Orth.resolveUnicodeCharName) return null;
  const sc = scriptTag || activeScriptTag();
  try {
    const resolved = Orth.resolveUnicodeCharName(tok, sc, {allowDefer: false});
    return (typeof resolved === 'number' && resolved >= 0 &&
            resolved <= 0x10FFFF) ?
        resolved :
        null;
  } catch (_) {
    return null;
  }
}

/**
 * Returns what "Native chars" shows for `cp`: the character itself, on a dotted
 * circle when it is a combining mark, or `fallback` when it has no glyph of its
 * own. Example: क for U+0915, ◌् for U+094D, and the fallback for ZWJ [U+200D].
 * @param {?number} cp
 * @param {string} fallback
 * @return {string}
 */
function nativeCharOrToken(cp, fallback) {
  if (!isDisplayableNativeCp(cp)) return fallback;
  const ch = String.fromCodePoint(cp);
  return Orth.isMark(cp) ? `\u25CC${ch}` : ch;
}

function projectAttrExprToNativeChars(
    val, scriptTag, rulesetId = state.selectedId) {
  const tokRe =
      /\bU\+([0-9A-Fa-f]{4,6})\b|(\\[uU][0-9A-Fa-f]{4,8})|\b([A-Z][A-Z0-9_]*)\b/g;
  return String(val).replace(tokRe, (full, uPlusHex, escTok, nameTok) => {
    let cp = null;
    if (uPlusHex) {
      cp = parseInt(uPlusHex, 16);
    } else if (escTok) {
      cp = parseInt(escTok.slice(2), 16);
    } else if (nameTok) {
      cp = resolveAnyNamedCharCp(nameTok, scriptTag, rulesetId);
    }
    return nativeCharOrToken(cp, full);
  });
}

function transformExprAttrsInXml(xml, fn) {
  const tokenRe = createXmlTokenScanRe();
  const attrRe = /([A-Za-z_:][-A-Za-z0-9._:]*)(\s*=\s*)("[^"]*"|'[^']*')/g;
  return String(xml).replace(tokenRe, tok => {
    if (tok.startsWith('<!--')) {
      if (tok.endsWith('-->')) {
        const unesc = unescapeCommentDashes(tok.slice(4, -3));
        if (XML_COMMENTED_EL_RE.test(unesc)) {
          return `<!--${
              escapeCommentDashes(transformExprAttrsInXml(unesc, fn))}-->`;
        }
      }
      return tok;
    }
    if (tok.startsWith('</')) return tok;
    const m = /^(<)([A-Za-z_:][-A-Za-z0-9._:]*)([\s\S]*?)(\/?>)$/.exec(tok);
    if (!m) return tok;
    const [, openP, tagName, rest, closeP] = m;
    const nextRest = rest.replace(attrRe, (aFull, aName, eqWs, qVal) => {
      if ((tagName === 'char' && aName === 'value') ||
          !XML_EXPR_ATTRS.has(aName) || aName === 'cp' ||
          aName === 'first-cp' || aName === 'last-cp' || aName === 'count' ||
          aName === 'disp') {
        return aFull;
      }
      const quote = qVal[0];
      const inner = qVal.slice(1, -1);
      return `${aName}${eqWs}${quote}${fn(inner, aName)}${quote}`;
    });
    return `${openP}${tagName}${nextRest}${closeP}`;
  });
}

function projectXmlToNativeChars(xml, scriptTag, rulesetId = state.selectedId) {
  const sc = scriptTag || activeScriptTag();
  return transformExprAttrsInXml(
      xml, inner => projectAttrExprToNativeChars(inner, sc, rulesetId));
}

/**
 * Returns the canonical ASCII token for scalar `targetCp` in `scriptTag` /
 * `rulesetId`. Prefers a clean round-tripping built-in Unicode character token
 * (so `[KA]` never rewrites into a forward-referenced `<char id="MY_KA"/>`),
 * falling back to an active `<char>` alias and finally `U+XXXX`.
 * @param {number} targetCp
 * @param {?string=} scriptTag
 * @param {?string=} rulesetId
 * @return {string}
 */
function canonicalTokenForCp(
    targetCp, scriptTag, rulesetId = state.selectedId) {
  const fallback =
      Orth.uPlus ? Orth.uPlus(targetCp) : 'U+' + Orth.hex4(targetCp);
  const tokFn = Orth.shortCharToken || Orth.shortCharName;
  const stdRaw = tokFn ? tokFn(targetCp, scriptTag) : '';
  if (/^[A-Z][A-Z0-9_]*$/.test(stdRaw)) {
    if (!Orth.resolveUnicodeCharName) return stdRaw;
    try {
      if (Orth.resolveUnicodeCharName(stdRaw, scriptTag, {allowDefer: false}) ===
          targetCp) {
        return stdRaw;
      }
    } catch (_) {
      // Standard token does not round-trip; try declared <char> alias next.
    }
  }
  const aliasTok = activeCharAliasForCp(targetCp, rulesetId);
  if (aliasTok && /^[A-Z][A-Z0-9_]*$/.test(aliasTok)) return aliasTok;
  return fallback;
}

function canonicalizeAttrExprFromNativeChars(
    val, scriptTag, rulesetId = state.selectedId) {
  const s = String(val);
  if (!/[^\x00-\x7F]/.test(s)) return s;
  const sc = scriptTag ||
      (typeof activeScriptTag === 'function' ? activeScriptTag() : undefined);
  let out = '';
  let i = 0;
  while (i < s.length) {
    const cp = s.codePointAt(i);
    const step = cp > 0xFFFF ? 2 : 1;
    if (cp < 0x80) {
      out += s.slice(i, i + step);
      i += step;
      continue;
    }
    let targetCp = cp;
    let totalStep = step;
    if (cp === 0x25CC && i + step < s.length) {
      const nextCp = s.codePointAt(i + step);
      if (Orth.isMark(nextCp)) {
        targetCp = nextCp;
        totalStep = step + (nextCp > 0xFFFF ? 2 : 1);
      }
    }
    const tok = canonicalTokenForCp(targetCp, sc, rulesetId);
    if (out.length > 0 && /[A-Za-z0-9_]/.test(out[out.length - 1])) {
      out += ' ';
    }
    out += tok;
    const nextIdx = i + totalStep;
    if (nextIdx < s.length && /[A-Za-z0-9_]/.test(s[nextIdx])) {
      out += ' ';
    }
    i = nextIdx;
  }
  return out;
}

function canonicalizeNativeCharsInXml(
    xml, scriptTag, rulesetId = state.selectedId) {
  if (!/[^\x00-\x7F]/.test(String(xml || ''))) return xml;
  const sc = scriptTag ||
      (typeof activeScriptTag === 'function' ? activeScriptTag() : undefined);
  return transformExprAttrsInXml(
      xml, inner => canonicalizeAttrExprFromNativeChars(inner, sc, rulesetId));
}

function mapCanonicalColToDisplayedCol(
    dispLine, canonCol1, scriptTag, priorLines, rulesetId = state.selectedId) {
  if (!dispLine || !/[^\x00-\x7F]/.test(dispLine) || !(canonCol1 > 1)) {
    return canonCol1 || 1;
  }
  const sc = scriptTag ||
      (typeof activeScriptTag === 'function' ? activeScriptTag() : undefined);
  let dispCpCol = 1;
  let canonCpCol = 1;
  let inComment = false;
  let inQuote = '';
  let lastAttrName = '';
  let curTagName = '';
  if (Array.isArray(priorLines) && priorLines.length > 0) {
    const priorText = priorLines.join('\n');
    for (let pi = 0; pi < priorText.length; pi++) {
      if (!inQuote && !inComment && priorText.startsWith('<!--', pi)) {
        inComment = true;
        pi += 3;
      } else if (inComment && priorText.startsWith('-->', pi)) {
        inComment = false;
        pi += 2;
      } else if (!inComment) {
        const pch = priorText[pi];
        if (!inQuote && pch === '<') {
          const tm = /^<([A-Za-z_:][-A-Za-z0-9._:]*)/.exec(priorText.slice(pi));
          curTagName = tm ? tm[1] : '';
        } else if (!inQuote && pch === '>') {
          curTagName = '';
        } else if (!inQuote && (pch === '"' || pch === '\'')) {
          const pre = priorText.slice(Math.max(0, pi - 64), pi);
          const am = /([A-Za-z_:][-A-Za-z0-9._:]*)\s*=\s*$/.exec(pre);
          lastAttrName = am ? am[1] : '';
          inQuote = pch;
        } else if (inQuote && pch === inQuote) {
          inQuote = '';
          lastAttrName = '';
        }
      }
    }
  }
  let commentOpenEnd = 0;
  let prevCanonChar = '';
  let i = 0;
  while (i < dispLine.length) {
    if (canonCpCol >= canonCol1) return dispCpCol;
    if (!inQuote && !inComment && dispLine.startsWith('<!--', i)) {
      inComment = true;
      commentOpenEnd = i + 4;
    } else if (
        inComment && i >= commentOpenEnd && dispLine.startsWith('-->', i)) {
      inComment = false;
    } else if (!inComment) {
      const ch = dispLine[i];
      if (!inQuote && ch === '<') {
        const tm = /^<([A-Za-z_:][-A-Za-z0-9._:]*)/.exec(dispLine.slice(i));
        curTagName = tm ? tm[1] : '';
      } else if (!inQuote && ch === '>') {
        curTagName = '';
      } else if (!inQuote && (ch === '"' || ch === '\'')) {
        const pre = dispLine.slice(0, i);
        const am = /([A-Za-z_:][-A-Za-z0-9._:]*)\s*=\s*$/.exec(pre);
        lastAttrName = am ? am[1] : '';
        inQuote = ch;
        prevCanonChar = '';
      } else if (inQuote && ch === inQuote) {
        inQuote = '';
        lastAttrName = '';
        prevCanonChar = '';
      }
    }
    const cp = dispLine.codePointAt(i);
    const step = cp > 0xFFFF ? 2 : 1;
    const isExprQuote = Boolean(
        inQuote && !(curTagName === 'char' && lastAttrName === 'value') &&
        XML_EXPR_ATTRS.has(lastAttrName) && lastAttrName !== 'cp' &&
        lastAttrName !== 'first-cp' && lastAttrName !== 'last-cp' &&
        lastAttrName !== 'count' && lastAttrName !== 'disp');
    if (cp < 0x80 || !isExprQuote) {
      if (isExprQuote) prevCanonChar = dispLine[i];
      i += step;
      dispCpCol++;
      canonCpCol++;
      continue;
    }
    let targetCp = cp;
    let dispStepCps = 1;
    let totalStep = step;
    if (cp === 0x25CC && i + step < dispLine.length) {
      const nextCp = dispLine.codePointAt(i + step);
      if (Orth.isMark(nextCp)) {
        targetCp = nextCp;
        dispStepCps = 2;
        totalStep = step + (nextCp > 0xFFFF ? 2 : 1);
      }
    }
    const tok = canonicalTokenForCp(targetCp, sc, rulesetId);
    if (prevCanonChar && /[A-Za-z0-9_]/.test(prevCanonChar)) {
      canonCpCol += 1;
    }
    if (canonCpCol + tok.length > canonCol1) return dispCpCol;
    canonCpCol += tok.length;
    prevCanonChar = tok[tok.length - 1] || '';
    const nextIdx = i + totalStep;
    if (nextIdx < dispLine.length && dispLine[nextIdx] !== inQuote &&
        /[A-Za-z0-9_]/.test(dispLine[nextIdx])) {
      canonCpCol += 1;
      prevCanonChar = ' ';
    }
    dispCpCol += dispStepCps;
    i = nextIdx;
  }
  return dispCpCol;
}

const _editorProjCache = new Map();
function formatDisplayedOrthographyXml(baseXml, id) {
  const canFormat = Boolean(Orth.parseOrthography(baseXml).orth);
  const unwrapped = canFormat ? Orth.unwrapXmlTags(baseXml) : baseXml;
  let projected;
  if (state.showNativeChars) {
    const sc = scriptTagForRuleset(id);
    const comp = state.compiled && state.compiled.get(id);
    const aliasSig = (comp && comp.ruleset && comp.ruleset.charAliases &&
                      comp.ruleset.charAliases.size > 0) ?
        Array.from(comp.ruleset.charAliases.entries())
            .map(([k, v]) => `${k}=${v}`)
            .join(',') :
        '';
    const key = `${id || ''}|${sc || ''}|${aliasSig}|${unwrapped}`;
    if (_editorProjCache.has(key)) {
      projected = _editorProjCache.get(key);
    } else {
      projected = projectXmlToNativeChars(unwrapped, sc, id);
      if (_editorProjCache.size > 100) _editorProjCache.clear();
      _editorProjCache.set(key, projected);
    }
  } else {
    projected = unwrapped;
  }
  return canFormat ? Orth.formatXmlForWidth(projected, measureEditorMaxCols()) :
                     projected;
}

function displayedXmlForEditor(id) {
  const full = activeXml(id);
  const base = (state.hideComments && !state.editedWhileHidden.has(id)) ?
      stripXmlComments(full, {keepCommentedElements: true}) :
      full;
  return formatDisplayedOrthographyXml(base, id);
}

const XML_BLOCK_TAGS = new Set([
  'orthography',
  'definitions',
  'validation',
  'visual',
  'reading',
  'matching',
  'skeleton',
  'wellFormedness',
  'visualNormalization',
  'readingNormalization',
  'indexNormalization',
  'ldml',
  'lgr',
  'meta',
  'data',
  'rules',
]);
const XML_DECL_TAGS = new Set([
  'set',
  'charSet',
  'pattern',
  'class',
  'difference',
  'union',
  'complement',
  'intersection',
  'symmetric-difference',
  'range',
  'char',
  'version',
  'unicode-version',
  'scope',
  'description',
]);
const XML_REJECT_TAGS = new Set(['reject']);
const XML_ACCEPT_TAGS = new Set(
    ['accept', 'keep', 'start', 'end', 'anchor', 'choice', 'action', 'any']);
const XML_REWRITE_TAGS = new Set(['replace', 'rewrite', 'var', 'rule']);
const XML_EXPR_ATTRS = new Set([
  'value',
  'match',
  'lookbehind',
  'lookahead',
  'to',
  'by-ref',
  'not-match',
  'cp',
  'first-cp',
  'last-cp',
  'count',
  'disp',
]);
const XML_PRIM_TAG_LIST = Orth.PRIMITIVE_TAG_NAMES || [
  'char',
  'set',
  'charSet',
  'pattern',
  'reject',
  'accept',
  'keep',
  'replace',
  'rewrite',
];
const XML_PRIM_TAGS = new Set(XML_PRIM_TAG_LIST);
const {
  XML_COMMENTED_EL_RE,
  XML_LEAF_TAG_SCAN_RE_SRC,
  XML_TOKEN_SCAN_RE_SRC,
  createXmlTokenScanRe,
  escapeCommentDashes,
  unescapeCommentDashes,
} = Orth.XmlHelpers;

function pushCommentPlainTextWithEscRuns(runs, text, absOff) {
  if (!text) return;
  const escRe =
      /\\(?:u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8})|\b[Uu]\+[0-9A-Fa-f]{4,6}\b/g;
  let cur = 0;
  let em;
  while ((em = escRe.exec(text)) !== null) {
    if (em.index > cur) {
      runs.push({
        a: absOff + cur,
        b: absOff + em.index,
        cls: ['xml-comment'],
        tagIdx: null,
      });
    }
    runs.push({
      a: absOff + em.index,
      b: absOff + em.index + em[0].length,
      cls: ['xml-comment', 'xml-char-esc'],
      tagIdx: null,
    });
    cur = em.index + em[0].length;
  }
  if (cur < text.length) {
    runs.push({
      a: absOff + cur,
      b: absOff + text.length,
      cls: ['xml-comment'],
      tagIdx: null,
    });
  }
}

function pushCommentPlainRuns(runs, sub, baseOff, a, b) {
  if (a >= b) return;
  const slice = sub.slice(a, b);
  const brRe = /\[[^\n\]]+\]/g;
  let cur = 0;
  let bm;
  while ((bm = brRe.exec(slice)) !== null) {
    if (bm.index > cur) {
      pushCommentPlainTextWithEscRuns(
          runs, slice.slice(cur, bm.index), baseOff + a + cur);
    }
    const brStr = bm[0];
    const brOff = baseOff + a + bm.index;
    const upRe =
        /(\\(?:u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8})|\b[Uu]\+[0-9A-Fa-f]{4,6}\b)|\b([A-Z][A-Z0-9_]*)\b/g;
    let bCur = 0;
    let um;
    while ((um = upRe.exec(brStr)) !== null) {
      if (um[2] && resolveHoverNamedCharCp(um[2]) === null) continue;
      if (um.index > bCur) {
        runs.push({
          a: brOff + bCur,
          b: brOff + um.index,
          cls: ['xml-comment'],
          tagIdx: null,
        });
      }
      runs.push({
        a: brOff + um.index,
        b: brOff + um.index + um[0].length,
        cls: ['xml-comment', um[1] ? 'xml-char-esc' : 'xml-char-name'],
        tagIdx: null,
      });
      bCur = um.index + um[0].length;
    }
    if (bCur < brStr.length) {
      runs.push({
        a: brOff + bCur,
        b: brOff + brStr.length,
        cls: ['xml-comment'],
        tagIdx: null,
      });
    }
    cur = bm.index + brStr.length;
  }
  if (cur < slice.length) {
    pushCommentPlainTextWithEscRuns(runs, slice.slice(cur), baseOff + a + cur);
  }
}

function pushXmlCommentRuns(runs, xml, baseOff, len) {
  if (len <= 0) return;
  const sub = xml.slice(baseOff, baseOff + len);
  NATIVE_PROSE_RUN_RE.lastIndex = 0;
  let last = 0;
  let cm;
  while ((cm = NATIVE_PROSE_RUN_RE.exec(sub)) !== null) {
    if (cm.index > last) {
      pushCommentPlainRuns(runs, sub, baseOff, last, cm.index);
    }
    runs.push({
      a: baseOff + cm.index,
      b: baseOff + cm.index + cm[0].length,
      cls: ['xml-comment', 'xml-deva-cmt'],
      tagIdx: null,
    });
    last = cm.index + cm[0].length;
  }
  if (last < len) {
    pushCommentPlainRuns(runs, sub, baseOff, last, len);
  }
}

function classifyXmlTag(tagName) {
  if (XML_BLOCK_TAGS.has(tagName)) return 'xml-tag-block';
  if (XML_DECL_TAGS.has(tagName)) return 'xml-tag-decl';
  if (XML_REJECT_TAGS.has(tagName)) return 'xml-tag-reject';
  if (XML_ACCEPT_TAGS.has(tagName)) return 'xml-tag-accept';
  if (XML_REWRITE_TAGS.has(tagName)) return 'xml-tag-rewrite';
  return 'xml-tag';
}

function pushAttrValueRuns(runs, xml, baseOff, len, attrName, tagIdx) {
  if (len <= 0) return;
  const sub = xml.slice(baseOff, baseOff + len);

  if (attrName === 'id' || attrName === 'name') {
    runs.push({a: baseOff, b: baseOff + len, cls: ['xml-val-id'], tagIdx});
    return;
  }

  if (!XML_EXPR_ATTRS.has(attrName)) {
    const roleCls = attrName === 'comment' ? 'xml-val-desc' : 'xml-val-str';
    const subRe =
        /(\bU\+[0-9A-Fa-f]{4,6}\b|\\[uU][0-9A-Fa-f]{4,8})|((?:\u25CC(?=[\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F\u1E00-\u1EFF\u0400-\u06FF\u0750-\u08FF\u0900-\u0DFF\u1200-\u137F\u1CD0-\u1CFF\uA8E0-\uA8FF\u0300-\u036F])|[\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F\u1E00-\u1EFF\u0400-\u06FF\u0750-\u08FF\u0900-\u0DFF\u1200-\u137F\u1CD0-\u1CFF\uA8E0-\uA8FF])[\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F\u1E00-\u1EFF\u0400-\u06FF\u0750-\u08FF\u0900-\u0DFF\u1200-\u137F\u1CD0-\u1CFF\uA8E0-\uA8FF\u0300-\u036F\u200B-\u200D\u25CC]*)/g;
    let last = 0;
    let sm;
    while ((sm = subRe.exec(sub)) !== null) {
      if (sm.index > last)
        runs.push(
            {a: baseOff + last, b: baseOff + sm.index, cls: [roleCls], tagIdx});
      runs.push({
        a: baseOff + sm.index,
        b: baseOff + sm.index + sm[0].length,
        cls: [sm[1] ? 'xml-esc' : 'xml-deva'],
        tagIdx,
      });
      last = sm.index + sm[0].length;
    }
    if (last < len)
      runs.push({a: baseOff + last, b: baseOff + len, cls: [roleCls], tagIdx});
    return;
  }

  // Tokenize inside pattern / set / rewrite / LGR attributes without altering
  // character offsets. Give `match="..."` the companion slides' warm saffron
  // focal palette (`xml-match-*`), distinct from
  // `lookbehind`/`lookahead`/`value`.
  const isMatch = attrName === 'match' || attrName === 'not-match';
  const isHexAttr =
      attrName === 'cp' || attrName === 'first-cp' || attrName === 'last-cp';
  const gapCls = isMatch ? 'xml-match-val' : 'xml-val-val';
  const tokRe =
      /(\bU\+[0-9A-Fa-f]{4,6}\b|\\[uU][0-9A-Fa-f]{4,8})|((?:\u25CC|[^\x00-\x7F])\p{M}*)|\b(true|false|valid|invalid|blocked|allocatable)\b|\b([0-9A-Fa-f]{4,6})\b|([A-Za-z_][A-Za-z0-9_.-]*)|([?*+|()\[\]{},=:-])/gu;
  let last = 0;
  let inBr = false;
  let inProp = false;
  let propExpectVal = false;
  let tm;
  while ((tm = tokRe.exec(sub)) !== null) {
    if (tm.index > last) {
      runs.push(
          {a: baseOff + last, b: baseOff + tm.index, cls: [gapCls], tagIdx});
    }
    let tokCls = gapCls;
    let extraCls = null;
    const idTok =
        tm[5] || (!isHexAttr && tm[4] && /^[A-Za-z_]/.test(tm[4]) ? tm[4] : '');
    if (tm[1] || (tm[4] && isHexAttr))
      tokCls = 'xml-esc';
    else if (tm[2]) {
      tokCls = 'xml-deva';
    } else if (tm[3])
      tokCls = isMatch ? 'xml-match-kw' : 'xml-kw';
    else if (inProp && attrName === 'value' && (tm[5] || tm[4])) {
      const propTok = tm[5] || tm[4];
      tokCls = (!propExpectVal && (propTok === 'sc' || propTok === 'gc' || propTok === 'jt')) ?
          'xml-kw' :
          'xml-ref';
      extraCls = 'xml-prop-tok';
    } else if (idTok === 'EDGE' && attrName !== 'to' && !inBr) {
      tokCls = isMatch ? 'xml-match-kw' : 'xml-kw';
      extraCls = 'xml-ref';
    } else if (idTok) {
      const isUpperName = /^[A-Z][A-Z0-9_]*$/.test(idTok);
      tokCls = attrName === 'to' ? 'xml-val-to' :
                                   (isMatch ? 'xml-match-ref' : 'xml-ref');
      if (isUpperName && resolveHoverNamedCharCp(idTok) !== null) {
        extraCls = 'xml-char-name';
      }
    } else if (tm[6]) {
      if (tm[6] === '[') {
        const closeIdx = sub.indexOf(']', tm.index + 1);
        const insideBr = closeIdx > tm.index ? sub.slice(tm.index + 1, closeIdx) :
                                               sub.slice(tm.index + 1);
        if (attrName === 'value' && insideBr.includes('=')) {
          inProp = true;
          propExpectVal = false;
          extraCls = 'xml-prop-delim';
        } else {
          inBr = true;
          if (attrName !== 'to') extraCls = 'xml-bracket-delim';
        }
      } else if (tm[6] === ']') {
        if (inProp && attrName === 'value') {
          extraCls = 'xml-prop-delim';
          inProp = false;
          propExpectVal = false;
        } else {
          if (inBr && attrName !== 'to') extraCls = 'xml-bracket-delim';
          inBr = false;
        }
      } else if (inProp && attrName === 'value') {
        if (tm[6] === '=') propExpectVal = true;
        else if (tm[6] === ',') propExpectVal = false;
      }
      tokCls = isMatch ? 'xml-match-op' : 'xml-op';
      if (inBr && tm[6] === '-') {
        extraCls = 'xml-range-dash';
      }
    }
    runs.push({
      a: baseOff + tm.index,
      b: baseOff + tm.index + tm[0].length,
      cls: extraCls ? [tokCls, extraCls] : [tokCls],
      tagIdx
    });
    last = tm.index + tm[0].length;
  }
  if (last < len)
    runs.push({a: baseOff + last, b: baseOff + len, cls: [gapCls], tagIdx});
}

function pushXmlTextRuns(runs, xml, baseOff, len) {
  if (len <= 0) return;
  const sub = xml.slice(baseOff, baseOff + len);
  if (!/\S/.test(sub)) {
    runs.push({a: baseOff, b: baseOff + len, cls: [], tagIdx: null});
    return;
  }
  const hexRangeRe = /\b([0-9A-Fa-f]{4,6})(?:-([0-9A-Fa-f]{4,6}))?\b/g;
  let last = 0;
  let hm;
  while ((hm = hexRangeRe.exec(sub)) !== null) {
    if (hm.index > last)
      runs.push({
        a: baseOff + last,
        b: baseOff + hm.index,
        cls: ['xml-text'],
        tagIdx: null
      });
    if (hm[2]) {
      const dashOff = hm.index + hm[1].length;
      runs.push({
        a: baseOff + hm.index,
        b: baseOff + dashOff,
        cls: ['xml-esc'],
        tagIdx: null
      });
      runs.push({
        a: baseOff + dashOff,
        b: baseOff + dashOff + 1,
        cls: ['xml-op', 'xml-range-dash'],
        tagIdx: null
      });
      runs.push({
        a: baseOff + dashOff + 1,
        b: baseOff + hm.index + hm[0].length,
        cls: ['xml-esc'],
        tagIdx: null
      });
    } else {
      runs.push({
        a: baseOff + hm.index,
        b: baseOff + hm.index + hm[0].length,
        cls: ['xml-esc'],
        tagIdx: null
      });
    }
    last = hm.index + hm[0].length;
  }
  if (last < len)
    runs.push(
        {a: baseOff + last, b: baseOff + len, cls: ['xml-text'], tagIdx: null});
}

function pushXmlTagRuns(runs, xml, tagOff, tagLen, tagIdx) {
  const tagStr = xml.slice(tagOff, tagOff + tagLen);
  const m = /^(<\/?)([A-Za-z_:][-A-Za-z0-9._:]*)([\s\S]*?)(\/?>)$/.exec(tagStr);
  if (!m) {
    runs.push({a: tagOff, b: tagOff + tagLen, cls: ['xml-punct'], tagIdx});
    return;
  }
  const [, openP, tagName, rest, closeP] = m;
  const tagCls = classifyXmlTag(tagName);
  let cur = tagOff;
  runs.push({a: cur, b: cur + openP.length, cls: ['xml-punct'], tagIdx});
  cur += openP.length;
  runs.push(
      {a: cur, b: cur + tagName.length, cls: ['xml-tag', tagCls], tagIdx});
  cur += tagName.length;

  const restOff = cur;
  const attrRe = /([A-Za-z_:][-A-Za-z0-9._:]*)(\s*=\s*)("[^"]*"|'[^']*')/g;
  let last = 0;
  let am;
  while ((am = attrRe.exec(rest)) !== null) {
    if (am.index > last)
      runs.push({a: restOff + last, b: restOff + am.index, cls: [], tagIdx});
    const attrNameEnd = restOff + am.index + am[1].length;
    const eqEnd = attrNameEnd + am[2].length;
    const valOff = eqEnd + 1;
    const valLen = am[3].length - 2;
    const attrCls = (am[1] === 'match' || am[1] === 'not-match') ?
        ['xml-attr', 'xml-attr-match'] :
        ['xml-attr'];
    runs.push({a: restOff + am.index, b: attrNameEnd, cls: attrCls, tagIdx});
    runs.push({a: attrNameEnd, b: valOff, cls: ['xml-punct'], tagIdx});
    pushAttrValueRuns(runs, xml, valOff, valLen, am[1], tagIdx);
    runs.push({
      a: valOff + valLen,
      b: valOff + valLen + 1,
      cls: ['xml-punct'],
      tagIdx
    });
    last = am.index + am[0].length;
  }
  if (last < rest.length)
    runs.push({a: restOff + last, b: restOff + rest.length, cls: [], tagIdx});
  cur = restOff + rest.length;
  runs.push({a: cur, b: cur + closeP.length, cls: ['xml-punct'], tagIdx});
}

/**
 * Exact character-preserving syntax highlighter (+ optional error line/column
 * highlight).
 * @param {*} xml
 * @param {*} errSpan
 * @return {*}
 */
function highlightXmlCode(xml, errSpan) {
  const tokenRe = createXmlTokenScanRe();
  const runs = [];
  const tagOrdByIdx = new Map();
  let last = 0;
  let tagIdx = 0;
  let primOrd = 0;
  let m;
  while ((m = tokenRe.exec(xml)) !== null) {
    if (m.index > last) pushXmlTextRuns(runs, xml, last, m.index - last);
    const tok = m[0];
    if (tok.startsWith('<!--')) {
      pushXmlCommentRuns(runs, xml, m.index, tok.length);
    } else {
      const curIdx = tagIdx++;
      if (!tok.startsWith('</')) {
        const tm = /^<([A-Za-z_:][-A-Za-z0-9._:]*)/.exec(tok);
        if (tm && XML_PRIM_TAGS.has(tm[1])) {
          tagOrdByIdx.set(curIdx, primOrd++);
        }
      }
      pushXmlTagRuns(runs, xml, m.index, tok.length, curIdx);
    }
    last = m.index + tok.length;
  }
  if (last < xml.length) pushXmlTextRuns(runs, xml, last, xml.length - last);

  let splitRuns = runs;
  if (errSpan) {
    for (const cut
             of [errSpan.lineStart, errSpan.markStart, errSpan.markEnd,
                 errSpan.lineEnd]) {
      const next = [];
      for (const r of splitRuns) {
        if (r.a < cut && cut < r.b) {
          next.push({a: r.a, b: cut, cls: r.cls, tagIdx: r.tagIdx});
          next.push({a: cut, b: r.b, cls: r.cls, tagIdx: r.tagIdx});
        } else {
          next.push(r);
        }
      }
      splitRuns = next;
    }
  }

  const lineStarts = [0];
  for (let i = 0; i < xml.length; i++) {
    if (xml.charCodeAt(i) === 10) lineStarts.push(i + 1);
  }
  const lineIndexAt = off => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= off)
        lo = mid;
      else
        hi = mid - 1;
    }
    return lo;
  };

  let out = '';
  let inErrLine = false;
  let openTag = null;
  let emittedEmptyErr = false;
  const closeTag = () => {
    if (openTag !== null) {
      out += '</span>';
      openTag = null;
    }
  };
  const closeErrLine = () => {
    if (inErrLine) {
      closeTag();
      out += '</span>';
      inErrLine = false;
    }
  };

  for (const r of splitRuns) {
    if (errSpan && errSpan.lineStart === errSpan.lineEnd && !emittedEmptyErr &&
        r.a >= errSpan.lineStart) {
      closeTag();
      out += '<span class="xml-line is-error-line"></span>';
      emittedEmptyErr = true;
    }
    const wantErrLine = Boolean(
        errSpan && errSpan.lineStart < errSpan.lineEnd &&
        r.a >= errSpan.lineStart && r.b <= errSpan.lineEnd);
    if (inErrLine && !wantErrLine) closeErrLine();
    if (!inErrLine && wantErrLine) {
      closeTag();
      out += '<span class="xml-line is-error-line">';
      inErrLine = true;
    }
    if (r.tagIdx !== openTag) {
      closeTag();
      if (r.tagIdx !== null) {
        const ordAttr = tagOrdByIdx.has(r.tagIdx) ?
            ` data-el-ord="${tagOrdByIdx.get(r.tagIdx)}"` :
            '';
        out += `<span class="xml-el-span" data-tag-idx="${r.tagIdx}"${
            ordAttr} data-line="${lineIndexAt(r.a)}">`;
        openTag = r.tagIdx;
      }
    }
    let chunk = escapeHtml(xml.slice(r.a, r.b));
    const wantMark = Boolean(
        errSpan && errSpan.markStart < errSpan.markEnd &&
        r.a >= errSpan.markStart && r.b <= errSpan.markEnd);
    if (wantMark) chunk = `<span class="xml-err-mark">${chunk}</span>`;
    for (let k = r.cls.length - 1; k >= 0; k--) {
      const needsOff = r.cls[k] === 'xml-ref' || r.cls[k] === 'xml-match-ref' ||
          r.cls[k] === 'xml-val-to' || r.cls[k] === 'xml-range-dash' ||
          r.cls[k] === 'xml-bracket-delim' || r.cls[k] === 'xml-prop-delim' ||
          r.cls[k] === 'xml-prop-tok';
      const offAttr = needsOff ? ` data-char-off="${r.a}"` : '';
      chunk = `<span class="${r.cls[k]}"${offAttr}>${chunk}</span>`;
    }
    out += chunk;
  }
  closeTag();
  closeErrLine();
  if (errSpan && errSpan.lineStart === errSpan.lineEnd && !emittedEmptyErr) {
    out += '<span class="xml-line is-error-line"></span>';
  }
  if (xml.endsWith('\n')) out += ' ';
  return out;
}

function stepClusterEnd(str, pos) {
  if (pos >= str.length) return str.length;
  let i = pos + (str.codePointAt(pos) > 0xFFFF ? 2 : 1);
  while (i < str.length) {
    const cp = str.codePointAt(i);
    if (!Orth.isMark(cp)) break;
    i += cp > 0xFFFF ? 2 : 1;
  }
  return i;
}

function computeLineErrorOffsets(text, line1, col1) {
  const lineStarts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) lineStarts.push(i + 1);
  }
  const totalLines = lineStarts.length;
  const clampedLine = Math.max(1, Math.min(line1 || 1, totalLines));
  const lineStart = lineStarts[clampedLine - 1];
  const rawEnd =
      clampedLine < totalLines ? lineStarts[clampedLine] - 1 : text.length;
  const lineEnd = rawEnd > lineStart && text.charCodeAt(rawEnd - 1) === 13 ?
      rawEnd - 1 :
      rawEnd;
  const lineStr = text.slice(lineStart, lineEnd);

  let u = 0;
  let cpCol = 1;
  const targetCol = Math.max(1, col1 || 1);
  while (cpCol < targetCol && u < lineStr.length) {
    u += lineStr.codePointAt(u) > 0xFFFF ? 2 : 1;
    cpCol++;
  }

  let m0 = u;
  let m1 = u;
  if (u < lineStr.length) {
    const tail = lineStr.slice(u);
    if (u > 0 && (lineStr[u] === '"' || lineStr[u] === '\'') &&
        lineStr[u - 1] === lineStr[u]) {
      m0 = u - 1;
      m1 = u + 1;
    } else if (lineStr[u] === '\\') {
      const escM = /^\\(?:u[0-9A-Fa-f]{0,4}|U[0-9A-Fa-f]{0,8}|.)/u.exec(tail);
      m1 = stepClusterEnd(lineStr, u + (escM ? escM[0].length : 1) - 1);
    } else if (lineStr[u] === '<') {
      const tagM = /^<\/?[A-Za-z_:][-A-Za-z0-9._:]*/.exec(tail);
      m1 = u + (tagM ? tagM[0].length : 1);
    } else if (/^[A-Za-z_]/.test(tail)) {
      const idM = /^[A-Za-z_][-A-Za-z0-9_.:]*/.exec(tail);
      m1 = u + (idM ? idM[0].length : 1);
    } else {
      m1 = stepClusterEnd(lineStr, u);
    }
  } else if (lineStr.trim().length > 0) {
    const trimmedLen = lineStr.replace(/\s+$/, '').length;
    const prev = Math.max(0, trimmedLen - 1);
    m0 = prev > 0 &&
            (lineStr.charCodeAt(prev) >= 0xDC00 &&
             lineStr.charCodeAt(prev) <= 0xDFFF) ?
        prev - 1 :
        prev;
    m1 = trimmedLen;
  }

  return {
    visibleLine: clampedLine,
    visibleCol: cpCol,
    lineStart,
    lineEnd,
    markStart: lineStart + m0,
    markEnd: lineStart + m1,
    caretOff: lineStart + Math.min(u, lineStr.length),
  };
}

function resolveEditorErrorSpan(rulesetId, displayedXml) {
  const comp = state.compiled.get(rulesetId);
  if (!comp || comp.ok) return null;
  const rawErr = (comp.errors && comp.errors[0]) ||
      {line: 1, col: 1, message: 'Compilation failed'};
  const targetId = rawErr.origin || rulesetId;
  const inCurrentBuffer = targetId === rulesetId;
  const targetScript = scriptTagForRuleset(targetId);
  const evalXml =
      inCurrentBuffer ? displayedXml : displayedXmlForEditor(targetId);
  const canonEvalXml = state.showNativeChars ?
      canonicalizeNativeCharsInXml(evalXml, targetScript, targetId) :
      evalXml;
  const selfCanonXml = (!inCurrentBuffer && state.showNativeChars) ?
      canonicalizeNativeCharsInXml(
          displayedXml, scriptTagForRuleset(rulesetId), rulesetId) :
      displayedXml;

  // Re-evaluate across the full `rulesetId` inheritance chain (substituting
  // `canonEvalXml` for `targetId` and `selfCanonXml` for `rulesetId`) so parent
  // errors triggered by child overrides resolve exact wrapped line/col too.
  const chainIds = buildChainIds(rulesetId);
  const orthChain = [];
  let vErr = null;
  for (const cid of chainIds) {
    if (cid === targetId || cid === rulesetId) {
      const srcXml = cid === targetId ? canonEvalXml : selfCanonXml;
      const dp = Orth.parseOrthography(srcXml, {origin: cid});
      if (!dp.orth) {
        vErr = (dp.errors && dp.errors[0]) || rawErr;
        break;
      }
      if (!dp.ok && dp.errors && dp.errors.length > 0 && !vErr) {
        vErr = dp.errors.find(e => e.origin === targetId) || dp.errors[0];
      }
      orthChain.push(dp.orth);
    } else {
      const p = state.parsed.get(cid);
      if (!p || !p.orth) {
        vErr = (p && p.errors && p.errors[0]) || rawErr;
        break;
      }
      orthChain.push(p.orth);
    }
  }
  if (!vErr && orthChain.length === chainIds.length) {
    const rsMeta = state.byId.get(rulesetId);
    const dComp = Orth.compile(orthChain, {
      includeDoNotEmit: isCldrLocaleRuleset(rsMeta),
      locale: rsMeta ?
          ((Orth.inferIsoScriptFromHint &&
            Orth.inferIsoScriptFromHint(rsMeta.lang)) ?
               rsMeta.lang :
               rsMeta.id) :
          rulesetId,
    });
    if (!dComp.ok && dComp.errors && dComp.errors.length > 0) {
      vErr = dComp.errors.find(e => e.origin === targetId) || dComp.errors[0];
    }
  }
  const chosen =
      (vErr && (!vErr.origin || vErr.origin === targetId)) ? vErr : rawErr;
  let dispCol = chosen.col;
  if (state.showNativeChars && chosen.line >= 1) {
    const dispLines = evalXml.split('\n');
    if (chosen.line <= dispLines.length) {
      dispCol = mapCanonicalColToDisplayedCol(
          dispLines[chosen.line - 1], chosen.col, targetScript,
          dispLines.slice(0, chosen.line - 1), targetId);
    }
  }
  const offs = computeLineErrorOffsets(evalXml, chosen.line, dispCol);
  return Object.assign(
      {targetId, message: chosen.message, inCurrentBuffer}, offs);
}

function cleanXmlCommentText(rawComment) {
  return Orth.XmlHelpers.cleanXmlCommentText(rawComment);
}

function parseXmlTagMetaList(xml) {
  return Orth.XmlHelpers.parseXmlTagMetaList(xml);
}

/**
 * Formats up to `maxCount` glyphs from an interval set for concise inspector
 * summaries (e.g. `ॸ ॹ ॺ ॻ ॼ ॽ ॾ ॿ`, truncating larger sets with ` …`).
 * @param {!Array<!Array<number>>} ranges
 * @param {number=} maxCount
 * @param {?string=} scriptTag
 * @return {string}
 */
function formatBriefSetGlyphs(ranges, maxCount = 12, scriptTag = undefined) {
  if (!Array.isArray(ranges) || ranges.length === 0) return '';
  const cps = [];
  let truncated = false;
  for (const [lo, hi] of ranges) {
    for (let cp = lo; cp <= hi; cp++) {
      if (cps.length >= maxCount) {
        truncated = true;
        break;
      }
      cps.push(cp);
    }
    if (truncated) break;
  }
  if (cps.length === 0) return '';
  const tokFn = Orth.shortCharToken || Orth.shortCharName;
  const body = cps.map(cp => {
    if (isInvisibleFormatOrSpaceCp(cp)) return `[${tokFn(cp, scriptTag)}]`;
    return Orth.isMark(cp) ?
        `\u25CC${String.fromCodePoint(cp)}` :
        String.fromCodePoint(cp);
  }).join(' ');
  return truncated ? `${body} …` : body;
}

function buildXmlHoverIndex(rulesetId, displayedXml, evalRulesetId) {
  const effId = evalRulesetId || rulesetId;
  const effScript = scriptTagForRuleset(effId);
  const meta = state.byId.get(rulesetId);
  const fullXml = activeXml(rulesetId);
  const fullTags = parseXmlTagTagAlign(fullXml, displayedXml);
  const origByKey = new Map();
  if (meta && meta.originalXml && meta.originalXml !== fullXml) {
    const anonCounts = new Map();
    for (const t of parseXmlTagMetaList(meta.originalXml)) {
      if (t.attrs.id) {
        origByKey.set(`${t.tag}:${t.attrs.id}`, t);
      } else {
        const n = (anonCounts.get(t.tag) || 0) + 1;
        anonCounts.set(t.tag, n);
        origByKey.set(`${t.tag}#${n}`, t);
      }
    }
  }
  const comp = state.compiled.get(effId) || state.compiled.get(rulesetId);
  const rs = comp && comp.ok ? comp.ruleset : null;
  const liveAnonCounts = new Map();

  return fullTags.map(t => {
    const schema = Object.prototype.hasOwnProperty.call(GLOSSARY, t.tag) ?
        GLOSSARY[t.tag] :
        {
          title: `<${t.tag}>`,
          badge: 'XML Element',
          body: `LDML <${t.tag}> element.`,
          example: '',
        };
    const attrId = t.attrs.id || '';
    let orig = null;
    if (attrId) {
      orig = origByKey.get(`${t.tag}:${attrId}`) || null;
    } else if (origByKey.size > 0) {
      const n = (liveAnonCounts.get(t.tag) || 0) + 1;
      liveAnonCounts.set(t.tag, n);
      orig = origByKey.get(`${t.tag}#${n}`) || null;
    }
    const commentTxt = t.inlineComment || t.ownComment ||
        (orig && (orig.inlineComment || orig.ownComment)) || t.groupComment ||
        (orig && orig.groupComment) || '';

    const intentParts = [];
    if (commentTxt) {
      intentParts.push(
          /[.!?]$/.test(commentTxt) ? commentTxt : `${commentTxt}.`);
    }
    let charsHtml = '';
    if (t.tag === 'char' && attrId) {
      const cp = resolveCharDeclCp(attrId, t.attrs.value, rs);
      if (typeof cp === 'number' && cp >= 0 && cp <= 0x10FFFF) {
        charsHtml = renderSetCharsPreviewHtml([[cp, cp]], effId);
        const ucdName =
            Orth.unicodeCharName ? Orth.unicodeCharName(cp).split('|')[0] : '';
        const g = Orth.isMark(cp) ?
            `\u25CC${String.fromCodePoint(cp)}` :
            (!isInvisibleFormatOrSpaceCp(cp) ? String.fromCodePoint(cp) : '');
        const glyphPart = g ? `${g} ` : '';
        intentParts.push(`Aliases ${attrId} → ${glyphPart}[U+${Orth.hex4(cp)}${
            ucdName ? ' · ' + ucdName : ''}].`);
      }
    } else if (
        (t.tag === 'set' || t.tag === 'charSet') && attrId && rs &&
        rs.classes.has(attrId)) {
      const ranges = rs.classes.get(attrId);
      charsHtml = renderSetCharsPreviewHtml(ranges, effId);
      const count = Orth.setSize ? Orth.setSize(ranges) :
                                   ranges.reduce((s, [a, b]) => s + b - a + 1, 0);
      const effMeta = state.byId.get(effId) || meta;
      const parentComp =
          (effMeta && effMeta.parent && evalRulesetId !== effMeta.parent) ?
          state.compiled.get(effMeta.parent) :
          null;
      const parentRanges = (parentComp && parentComp.ok && parentComp.ruleset &&
                            parentComp.ruleset.classes.has(attrId)) ?
          parentComp.ruleset.classes.get(attrId) :
          null;
      if (parentRanges) {
        const removed = Orth.setDiff(parentRanges, ranges);
        const added = Orth.setDiff(ranges, parentRanges);
        const remCount = Orth.setSize(removed);
        const addCount = Orth.setSize(added);
        const deltas = [];
        if (remCount > 0) {
          const preview = formatBriefSetGlyphs(removed, 12, effScript);
          deltas.push(`subtracts ${numFmt.format(remCount)} char${
              remCount === 1 ? '' : 's'}${preview ? ` (${preview})` : ''}`);
        }
        if (addCount > 0) {
          const preview = formatBriefSetGlyphs(added, 12, effScript);
          deltas.push(`adds ${numFmt.format(addCount)} char${
              addCount === 1 ? '' : 's'}${preview ? ` (${preview})` : ''}`);
        }
        if (deltas.length > 0) {
          intentParts.unshift(
              `Overrides ${displayOrthParent(effMeta)}.${attrId} — ${
                  deltas.join(', ')} (${numFmt.format(count)} char${
                  count === 1 ? '' : 's'} remaining).`);
        } else {
          intentParts.unshift(
              `Overrides ${displayOrthParent(effMeta)}.${attrId} (same ${
                  numFmt.format(count)} char${count === 1 ? '' : 's'}).`);
        }
      } else if (count === 1) {
        const cp = ranges[0][0];
        const tok = (Orth.shortCharToken || Orth.shortCharName)(cp, effScript);
        const g = Orth.isMark(cp) ?
            `◌${String.fromCodePoint(cp)} [${tok}]` :
            (!isInvisibleFormatOrSpaceCp(cp) ?
                 `${String.fromCodePoint(cp)} [${tok}]` :
                 `[${tok}]`);
        intentParts.push(`Resolves to 1 character: ${g}.`);
      } else {
        intentParts.push(`Resolves to ${numFmt.format(count)} characters.`);
      }
    } else if (
        t.tag === 'range' &&
        /^[0-9A-Fa-f]{4,6}$/.test(t.attrs['first-cp'] || '') &&
        /^[0-9A-Fa-f]{4,6}$/.test(t.attrs['last-cp'] || '')) {
      const lo = parseInt(t.attrs['first-cp'], 16);
      const hi = parseInt(t.attrs['last-cp'], 16);
      if (!Number.isNaN(lo) && !Number.isNaN(hi) && lo >= 0 && lo <= hi &&
          hi <= 0x10FFFF && !(lo <= 0xDFFF && hi >= 0xD800)) {
        charsHtml = renderSetCharsPreviewHtml([[lo, hi]], effId);
      }
    } else if (!intentParts.length) {
      if (t.tag === 'orthography') {
        intentParts.push(
            meta ? `${meta.label}${
                       meta.description ? ' — ' + meta.description : ''}` :
                   schema.example);
      } else if (
          (t.tag === 'replace' || t.tag === 'rewrite') && t.attrs.match) {
        const ctx =
            [
              t.attrs.lookbehind ? `after ${t.attrs.lookbehind}` : '',
              t.attrs.lookahead ? `before ${t.attrs.lookahead}` : ''
            ].filter(Boolean)
                .join(' and ');
        const rhs = t.attrs.to ?
            `replaces ${t.attrs.match} with ${t.attrs.to}` :
            `deletes ${t.attrs.match}`;
        intentParts.push(`${rhs}${ctx ? ' (' + ctx + ')' : ''}.`);
      } else if (t.tag === 'keep' && t.attrs.match) {
        const ctx =
            [
              t.attrs.lookbehind ? `after ${t.attrs.lookbehind}` : '',
              t.attrs.lookahead ? `before ${t.attrs.lookahead}` : ''
            ].filter(Boolean)
                .join(' and ');
        intentParts.push(`Shields ${t.attrs.match}${
            ctx ? ' ' + ctx : ''} from subsequent rules in the same locale stage.`);
      } else if (t.tag === 'reject' && t.attrs.match) {
        const ctx =
            [
              t.attrs.lookbehind ? `after ${t.attrs.lookbehind}` : '',
              t.attrs.lookahead ? `before ${t.attrs.lookahead}` : ''
            ].filter(Boolean)
                .join(' and ');
        intentParts.push(`Refuses ${t.attrs.match}${ctx ? ' ' + ctx : ''}.`);
      } else if (t.tag === 'pattern' && t.attrs.match) {
        intentParts.push(`Sequence pattern: ${t.attrs.match}`);
      } else {
        intentParts.push(schema.example);
      }
    }

    return {
      tag: t.tag,
      id: attrId,
      ord: typeof t.ord === 'number' ? t.ord : null,
      title: attrId ? `<${t.tag} id="${attrId}">` : `<${t.tag}>`,
      badge: schema.badge,
      body: schema.body,
      example: intentParts.join(' '),
      charsHtml,
    };
  });
}

function parseXmlTagTagAlign(fullXml, displayedXml) {
  const dispTags = parseXmlTagMetaList(displayedXml);
  if (fullXml === displayedXml) return dispTags;
  const fullTags = parseXmlTagMetaList(fullXml);
  if (fullTags.length === dispTags.length) return fullTags;
  return dispTags;
}

function stripGeneratedComments(code) {
  let keepHeaderCont = false;
  const kept = [];
  for (const line of String(code).split('\n')) {
    const s = line.trim();
    if (!s.startsWith('#')) {
      keepHeaderCont = false;
      kept.push(line);
      continue;
    }
    if (line.startsWith('# ===') || line.startsWith('# <')) {
      keepHeaderCont = true;
      kept.push(line);
    } else if (keepHeaderCont && /^ {4,}# /.test(line)) {
      kept.push(line);
    } else {
      keepHeaderCont = false;
    }
  }
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

function parseEscCpHex(escStr) {
  const m =
      /^(?:\\u([0-9A-Fa-f]{4})|\\U([0-9A-Fa-f]{8})|[Uu]\+([0-9A-Fa-f]{4,6}))$/
          .exec(String(escStr || '').trim());
  if (!m) return null;
  const cp = parseInt(m[1] || m[2] || m[3], 16);
  if (Number.isNaN(cp) || cp < 0 || cp > 0x10FFFF ||
      (cp >= 0xD800 && cp <= 0xDFFF)) {
    return null;
  }
  return Orth.hex4(cp);
}

function escapeCodegenCommentChunk(chunk) {
  const withNames = escapeHtml(chunk).replace(/\[[^\n\]]+\]/g, br => {
    return br.replace(/\b([A-Z][A-Z0-9_]*)\b/g, tok => {
      const cp = resolveHoverNamedCharCp(tok);
      return cp !== null ? `<span class="hl-char-name" data-cp="${
                               Orth.hex4(cp)}">${tok}</span>` :
                           tok;
    });
  });
  return withNames.replace(
      /\\(?:u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8})|\b[Uu]\+[0-9A-Fa-f]{4,6}\b/g,
      esc => {
        const hex = parseEscCpHex(esc);
        return hex ? `<span class="hl-esc" data-cp="${hex}">${esc}</span>` :
                     esc;
      });
}

function wrapCodegenCommentNativeHtml(commentStr) {
  let out = '<span class="hl-comment">';
  let last = 0;
  let m;
  NATIVE_PROSE_RUN_RE.lastIndex = 0;
  while ((m = NATIVE_PROSE_RUN_RE.exec(commentStr)) !== null) {
    if (m.index > last) {
      out += escapeCodegenCommentChunk(commentStr.slice(last, m.index));
    }
    out += `<span class="hl-deva">${escapeHtml(m[0])}</span>`;
    last = m.index + m[0].length;
  }
  if (last < commentStr.length) {
    out += escapeCodegenCommentChunk(commentStr.slice(last));
  }
  out += '</span>';
  return out;
}

/**
 * Single-pass lexical highlighter for ICU 78 Transliterator & Regex rules.
 * @param {*} code
 * @return {*}
 */
function highlightIcuCode(code) {
  const tokRe =
      /(::[A-Za-z0-9_-]+;)|\b(REJECT|ACCEPT)\b(\s+)([A-Za-z_][A-Za-z0-9_]*)|(\$[A-Za-z0-9_]+)|(\\(?:u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8}|[Az]))|(\(\?:|[{}()\[\]])|([>;=|?*+^&-])|([\u0400-\u06FF\u0750-\u08FF\u0900-\u0DFF\u1200-\u137F\u1CD0-\u1CFF\uA8E0-\uA8FF]+)/g;
  return String(code)
      .split('\n')
      .map(line => {
        const trimmed = line.trimStart();
        if (trimmed.startsWith('# ===')) {
          return `<span class="hl-banner">${escapeHtml(line)}</span>`;
        }
        if (trimmed.startsWith('#')) {
          return wrapCodegenCommentNativeHtml(line);
        }
        const commentIdx = line.indexOf(' # ');
        const main = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
        const tail = commentIdx >= 0 ? line.slice(commentIdx) : '';

        let out = '';
        let last = 0;
        let m;
        tokRe.lastIndex = 0;
        while ((m = tokRe.exec(main)) !== null) {
          if (m.index > last) out += escapeHtml(main.slice(last, m.index));
          if (m[1])
            out += `<span class="hl-dir">${escapeHtml(m[1])}</span>`;
          else if (m[2]) {
            out += `<span class="hl-kw">${escapeHtml(m[2])}</span>${
                escapeHtml(
                    m[3])}<span class="hl-lhs">${escapeHtml(m[4])}</span>`;
          } else if (m[5])
            out += `<span class="hl-var">${escapeHtml(m[5])}</span>`;
          else if (m[6]) {
            const hex = parseEscCpHex(m[6]);
            out += `<span class="hl-esc"${hex ? ` data-cp="${hex}"` : ''}>${
                escapeHtml(m[6])}</span>`;
          } else if (m[7])
            out += `<span class="hl-brack">${escapeHtml(m[7])}</span>`;
          else if (m[8])
            out += `<span class="hl-op">${escapeHtml(m[8])}</span>`;
          else if (m[9])
            out += `<span class="hl-deva">${escapeHtml(m[9])}</span>`;
          last = m.index + m[0].length;
        }
        if (last < main.length) out += escapeHtml(main.slice(last));
        if (tail) out += wrapCodegenCommentNativeHtml(tail);
        return out;
      })
      .join('\n');
}

function highlightPythonStringLiteral(strLit) {
  const innerRe =
      /(\\(?:u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8}|["\\nrt]))|(\[[A-Z0-9_]+\])|([\u0400-\u06FF\u0750-\u08FF\u0900-\u0DFF\u1200-\u137F\u1CD0-\u1CFF\uA8E0-\uA8FF]+)/g;
  let out = '<span class="hl-str">';
  let last = 0;
  let m;
  while ((m = innerRe.exec(strLit)) !== null) {
    if (m.index > last) out += escapeHtml(strLit.slice(last, m.index));
    const cls = m[1] ? 'hl-esc' : (m[2] ? 'hl-sym' : 'hl-deva');
    const hex = m[1] ? parseEscCpHex(m[1]) : null;
    out += `<span class="${cls}"${hex ? ` data-cp="${hex}"` : ''}>${
        escapeHtml(m[0])}</span>`;
    last = m.index + m[0].length;
  }
  if (last < strLit.length) out += escapeHtml(strLit.slice(last));
  out += '</span>';
  return out;
}

/**
 * Single-pass lexical highlighter for generated Pynini FST Python grammars.
 * @param {*} code
 * @return {*}
 */
function highlightPyniniCode(code) {
  const pyTokRe =
      /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(#.*$)|\b(from|import|as|lambda|def|return|True|False|None|in|not|and|or)\b|((?:pynini|pynutil|functools|utf8|byte)\.[A-Za-z0-9_]+)|(\.(?:optimize|star|plus|ques|closure)\b)|\b(0x[0-9A-Fa-f]+|\d+)\b|([A-Za-z_][A-Za-z0-9_]*)|([@|+\-=:])|([()\[\],])/g;
  return String(code)
      .split('\n')
      .map(line => {
        const trimmed = line.trimStart();
        if (trimmed.startsWith('# ===')) {
          return `<span class="hl-banner">${escapeHtml(line)}</span>`;
        }
        if (trimmed.startsWith('#')) {
          return wrapCodegenCommentNativeHtml(line);
        }
        const lhsMatch =
            /^([ \t]*)([A-Za-z_][A-Za-z0-9_]*)([ \t]*=(?!=))/.exec(line);
        let prefixHtml = '';
        let scanStart = 0;
        if (lhsMatch) {
          prefixHtml = `${escapeHtml(lhsMatch[1])}<span class="hl-lhs">${
              escapeHtml(lhsMatch[2])}</span><span class="hl-op">${
              escapeHtml(lhsMatch[3])}</span>`;
          scanStart = lhsMatch[0].length;
        }
        const rest = line.slice(scanStart);
        let out = prefixHtml;
        let last = 0;
        let m;
        pyTokRe.lastIndex = 0;
        while ((m = pyTokRe.exec(rest)) !== null) {
          if (m.index > last) out += escapeHtml(rest.slice(last, m.index));
          if (m[1])
            out += highlightPythonStringLiteral(m[1]);
          else if (m[2])
            out += wrapCodegenCommentNativeHtml(m[2]);
          else if (m[3])
            out += `<span class="hl-kw">${escapeHtml(m[3])}</span>`;
          else if (m[4])
            out += `<span class="hl-dir">${escapeHtml(m[4])}</span>`;
          else if (m[5])
            out += `<span class="hl-meth">${escapeHtml(m[5])}</span>`;
          else if (m[6])
            out += `<span class="hl-num">${escapeHtml(m[6])}</span>`;
          else if (m[7])
            out += `<span class="hl-var">${escapeHtml(m[7])}</span>`;
          else if (m[8])
            out += `<span class="hl-op">${escapeHtml(m[8])}</span>`;
          else if (m[9])
            out += `<span class="hl-brack">${escapeHtml(m[9])}</span>`;
          last = m.index + m[0].length;
        }
        if (last < rest.length) out += escapeHtml(rest.slice(last));
        return out;
      })
      .join('\n');
}

function wrapDneEntryCommentHtml(commentStr) {
  const escapeAndWrapNames = chunk =>
      escapeHtml(chunk).replace(/\b([A-Z][A-Z0-9_]*)\b/g, tok => {
        const cp = resolveHoverNamedCharCp(tok);
        return cp !== null ? `<span class="hl-char-name" data-cp="${
                                 Orth.hex4(cp)}">${tok}</span>` :
                             tok;
      });
  let out = '<span class="hl-comment">';
  let last = 0;
  let m;
  NATIVE_PROSE_RUN_RE.lastIndex = 0;
  while ((m = NATIVE_PROSE_RUN_RE.exec(commentStr)) !== null) {
    if (m.index > last) {
      out += escapeAndWrapNames(commentStr.slice(last, m.index));
    }
    out += `<span class="hl-deva">${escapeHtml(m[0])}</span>`;
    last = m.index + m[0].length;
  }
  if (last < commentStr.length) {
    out += escapeAndWrapNames(commentStr.slice(last));
  }
  out += '</span>';
  return out;
}

/**
 * Single-pass lexical highlighter for UCD DoNotEmit.txt entries. With
 * `nativeChars`, displayable code points show as characters, so
 * `092D 094D 200D 093E; 092D` reads `भ ◌् 200D ◌ा; भ`; comments keep their
 * names, as they do in the CLDR view.
 * @param {*} code
 * @param {boolean=} nativeChars
 * @return {*}
 */
function highlightDoNotEmitCode(code, nativeChars) {
  const dneTokRe = /\b([0-9A-Fa-f]{4,6})\b|(;)|([A-Za-z_][A-Za-z0-9_]*)/g;
  return String(code)
      .split('\n')
      .map((line, lineIdx) => {
        const trimmed = line.trimStart();
        if (trimmed.startsWith('# ===')) {
          return `<span class="hl-banner">${escapeHtml(line)}</span>`;
        }
        if (trimmed.startsWith('#')) {
          return wrapCodegenCommentNativeHtml(line);
        }
        const commentIdx = line.indexOf(' # ');
        const main = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
        const tail = commentIdx >= 0 ? line.slice(commentIdx) : '';
        let out = '';
        let last = 0;
        let m;
        dneTokRe.lastIndex = 0;
        while ((m = dneTokRe.exec(main)) !== null) {
          if (m.index > last) out += escapeHtml(main.slice(last, m.index));
          if (m[1]) {
            const cp = parseInt(m[1], 16);
            const validCp = !Number.isNaN(cp) && cp >= 0 && cp <= 0x10FFFF &&
                !(cp >= 0xD800 && cp <= 0xDFFF);
            out += `<span class="hl-esc"${
                validCp ? ` data-cp="${Orth.hex4(cp)}"` : ''}>${
                escapeHtml(
                    nativeChars && validCp ? nativeCharOrToken(cp, m[1]) :
                                             m[1])}</span>`;
          } else if (m[2])
            out += `<span class="hl-op">${escapeHtml(m[2])}</span>`;
          else if (m[3])
            out += `<span class="hl-kw">${escapeHtml(m[3])}</span>`;
          last = m.index + m[0].length;
        }
        if (last < main.length) out += escapeHtml(main.slice(last));
        if (tail) out += wrapDneEntryCommentHtml(tail);
        const seqM =
            /^([0-9A-Fa-f]{4,6}(?:\s+[0-9A-Fa-f]{4,6})*)\s*;/.exec(trimmed);
        if (seqM) {
          const seqKey = seqM[1].trim().replace(/\s+/g, ' ').toUpperCase();
          return `<span class="xml-el-span" data-dne-seq="${
              escapeHtml(seqKey)}" data-line="${lineIdx}">${out}</span>`;
        }
        return out;
      })
      .join('\n');
}

// ===========================================================================
// 4. Rendering: Ruleset List, Live XML Editor & Generated Code Drawer
// ===========================================================================

const GROUP_ORDER =
    ['Proposal', 'References', 'Proposal snippets', 'Loaded from URL'];
const elRulesetList = document.getElementById('ruleset-list');
const elEditorNote = document.getElementById('editor-inheritance-note');
const elShowComments = document.getElementById('toggle-comments');
const elShowNativeChars = document.getElementById('toggle-native-chars');
const elBtnUndoXml = document.getElementById('btn-undo-xml');
const elBtnResetXml = document.getElementById('btn-reset-xml');
const elBtnBackJump = document.getElementById('btn-back-jump');
const elWrapToggleNativeChars =
    document.getElementById('wrap-toggle-native-chars');
const elEditorBody = document.getElementById('editor-body');
const elLineGutter = document.getElementById('line-gutter');
const elLineWrapProbe = document.getElementById('line-wrap-probe');
const elEditorWrap = document.getElementById('xml-editor-wrap');
const elXmlHighlight = document.getElementById('xml-highlight');
const elXmlTextarea = document.getElementById('xml-editor');
const elIssueBox = document.getElementById('issue-box');
const elIssueHead = document.getElementById('issue-head');
const elIssueIcon = document.getElementById('issue-icon');
const elIssueTitle = document.getElementById('issue-title');
const elIssueSummary = document.getElementById('issue-summary');
const elIssueMinimize = document.getElementById('issue-minimize');
const elIssueList = document.getElementById('issue-list');
const issueBoxState = {
  minimized: true,
  lastRulesetId: null,
  lastSeverity: null,
};
const elCodegenPre = document.getElementById('codegen-output');
const elBtnCopy = document.getElementById('btn-copy-code');

function cleanDisplayedXmlForEditor(id) {
  const meta = state.byId.get(id);
  if (!meta) return '';
  const base = state.hideComments ?
      stripXmlComments(meta.originalXml, {keepCommentedElements: true}) :
      meta.originalXml;
  return formatDisplayedOrthographyXml(base, id);
}

function ensureHistoryForRuleset(id, currentVal) {
  if (!state.currentSnap.has(id)) {
    if (isDirty(id) && !state.seededDirtyUndo.has(id)) {
      state.seededDirtyUndo.add(id);
      const cleanVal = cleanDisplayedXmlForEditor(id);
      if (cleanVal && cleanVal !== currentVal) {
        state.undoHistory.push({
          kind: 'edit',
          rulesetId: id,
          before: {
            value: cleanVal,
            selStart: 0,
            selEnd: 0,
            scrollTop: 0,
            hideComments: state.hideComments,
            showNativeChars: state.showNativeChars,
            editedWhileHidden: false,
            backingEdit: undefined,
          },
          after: {
            value: currentVal,
            selStart: 0,
            selEnd: 0,
            scrollTop: 0,
            hideComments: state.hideComments,
            showNativeChars: state.showNativeChars,
            editedWhileHidden: state.editedWhileHidden.has(id),
            backingEdit: Object.prototype.hasOwnProperty.call(state.edits, id) ?
                state.edits[id] :
                undefined,
          },
        });
      }
    }
    state.currentSnap.set(id, {
      value: currentVal,
      selStart: 0,
      selEnd: 0,
      scrollTop: 0,
      hideComments: state.hideComments,
      showNativeChars: state.showNativeChars,
      editedWhileHidden: state.editedWhileHidden.has(id),
      backingEdit: Object.prototype.hasOwnProperty.call(state.edits, id) ?
          state.edits[id] :
          undefined,
      ts: 0,
      kind: 'init',
    });
  }
}

function syncSnapshotToDisplayed(id, nextVal) {
  const snap = state.currentSnap.get(id);
  if (!snap) return;
  snap.value = nextVal;
  snap.selStart = Math.min(snap.selStart || 0, nextVal.length);
  snap.selEnd = Math.min(snap.selEnd || 0, nextVal.length);
  snap.hideComments = state.hideComments;
  snap.showNativeChars = state.showNativeChars;
  snap.editedWhileHidden = state.editedWhileHidden.has(id);
  snap.backingEdit = Object.prototype.hasOwnProperty.call(state.edits, id) ?
      state.edits[id] :
      undefined;
}

function captureEditorLocation() {
  const isXml = state.editorView === 'xml';
  const scrollEl = isXml ? elXmlTextarea : elCodegenPre;
  return {
    selectedId: state.selectedId,
    editorView: state.editorView,
    scrollTop: scrollEl ? scrollEl.scrollTop : 0,
    scrollLeft: scrollEl ? scrollEl.scrollLeft : 0,
    selStart: isXml && elXmlTextarea ? elXmlTextarea.selectionStart : 0,
    selEnd: isXml && elXmlTextarea ? elXmlTextarea.selectionEnd : 0,
    windowScrollY: Math.round(window.scrollY || 0),
  };
}

function locationsDiffer(a, b) {
  if (!a || !b) return false;
  return a.selectedId !== b.selectedId || a.editorView !== b.editorView ||
      Math.abs((a.scrollTop || 0) - (b.scrollTop || 0)) > 2 ||
      Math.abs((a.windowScrollY || 0) - (b.windowScrollY || 0)) > 4 ||
      a.selStart !== b.selStart || a.selEnd !== b.selEnd;
}

function recordEditorJump(beforeLoc, label) {
  if (!beforeLoc) return;
  const afterLoc = captureEditorLocation();
  if (!locationsDiffer(beforeLoc, afterLoc)) return;
  state.navHistory.push({
    label: label || '',
    before: beforeLoc,
    after: afterLoc,
  });
  syncUndoResetButtons();
}

function syncUndoResetButtons() {
  const id = state.selectedId;
  if (elBtnUndoXml) {
    const n = state.undoHistory.length;
    elBtnUndoXml.hidden = n === 0;
    elBtnUndoXml.disabled = n === 0;
    elBtnUndoXml.textContent =
        n > 1 ? `Undo (${numFmt.format(n)})` : 'Undo';
    if (n === 0) {
      elBtnUndoXml.title = 'Undo XML edit (⌘Z / Ctrl+Z)';
    } else {
      const top = state.undoHistory[n - 1];
      const topMeta = state.byId.get(top.rulesetId);
      const topFile = (topMeta && topMeta.file) || `${top.rulesetId}.xml`;
      elBtnUndoXml.title = `Undo edit in ${topFile} (⌘Z / Ctrl+Z)`;
    }
  }
  const dirty = isDirty(id);
  if (elBtnResetXml) {
    elBtnResetXml.hidden = !dirty;
    elBtnResetXml.classList.toggle('is-dirty', dirty);
    elBtnResetXml.disabled = !dirty;
  }
  if (elBtnBackJump) {
    const navCount = state.navHistory.length;
    elBtnBackJump.hidden = navCount === 0;
    if (navCount > 0) {
      const topNav = state.navHistory[navCount - 1];
      const targetId = topNav.before.selectedId;
      const targetMeta = state.byId.get(targetId);
      const targetName = targetMeta ?
          (isCldrLocaleRuleset(targetMeta) ? displayOrthId(targetMeta) :
                                             (targetMeta.label || targetId)) :
          targetId;
      const viewName = topNav.before.editorView === 'xml' ?
          'CLDR' :
          topNav.before.editorView;
      elBtnBackJump.textContent =
          targetId !== id ? `← Back to ${targetName}` : '← Back';
      elBtnBackJump.title =
          `Return to ${targetName} · ${viewName} (Alt+←)`;
    }
  }
}

function renderLineGutter() {
  if (!elLineGutter) return;
  const isXml = state.editorView === 'xml';
  const raw =
      isXml ? elXmlTextarea.value : (elCodegenPre.dataset.rawCode || '');
  const trimmedTrailing =
      (raw.length > 0 && raw.endsWith('\n') && !raw.endsWith('\n\n')) ?
      raw.slice(0, -1) :
      raw;
  const lines = trimmedTrailing.split('\n');
  const errLine = (isXml && state.activeCompileError &&
                   state.activeCompileError.inCurrentBuffer) ?
      state.activeCompileError.visibleLine :
      -1;
  if (errLine > lines.length) {
    while (lines.length < errLine) lines.push('');
  }
  const safeCols = Math.max(20, measureEditorMaxCols() - 6);
  const parts = [];
  for (let i = 0; i < lines.length; i++) {
    const lnStr = lines[i];
    let rowH = 24;
    if (elLineWrapProbe &&
        (lnStr.length > safeCols || /[^\x00-\x7F]/.test(lnStr))) {
      elLineWrapProbe.textContent = lnStr || ' ';
      const measured = elLineWrapProbe.offsetHeight;
      if (measured > 26) {
        rowH = Math.max(24, Math.round(measured / 24) * 24);
      }
    }
    const lnNum = i + 1;
    const errCls = lnNum === errLine ? ' is-error-ln' : '';
    parts.push(`<div class="gutter-ln${errCls}" style="height:${rowH}px">${
        lnNum}</div>`);
  }
  if (isXml && raw.endsWith('\n')) {
    parts.push('<div class="gutter-ln" style="height:24px"></div>');
  }
  if (elLineWrapProbe) elLineWrapProbe.textContent = '';
  elLineGutter.innerHTML = parts.join('');
  elLineGutter.scrollTop =
      isXml ? elXmlTextarea.scrollTop : elCodegenPre.scrollTop;
  syncGutterTraceMarkers();
}

/**
 * Computes unused `<set>` / `<pattern>` declarations for `rulesetId` (including
 * same-file shadowed duplicate declarations, and respecting child-locale usages
 * when viewing a parent ruleset like `und_Deva`).
 * @param {string} rulesetId
 * @return {!Set<string>} Set of `${origin}:${tag}:${id}` keys (plus
 *     `dup:${tagIdx}` for shadowed duplicates).
 */
function computeUnusedDeclKeys(rulesetId) {
  const out = new Set();
  const comp = state.compiled && state.compiled.get ?
      state.compiled.get(rulesetId) :
      null;
  if (!comp || !comp.ok || !comp.ruleset || !Orth.findUnusedDeclarations)
    return out;
  const baseUnused = Orth.findUnusedDeclarations(comp.ruleset).unused;
  const childIds = state.rulesets ?
      state.rulesets.filter(r => r.parent === rulesetId).map(r => r.id) :
      [];
  for (const u of baseUnused) {
    let usedByChild = false;
    if (u.origin === rulesetId && childIds.length > 0) {
      for (const cid of childIds) {
        const cComp = state.compiled.get(cid);
        if (!cComp || !cComp.ok || !cComp.ruleset) continue;
        const cUnused = Orth.findUnusedDeclarations(cComp.ruleset).unusedKeys;
        const stillInChild = cComp.ruleset.names.some(
            r => r.a && r.a.id === u.id && r.tag === u.tag &&
                ((r.src && r.src.label) || '') === rulesetId);
        if (stillInChild && !cUnused.has(`${rulesetId}:${u.tag}:${u.id}`)) {
          usedByChild = true;
          break;
        }
        // Also check if child overrides `u.id` with an actual reference to the
        // inherited `u.id` (`consonant - [...]`), not a complete replacement.
        const overriddenWithSelfRef = cComp.ruleset.names.some(r => {
          if (!(r.a && r.a.id === u.id && r.tag === u.tag && r.prev)) {
            return false;
          }
          const attrKey = (r.tag === 'set' || r.tag === 'char') ? 'value' : 'match';
          return exprReferencesTargetId(attrKey, r.a[attrKey], u.id);
        });
        if (overriddenWithSelfRef) {
          usedByChild = true;
          break;
        }
      }
    }
    if (!usedByChild) {
      out.add(`${u.origin}:${u.tag}:${u.id}`);
    }
  }
  return out;
}

function applyUnusedDeclHighlightsInXml() {
  if (!elXmlHighlight || state.editorView !== 'xml') return;
  const id = state.selectedId;
  const unusedKeys = computeUnusedDeclKeys(id);
  const spans =
      Array.from(elXmlHighlight.querySelectorAll('.xml-el-span[data-tag-idx]'));
  // Track last declaration of `(tag, id)` in the current buffer so earlier
  // same-file duplicates are also marked unused/shadowed.
  const lastByTagId = new Map();
  const parsedSpans = spans.map(sp => {
    const txt = sp.textContent || '';
    const m =
        /^<(char|set|charSet|pattern)\b[\s\S]*?\bid\s*=\s*["']([^"']+)["']/.exec(
            txt);
    if (!m) return null;
    const normTag = m[1] === 'charSet' ? 'set' : m[1];
    const declId = m[2];
    const key = `${normTag}:${declId}`;
    lastByTagId.set(key, sp);
    return {sp, normTag, declId, key};
  });
  for (const item of parsedSpans) {
    if (!item) continue;
    const shadowedSameFile = lastByTagId.get(item.key) !== item.sp;
    const isUnused = shadowedSameFile ||
        unusedKeys.has(`${id}:${item.normTag}:${item.declId}`);
    item.sp.classList.toggle('is-unused-decl', isUnused);
    if (isUnused) {
      item.sp.title = shadowedSameFile ?
          `Shadowed by a later <${item.normTag} id="${
              item.declId}"> in this file` :
          `Unused <${item.normTag} id="${item.declId}">`;
    } else {
      item.sp.removeAttribute('title');
    }
  }
}

function syncXmlHighlight() {
  const val = elXmlTextarea.value;
  const errSpan =
      state.activeCompileError && state.activeCompileError.inCurrentBuffer ?
      state.activeCompileError :
      null;
  elXmlHighlight.innerHTML = `<code>${highlightXmlCode(val, errSpan)}</code>`;
  applyUnusedDeclHighlightsInXml();
  elXmlHighlight.scrollTop = elXmlTextarea.scrollTop;
  elXmlHighlight.scrollLeft = elXmlTextarea.scrollLeft;
  state.xmlHoverTags = buildXmlHoverIndex(state.selectedId, val);
  if (state.editorView === 'xml') {
    renderLineGutter();
  }
}

/**
 * Sets a plain-text diagnostic the way prose is set elsewhere in the app: body
 * text in the serif face; XML fragments, quoted identifiers, and bracketed
 * short names in Inconsolata; and native strings as glyph runs that open the
 * font popover. Example: `<replace> rewrites valid कऩ [KA NNNA]` shows
 * `<replace>` as code, कऩ as a glyph run, and `[KA NNNA]` as a name sequence,
 * and `unknown name 'NO_SUCH_NAME'` shows the name as code without quotes.
 * @param {string} msg
 * @return {string}
 */
function formatIssueMessageHtml(msg) {
  const withCode =
      linkifyDocRefs(escapeHtml(msg))
          .replace(
              /&lt;\/?[A-Za-z!][\s\S]*?&gt;/g, frag => `<code>${frag}</code>`)
          .replace(/(^|[\s(])'([^']+)'(?=$|[\s),.;:])/g, '$1<code>$2</code>');
  return wrapNativeTextHtml(formatBracketedCharNamesHtml(withCode));
}

function setIssueBoxMinimized(minimized) {
  issueBoxState.minimized = Boolean(minimized);
  if (elIssueBox && elIssueBox.classList) {
    if (issueBoxState.minimized) {
      elIssueBox.classList.add('is-minimized');
    } else {
      elIssueBox.classList.remove('is-minimized');
    }
  }
  if (elIssueMinimize) {
    elIssueMinimize.textContent = issueBoxState.minimized ? '▾' : '▴';
    elIssueMinimize.setAttribute(
        'aria-expanded', issueBoxState.minimized ? 'false' : 'true');
    elIssueMinimize.setAttribute(
        'aria-label',
        issueBoxState.minimized ? 'Expand diagnostics' :
                                  'Collapse diagnostics');
    elIssueMinimize.title =
        issueBoxState.minimized ? 'Expand diagnostics' : 'Collapse diagnostics';
  }
}

/**
 * Lists `messages`, one row each, in the non-obscuring bottom diagnostics bar
 * below the code editor, or hides the bar when there are none.
 * @param {string} severity 'error', 'warn', or 'note'
 * @param {!Array<string>} messages
 * @param {string=} tip
 * @param {(!Array<boolean>|boolean)=} jumpable Per-row or bar-wide jumpability.
 */
function showIssueBox(severity, messages, tip, jumpable = false) {
  if (!elIssueBox) return;
  const empty = messages.length === 0;
  const rulesetChanged = state.selectedId !== issueBoxState.lastRulesetId;
  const severityChanged = !empty && severity !== issueBoxState.lastSeverity;
  if (rulesetChanged || severityChanged) {
    issueBoxState.lastRulesetId = state.selectedId;
    if (!empty) issueBoxState.lastSeverity = severity;
    // Notes and warnings start collapsed as a calm 1-line bar (0% code
    // obscured). Single compile errors stay compact on the 1-line bar (click
    // jumps directly); multiple errors expand immediately.
    const defaultMin = severity !== 'error' || messages.length === 1;
    setIssueBoxMinimized(defaultMin);
  }
  if (empty) {
    issueBoxState.lastSeverity = null;
  }
  elIssueBox.hidden = empty;
  const boxJump = jumpable === true;
  elIssueBox.className =
      `issue-box is-${severity}${boxJump ? ' is-jumpable' : ''}${
          issueBoxState.minimized ? ' is-minimized' : ''}`;
  elIssueBox.title = tip || '';
  elIssueIcon.textContent = {error: '✗', warn: '⚠', note: 'ⓘ'}[severity];
  const n = messages.length;
  if (elIssueTitle) {
    const labels = {
      error: n === 1 ? 'Error' : `Errors (${n})`,
      warn: n === 1 ? 'Warning' : `Warnings (${n})`,
      note: n === 1 ? 'Reference note' : `Reference notes (${n})`,
    };
    elIssueTitle.textContent = labels[severity] || `Diagnostics (${n})`;
  }
  if (elIssueSummary) {
    if (empty) {
      elIssueSummary.innerHTML = '';
    } else if (severity === 'error' && n === 1) {
      const jumpHint = boxJump ? ' · Jump →' : '';
      elIssueSummary.innerHTML =
          `${formatIssueMessageHtml(messages[0])}${escapeHtml(jumpHint)}`;
    } else {
      const firstPlain = messages[0].replace(/^Reference behavior:\s*/i, '');
      const moreSuffix = n > 1 ? ` (+${n - 1} more)` : '';
      elIssueSummary.innerHTML =
          `${formatIssueMessageHtml(firstPlain)}${escapeHtml(moreSuffix)}`;
    }
  }
  elIssueList.innerHTML =
      messages
          .map((msg, i) => {
            const rowJump = Array.isArray(jumpable) && Boolean(jumpable[i]);
            const rowTip = rowJump ? ' title="Click to jump to this rule"' : '';
            return `<div class="issue-row${
                rowJump ? ' is-jumpable' : ''}" data-issue-idx="${i}"${
                rowTip}>${formatIssueMessageHtml(msg)}</div>`;
          })
          .join('');
}

/**
 * Renders UCD DoNotEmit.txt entries into #codegen-output. With "Native chars"
 * on, Copy and the line gutter follow the text as shown.
 * @param {string} dneText
 */
function renderDoNotEmitView(dneText) {
  elCodegenPre.innerHTML =
      `<code>${highlightDoNotEmitCode(dneText, state.showNativeChars)}</code>`;
  elCodegenPre.dataset.rawCode =
      state.showNativeChars ? elCodegenPre.textContent : dneText;
}

function syncEditorViewMode() {
  const curMeta =
      state.byId && state.byId.get ? state.byId.get(state.selectedId) : null;
  const hasDne = !curMeta || !curMeta.system || curMeta.system === 'CLDR' ||
      curMeta.system === 'Loaded';
  const elPreWrap = document && document.getElementById ?
      document.getElementById('seg-pre-wrap') :
      null;
  const elPrePlus = document && document.getElementById ?
      document.getElementById('seg-pre-plus') :
      null;
  if (elPreWrap) elPreWrap.hidden = !hasDne;
  if (elPrePlus) elPrePlus.hidden = !hasDne;
  if (state.editorView === 'donotemit' && !hasDne) {
    state.editorView = 'xml';
    syncTargetQueryParam('xml');
  }
  const isReadonly = state.editorView !== 'xml';
  if (elShowNativeChars) {
    // ICU, Pynini, and LGR output spells characters as its own syntax requires;
    // hide Native chars on those views instead of leaving a disabled pill.
    const applies =
        state.editorView === 'xml' || state.editorView === 'donotemit';
    elShowNativeChars.disabled = !applies;
    if (elWrapToggleNativeChars) {
      elWrapToggleNativeChars.hidden = !applies;
    } else if (elShowNativeChars.parentElement) {
      elShowNativeChars.parentElement.hidden = !applies;
    }
  }
  elEditorWrap.classList.toggle('is-codegen', isReadonly);
  if (elEditorBody) {
    elEditorBody.classList.toggle('is-readonly', isReadonly);
  }
  if (typeof elXmlTextarea !== 'undefined' && elXmlTextarea) {
    elXmlTextarea.readOnly =
        isReadonly || (state.rulesets && state.rulesets.length === 0);
  }
  elCodegenPre.setAttribute('aria-hidden', String(!isReadonly));
  for (const b of document.querySelectorAll('.seg-tab[data-view]')) {
    const active = b.dataset.view === state.editorView;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', String(active));
  }
  hideTooltip();
}

function splitDocRefFromLabel(rawLabel) {
  const label = String(rawLabel || '');
  const m =
      /\s*(\((?:Slide\s+\d+|§\s*[\d.]+[A-Za-z0-9.]*|Section\s+[\d.]+[A-Za-z0-9.]*)\))\s*$/
          .exec(label);
  if (m) {
    return {
      mainLabel: label.slice(0, m.index),
      docRef: m[1],
    };
  }
  return {mainLabel: label, docRef: ''};
}

function syncDefaultColsButton() {
  const elBtnDef = document.getElementById('btn-default-cols');
  if (!elBtnDef) return;
  const defList = DEFAULT_CHECKED_IDS.filter(id => state.byId.has(id));
  const isDefault = state.checkedIds.size === defList.length &&
      defList.every(id => state.checkedIds.has(id));
  elBtnDef.classList.toggle('is-inert', isDefault);
  elBtnDef.disabled = isDefault;
  elBtnDef.setAttribute('aria-hidden', String(isDefault));
}

function renderRulesetList() {
  const grouped = new Map();
  for (const g of GROUP_ORDER) grouped.set(g, []);
  for (const meta of state.rulesets) {
    if (!grouped.has(meta.group)) grouped.set(meta.group, []);
    grouped.get(meta.group).push(meta);
  }

  let html = '';
  for (const [groupName, list] of grouped.entries()) {
    if (!list.length) continue;
    html += `<div class="ruleset-group"><h3 class="ruleset-group-title">${
        escapeHtml(groupName)}</h3>`;
    const seenParentInGroup = new Set();
    for (const meta of list) {
      const selected = meta.id === state.selectedId;
      const checked = state.checkedIds.has(meta.id);
      const dirty = isDirty(meta.id);
      const parentIsAbove = Boolean(
          meta.parent && seenParentInGroup.has(meta.parent));
      seenParentInGroup.add(meta.id);
      const parentDisp = displayOrthParent(meta);
      const inhBadge = (parentDisp && !parentIsAbove) ?
          `<span class="inherits-badge">inherits ${
              escapeHtml(parentDisp)}</span>` :
          '';
      const naTag = columnAppliesToProfile(meta.id, state.profile) ?
          '' :
          `<span class="profile-na-tag" title="No rules for the ${
              escapeHtml(
                  state
                      .profile)} profile, so this column is left out of the test strings table">no ${
              escapeHtml(state.profile)} rules</span>`;
      const dispLabel = rulesetListingLabel(meta);
      const {mainLabel, docRef} = splitDocRefFromLabel(dispLabel);
      const docRefLink = docRef ?
          `<span class="ruleset-doc-ref">${
              linkifyDocRefs(escapeHtml(docRef))}</span>` :
          '';
      const rowCls = [
        'ruleset-item',
        selected ? 'is-selected' : '',
        parentIsAbove ? 'is-child-row' : '',
      ].filter(Boolean).join(' ');
      html += `
        <div class="${rowCls}"
             data-ruleset-id="${escapeHtml(meta.id)}"
             title="${escapeHtml(meta.description || '')}">
          <input type="checkbox" class="ruleset-check" data-check-id="${
          escapeHtml(meta.id)}"
                 ${checked ? 'checked' : ''} aria-label="Include ${
          escapeHtml(dispLabel)} in test strings table">
          <div class="ruleset-main">
            <div class="ruleset-top-line">
              <button type="button" class="ruleset-label"${selected ? ' aria-current="true"' : ''}>${
          wrapNativeTextHtml(escapeHtml(mainLabel))}</button>
              ${docRefLink}
              ${inhBadge}
              ${naTag}
            </div>
          </div>
          <span class="edited-dot${
          dirty ? ' is-visible' : ''}" title="Modified in local editor"></span>
        </div>`;
    }
    html += '</div>';
  }
  elRulesetList.innerHTML = html;
  syncDefaultColsButton();
}

function renderEditorPanel(syncTextareaValue) {
  const meta = state.byId.get(state.selectedId);
  if (!meta) return;
  closeAutocompleteMenu();
  if (elShowComments) elShowComments.checked = !state.hideComments;
  if (elShowNativeChars) {
    elShowNativeChars.checked = Boolean(state.showNativeChars);
  }
  syncEditorViewMode();

  if (syncTextareaValue) {
    const nextVal = displayedXmlForEditor(meta.id);
    elXmlTextarea.value = nextVal;
    elXmlTextarea.scrollTop = 0;
    elXmlTextarea.scrollLeft = 0;
    ensureHistoryForRuleset(meta.id, nextVal);
    syncSnapshotToDisplayed(meta.id, nextVal);
  }
  syncUndoResetButtons();
  renderCompileStatusAndCodegen();
  syncXmlHighlight();
}

let closeAutocompleteMenu = () => {};
let proverJobSeq = 0;
let proverTimerId = null;
const proverAnalysisCache = new Map();

/**
 * Pinpoints a single child `<definitions>` override whose removal stops
 * `childId` from admitting `counterexample`, so clicking the finding jumps
 * directly to the offending `<char>`, `<set>`, or `<pattern>`.
 * @param {string} childId
 * @param {string} counterexample
 * @return {?{id: string, tag: string}}
 */
function findSubsetWideningOverride(childId, counterexample) {
  const childParsed = state.parsed.get(childId);
  const childMeta = state.byId.get(childId);
  if (!childParsed || !childParsed.orth || !childMeta) return null;
  const chainIds = buildChainIds(childId);
  if (chainIds.length < 2) return null;
  const ancestorOrths = [];
  const inheritedIds = new Set();
  for (const aid of chainIds.slice(0, -1)) {
    const ap = state.parsed.get(aid);
    if (!ap || !ap.orth) return null;
    ancestorOrths.push(ap.orth);
    for (const n of (ap.orth.names || [])) {
      if (n.a && n.a.id) inheritedIds.add(n.a.id);
    }
  }
  const childNames = childParsed.orth.names || [];
  const loc = (Orth.inferIsoScriptFromHint &&
               Orth.inferIsoScriptFromHint(childMeta.lang)) ?
      childMeta.lang :
      childId;
  for (const rec of childNames) {
    const recId = rec && rec.a && rec.a.id;
    if (!recId || !inheritedIds.has(recId)) continue;
    const trimmedChild = Object.assign({}, childParsed.orth, {
      names: childNames.filter(n => n !== rec),
    });
    try {
      const c = Orth.compile(ancestorOrths.concat([trimmedChild]), {
        includeDoNotEmit: isCldrLocaleRuleset(childMeta),
        locale: loc,
      });
      if (c.ok && c.ruleset &&
          !Orth.checkWellFormed(c.ruleset, counterexample).valid) {
        return {id: recId, tag: rec.tag};
      }
    } catch (_) { /* ignore if removal breaks a sibling reference */
    }
  }
  return null;
}

/**
 * Checks whether `L(childRs) ⊆ L(parentRs)` under `<validation>`, appending any
 * counterexample, budget warning, or prover error to `issues`.
 * @param {string} parentId
 * @param {string} childId
 * @param {!Object} parentRs
 * @param {!Object} childRs
 * @param {boolean} viewingParent
 * @param {function(string): string} fmtNames
 * @param {!Array<!Object>} issues
 */
function checkValidationSubsetPair(
    parentId, childId, parentRs, childRs, viewingParent, fmtNames, issues) {
  try {
    const subsetResult = Orth.checkSubset(parentRs, childRs, 'validation');
    if (!subsetResult.isSubset) {
      const cx = subsetResult.counterexample || '';
      const cxNames = fmtNames(cx);
      const culprit = findSubsetWideningOverride(childId, cx);
      const viaDesc =
          culprit ? ` via <${culprit.tag} id="${culprit.id}">` : '';
      const childDisp = displayOrthId(childId);
      const parentDisp = displayOrthId(parentId);
      const subject = viewingParent ? `child ${childDisp} admits` : 'admits';
      issues.unshift({
        severity: 'error',
        message: `Validation child-subset invariant violated (L(${
            childDisp}) ⊈ L(${parentDisp})): ${subject} ${cx} [${cxNames}]${
            viaDesc} (§6.3)`,
        jumpId: culprit ? culprit.id : null,
        jumpOrd: null,
        jumpOrigin: childId,
        jumpTag: culprit ? culprit.tag : null,
        jumpIsDecl: Boolean(culprit),
      });
    } else if (subsetResult.proven === false) {
      const childDisp = displayOrthId(childId);
      const parentDisp = displayOrthId(parentId);
      issues.push({
        severity: 'warn',
        message: `Subset check L(${childDisp}) ⊆ L(${
            parentDisp}) inconclusive (state budget reached; no counterexample found)`,
        jumpId: null,
        jumpOrd: null,
        jumpOrigin: childId,
        jumpTag: null,
      });
    }
  } catch (err) {
    const childDisp = displayOrthId(childId);
    const parentDisp = displayOrthId(parentId);
    issues.push({
      severity: 'warn',
      message: `Subset prover error (L(${childDisp}) ⊆ L(${parentDisp})): ${
          String((err && err.message) || err)}`,
      jumpId: null,
      jumpOrd: null,
      jumpOrigin: childId,
      jumpTag: null,
    });
  }
}

function renderCompileStatusAndCodegen(opts) {
  const isTyping = Boolean(opts && opts.isTyping);
  const id = state.selectedId;
  const meta = state.byId.get(id);
  // If no rulesets are loaded (e.g. index.json failed), the issue box may
  // already show a load-failure message; do not overwrite it.
  if (!meta) return;
  const comp = state.compiled.get(id);
  const chain = buildChainIds(id);
  // Inheritance chains are CLDR locale files (und_Deva → hi_Deva); a standalone
  // reference or snippet is named by system and language (Akshar · Hindi)
  // rather than by a locale-like id.
  let scopeHtml;
  if (chain.length > 1) {
    scopeHtml =
        chain.map(c => `<code>${escapeHtml(displayOrthId(c))}</code>`)
            .join(' → ');
  } else if (isCldrLocaleRuleset(meta)) {
    scopeHtml = `<code>${escapeHtml(displayOrthId(meta))}</code>`;
  } else {
    scopeHtml = escapeHtml(rulesetDisplayName(meta) || id);
  }

  const dneLocale = meta ? (meta.lang || meta.id) : id;
  const dneOut = state.editorView === 'donotemit' ?
      Orth.toDoNotEmit(
          comp && comp.ok ? comp.ruleset : null,
          {locale: dneLocale, hideComments: state.hideComments}) :
      null;
  const derivedScopeHtml =
      (comp && comp.ok && comp.ruleset && comp.ruleset.doNotEmit) ?
      `<code>DoNotEmit</code> + ${scopeHtml}` :
      scopeHtml;

  const pinUnicodeVer =
      (comp && comp.ok && comp.ruleset && comp.ruleset.unicodeVersion) ?
      comp.ruleset.unicodeVersion :
      '';
  const verBadge =
      pinUnicodeVer ? ` · Unicode ${escapeHtml(pinUnicodeVer)}` : '';

  if (state.editorView === 'donotemit' && dneOut) {
    elEditorNote.innerHTML = linkifyDocRefs(`UCD <code>DoNotEmit.txt</code>${
        verBadge} · ${
        escapeHtml(
            dneOut.scriptName)} (${numFmt.format(dneOut.entryCount)} sequence${
        dneOut.entryCount === 1 ?
            '' :
            's'}) · Applied before &amp; after normalization blocks (§2.2, §5)`);
  } else if (state.editorView === 'xml' && meta) {
    const fileHtml = `<code>${
        escapeHtml(meta.file || `${meta.lang || meta.id}.xml`)}</code>`;
    const parentDisp = displayOrthParent(meta);
    if (parentDisp) {
      elEditorNote.innerHTML = `${fileHtml} · Inherits <code>${
          escapeHtml(parentDisp)}</code>${verBadge}`;
    } else if (!isCldrLocaleRuleset(meta)) {
      const kind = meta.group === 'References' ?
          'Reference ruleset' :
          (meta.group === 'Proposal snippets' ? 'Proposal snippet' :
                                                meta.group);
      elEditorNote.innerHTML = `${fileHtml} · ${
          wrapNativeTextHtml(
              linkifyDocRefs(escapeHtml(meta.label)))} · ${escapeHtml(kind)}`;
    } else {
      const children =
          state.rulesets.filter(r => r.parent === meta.id)
              .map(r => `<code>${escapeHtml(displayOrthId(r))}</code>`);
      elEditorNote.innerHTML = children.length ?
          `${fileHtml} · Parent of ${children.join(', ')}${verBadge}` :
          `${fileHtml} · ${
              wrapNativeTextHtml(
                  linkifyDocRefs(escapeHtml(rulesetListingLabel(meta))))}${
              verBadge}`;
    }
  } else if (state.editorView === 'lgr') {
    elEditorNote.innerHTML = `${derivedScopeHtml} · RFC 7940 LGR XML`;
  } else if (state.editorView === 'pynini') {
    elEditorNote.innerHTML = `${derivedScopeHtml} · Pynini FST`;
  } else {
    elEditorNote.innerHTML = `${derivedScopeHtml} · ICU 78 rules`;
  }

  if (!comp || !comp.ok) {
    proverJobSeq++;
    if (proverTimerId) {
      clearTimeout(proverTimerId);
      proverTimerId = null;
    }
    const errInfo = resolveEditorErrorSpan(id, elXmlTextarea.value);
    state.activeCompileError = errInfo;
    const originPrefix =
        errInfo && errInfo.targetId !== id ? `[${errInfo.targetId}] ` : '';
    const vLine = errInfo ? errInfo.visibleLine : 1;
    const vCol = errInfo ? errInfo.visibleCol : 1;
    const vMsg = errInfo ? errInfo.message : 'Compilation failed';
    const errText = `${originPrefix}Line ${vLine}, Col ${vCol}: ${vMsg}`;
    showIssueBox(
        'error', [errText],
        'Click to jump to error line and column in CLDR editor', true);
    if (state.editorView === 'donotemit' && dneOut) {
      renderDoNotEmitView(dneOut.text);
    } else {
      const tgtLabel = state.editorView === 'pynini' ?
          'Pynini FST code' :
          (state.editorView === 'lgr' ? 'RFC 7940 LGR XML' : 'ICU 78 rules');
      const errFallback =
          `# Fix the syntax error in the CLDR view to regenerate ${
              tgtLabel}.\n# ${errText}`;
      elCodegenPre.dataset.rawCode = errFallback;
      elCodegenPre.innerHTML = `<code><span class="hl-comment">${
          escapeHtml(errFallback)}</span></code>`;
    }
    renderLineGutter();
    return;
  }

  state.activeCompileError = null;

  const rs = comp.ruleset;

  // Lists every static finding; a row that names a rule jumps to it on click.
  const showStaticIssues = list => {
    state.activeStaticIssues = list;
    const rowJumps = list.map(
        x => Boolean(x.jumpId || typeof x.jumpOrd === 'number'));
    showIssueBox(
        ['error', 'warn', 'note'].find(
            sev => list.some(x => x.severity === sev)) ||
            'note',
        list.map(x => x.message), '', rowJumps);
  };

  const chainXmlSig = buildChainIds(id)
      .map(cid => `${cid}:${stripXmlCommentsAndPis(activeXml(cid))}`)
      .join('|');
  const directChildren = state.rulesets.filter(r => r.parent === id);
  const childXmlSig = directChildren.map(c => `${c.id}:${stripXmlCommentsAndPis(activeXml(c.id))}`).join('|');
  const incDne = isCldrLocaleRuleset(meta);
  const cacheKey = `${id}|${chainXmlSig}|${childXmlSig}|${Boolean(incDne)}`;

  if (proverAnalysisCache.has(cacheKey)) {
    if (proverTimerId) {
      clearTimeout(proverTimerId);
      proverTimerId = null;
    }
    const cached = proverAnalysisCache.get(cacheKey);
    showStaticIssues(cached.issues);
  } else {
    showStaticIssues([]);
    if (proverTimerId) {
      clearTimeout(proverTimerId);
      proverTimerId = null;
    }
    const mySeq = ++proverJobSeq;
    const delay = isTyping ? 150 : 0;
    proverTimerId = setTimeout(() => {
      proverTimerId = null;
      if (mySeq !== proverJobSeq || state.activeCompileError) return;
      const issues = [];
      const deadAnalysis = Orth.analyzeDeadRules(rs);
      for (const w of deadAnalysis.warnings) {
        issues.push({
          severity: 'warn',
          message: w.message,
          jumpId: w.id || null,
          jumpOrd: typeof w.ord === 'number' ? w.ord : null,
          jumpOrigin: w.origin || id,
          jumpTag: w.tag || null,
        });
      }
      // Reference conversions (Nisaba, BIS AKSHAR, ICANN LGR-5) mirror systems
      // that never promised CLDR's publication invariants (§6.3): Nisaba's
      // acceptor, for one, admits क + न + ◌़ [KA NA NUKTA] although its own
      // visual pass rewrites that to कऩ [KA NNNA]. Where a reference breaks
      // an invariant, that is a fact about the reference: a neutral note, not
      // an error in the bundled file.
      const isReference = Boolean(meta && meta.group === 'References');
      const fmtNames = s =>
          (Orth.formatShortCharTokens ||
           Orth.formatShortCharNames)(s, scriptTagForRuleset(id));
      const nonIdemByPasses = new Map();
      for (const prof of ['visual', 'reading', 'matching', 'skeleton']) {
        if (Orth.profileApplies(rs, prof)) {
          const fuzzResult = Orth.fuzzIdempotence(rs, prof, 100);
          const hardFailures =
              (fuzzResult && Array.isArray(fuzzResult.failures)) ?
              fuzzResult.failures :
              [];
          if (hardFailures.length > 0) {
            const f0 = hardFailures[0];
            const fmtSeq = s => `[${fmtNames(s)}]`;
            const passes = `${fmtSeq(f0.input)} → ${fmtSeq(f0.firstPass)} → ${
                fmtSeq(f0.secondPass)}`;
            if (!nonIdemByPasses.has(passes)) nonIdemByPasses.set(passes, []);
            nonIdemByPasses.get(passes).push(prof);
          }
        }
      }
      for (const [passes, profs] of nonIdemByPasses.entries()) {
        const profList = profs.join(', ');
        const plural = profs.length > 1;
        issues.push({
          severity: isReference ? 'note' : 'error',
          message: isReference ?
              `Reference behavior: ${
                  plural ? `${profList} passes are` :
                           `the ${profList} pass is`} not idempotent on ${
                  passes}; a CLDR ruleset must be (§6.3)` :
              `Non-idempotent ${profList} ${
                  plural ? 'passes' : 'pass'} on ${passes}`,
          jumpId: null,
          jumpOrd: null,
          jumpOrigin: id,
          jumpTag: null,
        });
      }
      if (meta && meta.parent) {
        const parentComp = state.compiled.get(meta.parent);
        if (parentComp && parentComp.ok) {
          checkValidationSubsetPair(
              meta.parent, id, parentComp.ruleset, rs, false, fmtNames, issues);
        }
      }
      for (const childMeta of directChildren) {
        const childComp = state.compiled.get(childMeta.id);
        if (childComp && childComp.ok) {
          checkValidationSubsetPair(
              id, childMeta.id, rs, childComp.ruleset, true, fmtNames, issues);
        }
      }
      const hasVisualRules = rs.vn.length > 0 ||
          Boolean(rs.doNotEmit && rs.doNotEmit.entryCount > 0);
      const hasWfBlock =
          rs.wf.length > 0 || Boolean(rs.declaredBlocks && rs.declaredBlocks.wf);
      if (hasWfBlock && hasVisualRules && Orth.checkVisualStability) {
        try {
          const stab = Orth.checkVisualStability(rs);
          if (!stab.stable) {
            const cx = stab.counterexample || '';
            const aft = stab.after || '';
            const viaDesc = stab.ruleId ?
                ` via ${stab.ruleId}` :
                (stab.ruleLine ? ` via <replace> (line ${stab.ruleLine})` : '');
            const rewrite = `${cx} [${fmtNames(cx)}] → ${aft} [${
                fmtNames(aft)}]${viaDesc}`;
            issues.unshift({
              severity: isReference ? 'note' : 'error',
              message: isReference ?
                  `Reference behavior: the visual pass rewrites valid ${
                      rewrite}; a CLDR ruleset must leave valid text ` +
                      'unchanged (§6.3)' :
                  `Visual stability violated on valid ${rewrite}`,
              jumpId: stab.ruleId && stab.ruleId !== 'DoNotEmit.txt' ?
                  stab.ruleId :
                  null,
              jumpOrd: typeof stab.ruleOrd === 'number' ? stab.ruleOrd : null,
              jumpOrigin: stab.ruleOrigin || id,
              jumpTag: 'replace',
            });
          } else if (stab.proven === false && !stab.vacuous) {
            const reason = 'prover budget or cancelling rewrite reached';
            issues.push({
              severity: isReference ? 'note' : 'warn',
              message: `Visual stability check inconclusive (${
                  reason}; no counterexample found)`,
              jumpId: null,
              jumpOrd: null,
              jumpOrigin: id,
              jumpTag: null,
            });
          }
        } catch (err) {
          issues.push({
            severity: 'warn',
            message: `Visual stability prover error: ${
                String((err && err.message) || err)}`,
            jumpId: null,
            jumpOrd: null,
            jumpOrigin: id,
            jumpTag: null,
          });
        }
      }
      proverAnalysisCache.set(cacheKey, { issues: issues.slice() });
      showStaticIssues(issues);
    }, delay);
  }

  const targetKind = state.editorView;
  if (targetKind === 'xml') {
    renderLineGutter();
    return;
  }
  const maxCols = measureEditorMaxCols();
  try {
    if (targetKind === 'donotemit' && dneOut) {
      renderDoNotEmitView(dneOut.text);
    } else if (targetKind === 'lgr') {
      const lgrLabel = isCldrLocaleRuleset(meta) ?
          (meta.lang || id) :
          (rulesetDisplayName(meta) || id);
      const rawLgr = Orth.toLGR(rs, {locale: lgrLabel, maxCols});
      const displayLgr = state.hideComments ? stripXmlComments(rawLgr) : rawLgr;
      elCodegenPre.dataset.rawCode = displayLgr;
      elCodegenPre.innerHTML =
          `<code>${highlightXmlCode(displayLgr, null)}</code>`;
    } else if (targetKind === 'pynini') {
      const rawPy = Orth.toPynini(rs, {maxCols});
      const displayPy =
          state.hideComments ? stripGeneratedComments(rawPy) : rawPy;
      elCodegenPre.dataset.rawCode = displayPy;
      elCodegenPre.innerHTML = `<code>${highlightPyniniCode(displayPy)}</code>`;
    } else {
      const rawIcu = Orth.toICU(rs, {maxCols});
      const displayIcu =
          state.hideComments ? stripGeneratedComments(rawIcu) : rawIcu;
      elCodegenPre.dataset.rawCode = displayIcu;
      elCodegenPre.innerHTML = `<code>${highlightIcuCode(displayIcu)}</code>`;
    }
  } catch (err) {
    proverJobSeq++;
    if (proverTimerId) {
      clearTimeout(proverTimerId);
      proverTimerId = null;
    }
    const errMsg = (err && err.message) ? err.message : String(err);
    state.activeStaticIssues = [];
    showIssueBox('error', [`Target lowering error: ${errMsg}`]);
    const fallback = `# Target lowering error (${targetKind}):\n# ${errMsg}`;
    elCodegenPre.dataset.rawCode = fallback;
    elCodegenPre.innerHTML =
        `<code><span class="hl-comment">${escapeHtml(fallback)}</span></code>`;
  }
  renderLineGutter();
}

// ===========================================================================
// 5. Cross-Ruleset Comparison Table, Comment-Example Extraction & Column Sort
// ===========================================================================

const elWorkbenchGrid = document.querySelector('.workbench-grid');
const elWorkbenchResizer = document.getElementById('workbench-resizer');
const elCompThead = document.getElementById('comparison-thead');
const elCompTbody = document.getElementById('comparison-tbody');
const elCatFilter = document.getElementById('category-filter');
const elSrcFilter = document.getElementById('source-filter');

// Per-compiled-ruleset evaluation cache:
// WeakMap<CompiledRuleset, Map<profile, Map<text, cellResult>>>.
// Invalidates automatically whenever a ruleset is recompiled.
const evalCellCache = new WeakMap();

function evaluateCell(rulesetId, text, profile) {
  const comp = state.compiled.get(rulesetId);
  if (!comp || !comp.ok) {
    return {kind: 'error', applicable: false, sig: '__err__'};
  }
  const rs = comp.ruleset;
  const prof = Orth.canonicalProfile ? Orth.canonicalProfile(profile) : profile;
  let byProf = evalCellCache.get(rs);
  if (!byProf) {
    byProf = new Map();
    evalCellCache.set(rs, byProf);
  }
  let byText = byProf.get(prof);
  if (!byText) {
    byText = new Map();
    byProf.set(prof, byText);
  }
  const cached = byText.get(text);
  if (cached) return cached;

  let res;
  if (prof === 'validation') {
    const wf = Orth.checkWellFormed(rs, text);
    if (!wf.applicable) {
      res = {kind: 'na', applicable: false, sig: '__na__'};
    } else {
      res = {
        kind: 'wf',
        applicable: true,
        valid: wf.valid,
        rejects: wf.rejects,
        accepts: wf.accepts,
        sig: wf.valid ? 'VALID' : 'REFUSED',
      };
    }
  } else {
    const nm = Orth.normalize(rs, text, profile);
    if (!nm.applicable) {
      res = {kind: 'na', applicable: false, sig: '__na__'};
    } else {
      res = {
        kind: 'norm',
        applicable: true,
        output: nm.output,
        changed: nm.output !== text,
        fired: nm.fired,
        sig: 'OUT:' + nm.output,
      };
    }
  }
  byText.set(text, res);
  return res;
}

function renderCellHtml(cell, colId) {
  const traceAttr = colId && cell.applicable ?
      ` data-col-id="${
          escapeHtml(
              colId)}" title="Click cell for trace · Click output string or character name to inspect"` :
      '';
  const clsList = [
    'col-ruleset',
    colId && cell.applicable ? 'cell-traceable' : '',
  ].filter(Boolean).join(' ');
  const cls = clsList ? ` class="${clsList}"` : '';
  if (cell.kind === 'error') {
    return `<td${
        cls}><span class="verdict-refused">XML compile error</span></td>`;
  }
  if (cell.kind === 'na') {
    return `<td${cls}><span class="verdict-na">n/a</span></td>`;
  }
  if (cell.kind === 'wf') {
    if (cell.valid) {
      return `<td${cls}${
          traceAttr}><span class="verdict-valid">✓ Valid</span></td>`;
    }
    const reasons = cell.rejects.length > 0 ? cell.rejects : cell.accepts;
    const isAcceptFail = cell.rejects.length === 0;
    const seenReasons = new Set();
    const itemsHtml = [];
    for (const r of reasons) {
      if (r.id) {
        const key = `id:${r.id}`;
        if (seenReasons.has(key)) continue;
        seenReasons.add(key);
        itemsHtml.push(
            `<li><span class="wf-reason-id">${escapeHtml(r.id)}</span></li>`);
      } else if (!isAcceptFail && r.match) {
        const fullExpr = [
          r.lookbehind ? `${r.lookbehind} { ` : '',
          r.match,
          r.lookahead ? ` } ${r.lookahead}` : '',
        ].join('').replace(/\s+/g, ' ').trim();
        const shortExpr = compactTraceExpr(r.match, 22);
        const key = `expr:${fullExpr}`;
        if (seenReasons.has(key)) continue;
        seenReasons.add(key);
        itemsHtml.push(
            `<li><span class="wf-reason-expr" title="${
                escapeHtml(fullExpr)}">${escapeHtml(shortExpr)}</span></li>`);
      } else {
        const fallback = isAcceptFail ? 'Grammar not matched' : 'Rejected';
        const key = `fb:${fallback}`;
        if (seenReasons.has(key)) continue;
        seenReasons.add(key);
        itemsHtml.push(`<li>${escapeHtml(fallback)}</li>`);
      }
    }
    return `<td${cls}${
        traceAttr}><span class="verdict-refused">✗ Refused</span><ul class="wf-reasons">${
        itemsHtml.join('')}</ul></td>`;
  }

  // Normalization profile cell
  let badgeHtml;
  if (!cell.changed) {
    badgeHtml = '<span class="change-badge is-same">unchanged</span>';
  } else {
    let tipBody;
    let badgeText;
    if (cell.fired.length === 0) {
      tipBody =
          'Changed by canonical NFC normalization alone (0 <replace> rules needed).';
      badgeText = 'NFC';
    } else {
      const steps =
          cell.fired
              .map(f => {
                if (f.id) return `${f.block}: ${f.id}`;
                const m = String(f.match || '').replace(/\s+/g, ' ').trim();
                const shortM = m.length > 26 ? `${m.slice(0, 23)}…` : m;
                return `${f.block}: <replace>${shortM ? ` (${shortM})` : ''}`;
              })
              .join(' → ');
      tipBody = `Fired ${cell.fired.length} normalization pass${
          cell.fired.length === 1 ? '' : 'es'}: ${steps}`;
      badgeText =
          `${cell.fired.length} rule${cell.fired.length === 1 ? '' : 's'}`;
    }
    badgeHtml = `<span class="change-badge is-changed" title="${
        escapeHtml(tipBody)}">${escapeHtml(badgeText)}</span>`;
  }

  return `<td${cls}${traceAttr}>
    ${renderStringTopHtml(cell.output, badgeHtml)}
    ${renderNameGridHtml(cell.output)}
  </td>`;
}

/**
 * True when `profile` has rules to run in the ruleset, so its column belongs in
 * the table. Example: BIS AKSHAR Hindi has no `<visual>`, so under `visual`
 * every one of its cells would read "n/a" and the column is left out instead. A
 * ruleset that fails to compile stays in the table so the error is not hidden.
 * @param {*} rulesetId
 * @param {*} profile
 * @return {*}
 */
function columnAppliesToProfile(rulesetId, profile) {
  const comp = state.compiled.get(rulesetId);
  if (!comp || !comp.ok) return true;
  return Orth.profileApplies(comp.ruleset, profile);
}

/**
 * Highlights the profile card that matches `state.profile` (set by a click, a
 * deep link, or a permalink).
 */
function syncProfileCards() {
  for (const card of document.querySelectorAll('.profile-card')) {
    const active = card.dataset.profile === state.profile;
    card.classList.toggle('is-active', active);
    card.setAttribute('aria-selected', String(active));
  }
}

// Custom editorial pulldown widget (.cselect) replacing native OS <select>
// menus
const customSelectRegistry = new Map();

function closeAllCustomSelects(exceptWrap) {
  for (const reg of customSelectRegistry.values()) {
    if (reg.wrap !== exceptWrap) {
      reg.wrap.classList.remove('is-open');
      reg.trigger.setAttribute('aria-expanded', 'false');
      reg.trigger.removeAttribute('aria-activedescendant');
    }
  }
}

document.addEventListener('mousedown', ev => {
  const inside = ev.target.closest('.cselect');
  closeAllCustomSelects(inside || null);
});

function enhanceCustomSelect(selectEl, variant) {
  if (!selectEl || customSelectRegistry.has(selectEl)) return;
  const wrap = document.createElement('div');
  wrap.className = `cselect cselect--${variant || 'filter'}`;
  selectEl.parentNode.insertBefore(wrap, selectEl);
  wrap.appendChild(selectEl);
  selectEl.classList.add('cselect-native-hidden');
  selectEl.tabIndex = -1;

  const menuId = `${selectEl.id || `cselect-${customSelectRegistry.size}`}-listbox`;
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'cselect-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', menuId);
  const ariaLbl = selectEl.getAttribute('aria-label');
  if (ariaLbl) trigger.setAttribute('aria-label', ariaLbl);

  const menu = document.createElement('div');
  menu.id = menuId;
  menu.className = 'cselect-menu';
  menu.setAttribute('role', 'listbox');

  wrap.appendChild(trigger);
  wrap.appendChild(menu);

  const reg = {
    wrap,
    trigger,
    menu,
    menuId,
    variant: variant || 'filter',
    focusIdx: -1,
  };
  customSelectRegistry.set(selectEl, reg);

  const syncActiveDescendant = opts => {
    const activeOpt = opts[reg.focusIdx];
    if (activeOpt && activeOpt.id) {
      trigger.setAttribute('aria-activedescendant', activeOpt.id);
    } else {
      trigger.removeAttribute('aria-activedescendant');
    }
  };

  // Hangs the open menu from the trigger's right edge when it would otherwise
  // cross the right edge of the page. Runs after the menu is shown, because a
  // closed menu has no width to measure.
  const positionMenu = () => {
    menu.classList.remove('is-align-right');
    const rect = wrap.getBoundingClientRect();
    if (rect.left + menu.offsetWidth >
        document.documentElement.clientWidth - 8) {
      menu.classList.add('is-align-right');
    }
  };

  const openMenu = () => {
    closeAllCustomSelects(wrap);
    wrap.classList.add('is-open');
    positionMenu();
    trigger.setAttribute('aria-expanded', 'true');
    const opts = Array.from(menu.querySelectorAll('.cselect-option'));
    const selIdx = opts.findIndex(o => o.classList.contains('is-selected'));
    reg.focusIdx = selIdx >= 0 ? selIdx : 0;
    opts.forEach(
        (o, i) => o.classList.toggle('is-focused', i === reg.focusIdx));
    syncActiveDescendant(opts);
    if (opts[reg.focusIdx])
      opts[reg.focusIdx].scrollIntoView({block: 'nearest'});
  };

  const selectValue = val => {
    const changed = selectEl.value !== val;
    selectEl.value = val;
    syncCustomSelect(selectEl);
    closeAllCustomSelects(null);
    trigger.focus();
    if (changed) {
      selectEl.dispatchEvent(new Event('change', {bubbles: true}));
    }
  };

  trigger.addEventListener('click', () => {
    if (wrap.classList.contains('is-open')) {
      closeAllCustomSelects(null);
    } else {
      openMenu();
    }
  });

  trigger.addEventListener('keydown', ev => {
    const opts = Array.from(menu.querySelectorAll('.cselect-option'));
    if (!opts.length) return;
    const isOpen = wrap.classList.contains('is-open');
    if (ev.key === 'Escape' && isOpen) {
      ev.preventDefault();
      ev.stopPropagation();
      closeAllCustomSelects(null);
      return;
    }
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (!isOpen) {
        openMenu();
        return;
      }
      const dir = ev.key === 'ArrowDown' ? 1 : -1;
      reg.focusIdx = (reg.focusIdx + dir + opts.length) % opts.length;
      opts.forEach(
          (o, i) => o.classList.toggle('is-focused', i === reg.focusIdx));
      syncActiveDescendant(opts);
      if (opts[reg.focusIdx])
        opts[reg.focusIdx].scrollIntoView({block: 'nearest'});
      return;
    }
    if ((ev.key === 'Enter' || ev.key === ' ') && isOpen) {
      ev.preventDefault();
      const target = opts[reg.focusIdx];
      if (target) selectValue(target.dataset.val || '');
    }
  });

  menu.addEventListener('click', ev => {
    const optEl = ev.target.closest('.cselect-option');
    if (!optEl) return;
    selectValue(optEl.dataset.val || '');
  });

  syncCustomSelect(selectEl);
}

function syncCustomSelect(selectEl) {
  const reg = customSelectRegistry.get(selectEl);
  if (!reg) return;
  const curVal = selectEl.value;
  let selectedLabel = '';
  let selectedCount = '';
  let menuHtml = '';
  let optIdx = 0;

  const renderOpt = opt => {
    const val = opt.value;
    const lbl = opt.dataset.label || opt.textContent || '';
    const cnt = opt.dataset.count || '';
    const isSel = val === curVal;
    if (isSel || !selectedLabel) {
      selectedLabel = lbl;
      selectedCount = cnt;
    }
    const countHtml = cnt !== '' ?
        `<span class="cselect-count">${escapeHtml(cnt)}</span>` :
        '';
    const optId = `${reg.menuId}-opt-${optIdx++}`;
    return `<div id="${escapeHtml(optId)}" class="cselect-option${
               isSel ? ' is-selected' : ''}" role="option" aria-selected="${
               isSel}" data-val="${escapeHtml(val)}">` +
        `<span class="cselect-check" aria-hidden="true">✓</span>` +
        `<span class="cselect-opt-label" title="${escapeHtml(lbl)}">${
               escapeHtml(lbl)}</span>` +
        `${countHtml}</div>`;
  };

  for (const child of Array.from(selectEl.children)) {
    if (child.tagName === 'OPTGROUP') {
      const grpLabel = child.getAttribute('label') || '';
      menuHtml += `<div class="cselect-group-label" role="presentation">${
          escapeHtml(grpLabel)}</div>`;
      for (const opt of Array.from(child.children)) {
        if (opt.tagName === 'OPTION') menuHtml += renderOpt(opt);
      }
    } else if (child.tagName === 'OPTION') {
      menuHtml += renderOpt(child);
    }
  }

  reg.menu.innerHTML = menuHtml;
  const trigCountHtml = selectedCount !== '' ?
      `<span class="cselect-trig-count">${escapeHtml(selectedCount)}</span>` :
      '';
  reg.trigger.innerHTML =
      `<span class="cselect-trig-label">${escapeHtml(selectedLabel)}</span>` +
      `${trigCountHtml}` +
      `<span class="cselect-caret" aria-hidden="true">▾</span>`;
}

function populateFilterDropdowns() {
  const catCounts = new Map();
  const srcCounts = new Map();
  for (const s of state.testStrings) {
    const cats = s.categories || (s.category ? [s.category] : []);
    for (const c of cats) {
      catCounts.set(c, (catCounts.get(c) || 0) + 1);
    }
    const srcs = s.sources || (s.source ? [s.source] : []);
    for (const src of srcs) {
      srcCounts.set(src, (srcCounts.get(src) || 0) + 1);
    }
  }
  const totalCount = state.testStrings.length;
  const cats = Array.from(catCounts.keys()).sort();
  const srcs = Array.from(srcCounts.keys()).sort();

  const curCat = state.categoryFilter && catCounts.has(state.categoryFilter) ?
      state.categoryFilter :
      '';
  state.categoryFilter = curCat;
  elCatFilter.innerHTML =
      `<option value="" data-label="All categories" data-count="${
          totalCount}">All categories (${totalCount})</option>` +
      cats.map(c => {
            const n = catCounts.get(c) || 0;
            return `<option value="${escapeHtml(c)}" data-label="${
                escapeHtml(c)}" data-count="${n}"${
                c === curCat ? ' selected' :
                               ''}>${escapeHtml(c)} (${n})</option>`;
          })
          .join('');
  elCatFilter.value = curCat;
  syncCustomSelect(elCatFilter);

  const curSrc = state.sourceFilter && srcCounts.has(state.sourceFilter) ?
      state.sourceFilter :
      '';
  state.sourceFilter = curSrc;
  elSrcFilter.innerHTML =
      `<option value="" data-label="All sources" data-count="${
          totalCount}">All sources (${totalCount})</option>` +
      srcs.map(s => {
            const n = srcCounts.get(s) || 0;
            return `<option value="${escapeHtml(s)}" data-label="${
                escapeHtml(s)}" data-count="${n}"${
                s === curSrc ? ' selected' :
                               ''}>${escapeHtml(s)} (${n})</option>`;
          })
          .join('');
  elSrcFilter.value = curSrc;
  syncCustomSelect(elSrcFilter);
}

// Per-ruleset cache of comment-extracted strings keyed by inheritance-chain XML
// signature.
const rulesetCommentCache =
    new Map();  // meta.id -> {sig, items: Array<{text, fileLabel, hint}>}

function scanDevanagariCommentBlock(cmt, fileLabel, hint, outArr, scriptCode) {
  const targetScr = scriptCode || 'Deva';
  const sm = Array.isArray(Orth.SCRIPT_META)
      ? Orth.SCRIPT_META.find(s => s.code === targetScr)
      : (Orth.SCRIPT_META && Orth.SCRIPT_META[targetScr]);
  const scriptRange = sm && sm.range ? sm.range : [];

  const inScriptRange = cp => {
    if (scriptRange.length > 0) {
      return Orth.setHas ? Orth.setHas(scriptRange, cp) : scriptRange.some(([lo, hi]) => cp >= lo && cp <= hi);
    }
    return Orth.inferIsoScriptFromCp ? Orth.inferIsoScriptFromCp(cp) === targetScr : false;
  };

  const isMarkOrJoiner = cp => {
    if (cp === 0x200B || cp === 0x200C || cp === 0x200D || cp === 0x0310 || cp === 0x25CC) {
      return true;
    }
    return Orth.isMark ? Orth.isMark(cp) : /\p{M}/u.test(String.fromCodePoint(cp));
  };

  if (!cmt) return;
  const noDotted = cmt.replace(/\u25CC/g, '');
  // 1. Explicit multi-codepoint sequences in brackets: [U+XXXX U+YYYY ...],
  // [XXXX YYYY ...], or [KA VIRAMA ZWJ SSA]
  const hexBracketRe =
      /\[((?:(?:U\+)?[0-9A-Fa-f]{4,6}(?:\s+|,\s*)){1,}(?:U\+)?[0-9A-Fa-f]{4,6})\]/g;
  let m;
  while ((m = hexBracketRe.exec(cmt)) !== null) {
    const cps = m[1].trim().split(/[\s,]+/).map(
        t => parseInt(t.replace(/^U\+/i, ''), 16));
    if (cps.length < 2 ||
        cps.some(
            n => Number.isNaN(n) || n <= 0 || n > 0x10FFFF ||
                (n >= 0xD800 && n <= 0xDFFF))) {
      continue;
    }
    if (!cps.some(inScriptRange)) continue;
    const str = Orth.fromCps(cps);
    const hasInvisible =
        cps.some(cp => cp === 0x200B || cp === 0x200C || cp === 0x200D);
    const hasPlusJoin = /\+/.test(cmt) && cps.some(cp => Orth.isMark(cp));
    if (noDotted.includes(str) || hasInvisible || hasPlusJoin) {
      outArr.push({text: str, fileLabel, hint});
    }
  }
  if (Orth.resolveUnicodeCharName) {
    const nameBracketRe = /\[([A-Z][A-Z0-9_]*(?:\s+[A-Z][A-Z0-9_]*)+)\]/g;
    while ((m = nameBracketRe.exec(cmt)) !== null) {
      const toks = m[1].trim().split(/\s+/);
      if (toks.length < 2) continue;
      let cps = null;
      try {
        cps = toks.map(
            t => Orth.resolveUnicodeCharName(t, targetScr, {allowDefer: false}));
      } catch (_) {
        cps = null;
      }
      if (!cps ||
          cps.some(n => typeof n !== 'number' || n <= 0 || n > 0x10FFFF)) {
        continue;
      }
      if (!cps.some(inScriptRange)) continue;
      const str = Orth.fromCps(cps);
      const hasInvisible =
          cps.some(cp => cp === 0x200B || cp === 0x200C || cp === 0x200D);
      const hasPlusJoin = /\+/.test(cmt) && cps.some(cp => Orth.isMark(cp));
      if (noDotted.includes(str) || hasInvisible || hasPlusJoin) {
        outArr.push({text: str, fileLabel, hint});
      }
    }
  }

  // 2. Native multi-codepoint spans belonging to targetScr (excluding [...]
  // character-set literals, ranges, and + fragments)
  const cleaned =
      cmt.replace(/\[[^\]]*\]/g, ' ')
          .replace(/[^\s\[\]]+\s*(?:\.\.|[—–-])\s*[^\s\[\]]+/g, ' ')
          .replace(/(?:\+\s*[^\s+]+\s*)+/g, ' ')
          .replace(/(?:[^\s+]+\s*\+)+/g, ' ');

  const cleanedCps = Orth.toCps(cleaned);
  let curRun = [];
  let curHasBase = false;

  const flushRun = () => {
    if (curRun.length >= 2 && curHasBase && curRun.some(inScriptRange)) {
      const str = Orth.fromCps(curRun).replace(/\u25CC/g, '');
      const strCps = Orth.toCps(str);
      if (strCps.length >= 2 && strCps.some(inScriptRange)) {
        outArr.push({text: str, fileLabel, hint});
      }
    }
    curRun = [];
    curHasBase = false;
  };

  for (let i = 0; i < cleanedCps.length; i++) {
    const cp = cleanedCps[i];
    if (inScriptRange(cp)) {
      curRun.push(cp);
      curHasBase = true;
    } else if (curRun.length > 0 && isMarkOrJoiner(cp)) {
      curRun.push(cp);
    } else if (cp === 0x25CC) {
      curRun.push(cp);
    } else {
      flushRun();
    }
  }
  flushRun();
}

function scanXmlCommentBlocks(xml, fileLabel, outArr, scriptCode) {
  const re = /<!--([\s\S]*?)-->/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const after = xml.slice(m.index + m[0].length, m.index + m[0].length + 260);
    const tagM = /^\s*<([A-Za-z]+)(?:\s+[^>]*?\bid="([^"]+)")?/.exec(after);
    const hint =
        tagM ? (tagM[2] ? `<${tagM[1]} id="${tagM[2]}">` : `<${tagM[1]}>`) : '';
    scanDevanagariCommentBlock(m[1], fileLabel, hint, outArr, scriptCode);
  }
}

/**
 * Stable row id for a derived test string, e.g. `cmt-0915-094D-0937` for क्ष.
 * @param {*} prefix
 * @param {*} text
 * @return {*}
 */
function derivedRowId(prefix, text) {
  return `${prefix}-${Orth.toCps(text).map(Orth.hex4).join('-')}`;
}

/**
 * Collects multi-code-point Devanagari examples from comments in every
 * ruleset's CLDR source and the demo's own JS sources, skipping any text
 * already in `existingSet`. Each string is attributed to the first ruleset
 * that mentions it, named by system and language ("Comments · CLDR · hi_Deva",
 * "Comments · Akshar · Hindi").
 * @param {*} existingSet
 * @return {*}
 */
function extractCommentExampleStrings(existingSet) {
  const byText =
      new Map();  // text -> {text, origins: string[], hints: Set<string>}
  const recordHit = (hit, originName) => {
    if (!hit || !hit.text || existingSet.has(hit.text)) return;
    let rec = byText.get(hit.text);
    if (!rec) {
      rec = {text: hit.text, origins: [], hints: new Set()};
      byText.set(hit.text, rec);
    }
    if (!rec.origins.includes(originName)) rec.origins.push(originName);
    if (hit.hint) rec.hints.add(hit.hint);
  };

  // 1. Scan XML source files across all rulesets
  for (const meta of state.rulesets) {
    // A draft typed while "Hide comments" was on has no comments because the
    // editor hid them, not because the reviewer deleted them, so its examples
    // are still read from the bundled file. (Otherwise one keystroke in hi_Deva
    // would take 70 example rows out of the table.)
    const hiddenEdit = state.editedWhileHidden.has(meta.id);
    const commentSource = hiddenEdit ? meta.originalXml : activeXml(meta.id);
    const chainSig = (hiddenEdit ? 'bundled-comments\n' : '') +
        buildChainIds(meta.id)
            .map(cid => activeXml(cid))
            .join('\n<!--CHAIN-->\n');
    let cached = rulesetCommentCache.get(meta.id);
    if (!cached || cached.sig !== chainSig) {
      const items = [];
      scanXmlCommentBlocks(commentSource, 'CLDR', items, scriptTagForRuleset(meta.id));
      cached = {sig: chainSig, items};
      rulesetCommentCache.set(meta.id, cached);
    }
    const originName = rulesetDisplayName(meta);
    for (const item of cached.items) recordHit(item, originName);
  }

  // 2. Scan GLOSSARY examples and JS source comments from orthography.js &
  // app.js
  for (const g of Object.values(GLOSSARY)) {
    const tmp = [];
    scanDevanagariCommentBlock(
        `${g.body || ''} ${g.example || ''}`, 'app.js', g.title || '', tmp, 'Deva');
    for (const item of tmp) recordHit(item, 'Demo · app.js');
  }
  for (const jsBlock of state.jsSourceComments) {
    const tmp = [];
    scanDevanagariCommentBlock(jsBlock.text, jsBlock.fileLabel, '', tmp, 'Deva');
    for (const item of tmp)
      recordHit(item, `Demo · ${jsBlock.fileLabel}`);
  }

  const out = [];
  for (const rec of byText.values()) {
    const primaryOrigin = rec.origins[0];
    const otherOrigins = rec.origins.slice(1);
    const hints = Array.from(rec.hints).slice(0, 2);
    let note = hints.length > 0 ?
        `Example in the comment on ${hints.join(' and ')}` :
        'Example in a comment';
    if (otherOrigins.length > 0) {
      const more =
          otherOrigins.length > 2 ? ` and ${otherOrigins.length - 2} more` : '';
      note += `; also in ${otherOrigins.slice(0, 2).join(', ')}${more}`;
    }
    const norm = normalizeTestItem(
        {
          id: derivedRowId('cmt', rec.text),
          text: rec.text,
          source: `Comments · ${primaryOrigin}`,
          category: COMMENT_EXAMPLES_CATEGORY,
          note: `${note}.`,
        },
        out.length);
    if (norm) {
      existingSet.add(norm.text);
      out.push(norm);
    }
  }
  return out;
}

// Auto-generated rows of each ruleset from the last time it compiled. They are
// shown again while its XML is mid-edit and does not compile, so rows do not
// vanish and return as one types.
const lastGoodAutoItems = new Map();  // meta.id -> Array<normalized test item>

function compileOriginalRulesetForFallback(meta) {
  if (!meta) return null;
  const chainIds = buildChainIds(meta.id);
  const tryBuild = useLiveAncestors => {
    const orthChain = [];
    for (const cid of chainIds) {
      const cMeta = state.byId.get(cid);
      if (!cMeta || typeof cMeta.originalXml !== 'string') return null;
      const liveComp =
          useLiveAncestors && cid !== meta.id ? state.compiled.get(cid) : null;
      const liveParsed =
          useLiveAncestors && cid !== meta.id ? state.parsed.get(cid) : null;
      if (liveComp && liveComp.ok && liveParsed && liveParsed.orth) {
        orthChain.push(liveParsed.orth);
      } else {
        try {
          const p = Orth.parseOrthography(cMeta.originalXml, {origin: cid});
          if (!p || !p.orth) return null;
          orthChain.push(p.orth);
        } catch (_) {
          return null;
        }
      }
    }
    try {
      const c = Orth.compile(orthChain, {
        includeDoNotEmit: isCldrLocaleRuleset(meta),
        locale: (Orth.inferIsoScriptFromHint &&
                 Orth.inferIsoScriptFromHint(meta.lang)) ?
            meta.lang :
            meta.id,
      });
      return c && c.ok ? c.ruleset : null;
    } catch (_) {
      return null;
    }
  };
  return tryBuild(true) || tryBuild(false);
}

/**
 * Generates edge-case strings from the match patterns of every `<keep>`,
 * `<replace>`, and `<reject>` in each compiled ruleset, skipping any text
 * already in `existingSet`. Example row: source "Auto-generated · CLDR ·
 * hi_Deva", note `Generated to match <replace> in <reading>.`
 * @param {*} existingSet
 * @return {*}
 */
function synthesizeAutoEdgeCaseItems(existingSet) {
  const out = [];
  for (const meta of state.rulesets) {
    const comp = state.compiled.get(meta.id);
    const collectFromRuleset = rs => {
      const built = [];
      const source = `Auto-generated · ${rulesetDisplayName(meta)}`;
      for (const edgeCase of Orth.synthesizeEdgeCaseStrings(
               rs, {exclude: existingSet})) {
        if (!edgeCase.text || existingSet.has(edgeCase.text)) continue;
        const norm = normalizeTestItem(
            {
              id: derivedRowId('auto', edgeCase.text),
              text: edgeCase.text,
              source,
              category: AUTO_EDGE_CASES_CATEGORY,
              note: edgeCase.note ? `${edgeCase.note}.` : '',
            },
            out.length + built.length);
        if (norm) built.push(norm);
      }
      return built;
    };
    let items;
    if (comp && comp.ok) {
      items = collectFromRuleset(comp.ruleset);
    } else {
      if (!lastGoodAutoItems.has(meta.id)) {
        const origRs = compileOriginalRulesetForFallback(meta);
        lastGoodAutoItems.set(
            meta.id, origRs ? collectFromRuleset(origRs) : []);
      }
      items = (lastGoodAutoItems.get(meta.id) ||
               []).filter(item => !existingSet.has(item.text));
    }
    for (const item of items) {
      existingSet.add(item.text);
      out.push(item);
    }
  }
  return out;
}

/**
 * Rebuilds `state.testStrings` as: custom strings, curated corpus, comment
 * examples, then auto-generated edge cases, with every text appearing exactly
 * once (earlier groups win).
 */
function refreshDerivedTestStrings() {
  const customs = state.testStrings.filter(s => s.custom);
  const existingTexts = new Set();
  for (const c of customs) existingTexts.add(c.text);

  const activeBase = [];
  for (const b of state.baseCorpusStrings) {
    if (existingTexts.has(b.text)) continue;
    existingTexts.add(b.text);
    activeBase.push(b);
  }
  const commentItems = extractCommentExampleStrings(existingTexts);
  const autoItems = synthesizeAutoEdgeCaseItems(existingTexts);
  state.testStrings = customs.concat(activeBase, commentItems, autoItems);
}

function upsertCustomStrings(rawEntries, opts) {
  const persisted = !(opts && opts.persisted === false);
  const seenInBatch = new Set();
  let added = 0;
  for (let i = rawEntries.length - 1; i >= 0; i--) {
    const entry = rawEntries[i];
    if (!entry || typeof entry.text !== 'string' || !entry.text.length)
      continue;
    if (seenInBatch.has(entry.text)) continue;
    seenInBatch.add(entry.text);
    const existingIdx = state.testStrings.findIndex(x => x.text === entry.text);
    let inheritedNote = '';
    if (existingIdx >= 0) {
      const existing = state.testStrings.splice(existingIdx, 1)[0];
      inheritedNote = existing.note || '';
    }
    const item = normalizeTestItem(
        {
          id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          text: entry.text,
          source: entry.source || 'Custom',
          category: 'custom',
          note: entry.note || inheritedNote || 'Added interactively',
          custom: true,
          persisted,
        },
        0);
    if (item) {
      state.testStrings.unshift(item);
      added++;
    }
  }
  if (added > 0) {
    if (persisted) savePersistedCustomStrings();
    populateFilterDropdowns();
    renderComparisonTable();
    const scroller = document.getElementById('table-scroll');
    if (scroller) scroller.scrollTop = 0;
  }
  return added;
}

function removeCustomStringById(rowId) {
  const idx = state.testStrings.findIndex(x => x.id === rowId && x.custom);
  if (idx < 0) return;
  state.testStrings.splice(idx, 1);
  savePersistedCustomStrings();
  refreshDerivedTestStrings();
  populateFilterDropdowns();
  renderComparisonTable();
}

function clearAllCustomStrings() {
  state.testStrings = state.testStrings.filter(x => !x.custom);
  savePersistedCustomStrings();
  refreshDerivedTestStrings();
  populateFilterDropdowns();
  renderComparisonTable();
}

function parseBatchStringsText(rawText, sourceLabel) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ?
          parsed :
          (Array.isArray(parsed.strings) ? parsed.strings : []);
      const out = [];
      for (const el of arr) {
        if (typeof el === 'string') {
          const s = parseUserInputString(el);
          if (s)
            out.push(
                {text: s, note: '', source: sourceLabel || 'Custom batch'});
        } else if (el && typeof el === 'object') {
          const norm = normalizeTestItem(el, 0);
          if (norm && norm.text) {
            out.push({
              text: norm.text,
              note: norm.note || '',
              source: sourceLabel || el.source || 'Custom URL'
            });
          }
        }
      }
      if (out.length > 0) return out;
    } catch (_) { /* fall through to line-based parsing */
    }
  }

  const out = [];
  for (const rawLine of trimmed.replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//') ||
        line.startsWith('<!--'))
      continue;
    let mainPart = line;
    let note = '';
    const tabIdx = line.indexOf('\t');
    if (tabIdx >= 0) {
      mainPart = line.slice(0, tabIdx).trim();
      note = line.slice(tabIdx + 1).trim();
    } else {
      const hashMatch = /^(.*?)\s+#\s*(.*)$/.exec(line);
      if (hashMatch) {
        mainPart = hashMatch[1].trim();
        note = hashMatch[2].trim();
      }
    }
    const parsedStr = parseUserInputString(mainPart);
    if (parsedStr) {
      out.push({text: parsedStr, note, source: sourceLabel || 'Custom batch'});
    }
  }
  return out;
}

function compareCps(aCps, bCps) {
  const n = Math.min(aCps.length, bCps.length);
  for (let i = 0; i < n; i++) {
    if (aCps[i] !== bCps[i]) return aCps[i] - bCps[i];
  }
  return aCps.length - bCps.length;
}

/**
 * Ranks a cell's rule activity for default row tie-breaking and single-ruleset
 * ordering:
 *   - normalization: N fired rules (`N >= 1`) > `NFC` alone (`0.5`, after `1
 * rule`) > unchanged (`0`)
 *   - validation:    N triggered `<reject>`s (`N >= 1`) > failed `<accept>`
 * (`0.8`) > valid (`0`)
 * @param {*} cell
 * @return {*}
 */
function cellRuleActivityScore(cell) {
  if (!cell || !cell.applicable) return -1;
  if (cell.kind === 'norm') {
    if (!cell.changed) return 0;
    return cell.fired.length > 0 ? cell.fired.length : 0.5;
  }
  if (cell.kind === 'wf') {
    if (cell.valid) return 0;
    return (cell.rejects && cell.rejects.length > 0) ? cell.rejects.length :
                                                       0.8;
  }
  return 0;
}

function rowRuleScores(row) {
  if (row.maxRuleScore !== undefined && row.sumRuleScore !== undefined) {
    return {max: row.maxRuleScore, sum: row.sumRuleScore};
  }
  let max = 0;
  let sum = 0;
  for (const c of (row.cells || [])) {
    const s = cellRuleActivityScore(c.cell);
    if (s > max) max = s;
    if (s > 0) sum += s;
  }
  row.maxRuleScore = max;
  row.sumRuleScore = sum;
  return {max, sum};
}

function compareRowsByColumn(a, b, sortCol, sortDir) {
  // Custom strings always stay pinned at the top of the table
  const custCmp =
      Number(Boolean(b.item.custom)) - Number(Boolean(a.item.custom));
  if (custCmp !== 0) return custCmp;

  if (!sortCol) {
    if (a.item.custom && b.item.custom) return a.origIdx - b.origIdx;
    // Always bubble differing rows to the top, breaking ties (and ordering
    // single-reference views) by maximum rule count (`N rules` > `1 rule` >
    // `NFC` > `unchanged`).
    const diffCmp = Number(Boolean(b.isDiff)) - Number(Boolean(a.isDiff));
    if (diffCmp !== 0) return diffCmp;
    const sA = rowRuleScores(a);
    const sB = rowRuleScores(b);
    if (sB.max !== sA.max) return sB.max - sA.max;
    if (sB.sum !== sA.sum) return sB.sum - sA.sum;
    return a.origIdx - b.origIdx;
  }

  const dirSign = sortDir === 'desc' ? -1 : 1;
  if (sortCol === 'string') {
    const cpCmp = compareCps(a.item.cps, b.item.cps);
    if (cpCmp !== 0) return cpCmp * dirSign;
    return a.origIdx - b.origIdx;
  }
  if (sortCol === 'context') {
    const catCmp = a.item.category.localeCompare(b.item.category);
    if (catCmp !== 0) return catCmp * dirSign;
    const srcCmp = a.item.source.localeCompare(b.item.source);
    if (srcCmp !== 0) return srcCmp * dirSign;
    const noteCmp = a.item.note.localeCompare(b.item.note);
    if (noteCmp !== 0) return noteCmp * dirSign;
    return a.origIdx - b.origIdx;
  }

  // Sort by a checked ruleset or reference column verdict / normalized output
  const entryA = a.cells.find(x => x.colId === sortCol);
  const entryB = b.cells.find(x => x.colId === sortCol);
  const appA = entryA && entryA.cell.applicable ? 0 : 1;
  const appB = entryB && entryB.cell.applicable ? 0 : 1;
  if (appA !== appB)
    return appA - appB;  // keep n/a & compile-error cells at bottom
  if (appA === 1) {
    const cpCmp = compareCps(a.item.cps, b.item.cps);
    return cpCmp !== 0 ? cpCmp * dirSign : (a.origIdx - b.origIdx);
  }

  const cA = entryA.cell;
  const cB = entryB.cell;
  if (cA.kind === 'wf' && cB.kind === 'wf') {
    // asc: Refused (0) first, grouped by primary reason id, then Valid (1);
    // desc reverses
    const rankA = cA.valid ? 1 : 0;
    const rankB = cB.valid ? 1 : 0;
    if (rankA !== rankB) return (rankA - rankB) * dirSign;
    if (!cA.valid && !cB.valid) {
      const rA = (cA.rejects && cA.rejects[0]) || (cA.accepts && cA.accepts[0]);
      const rB = (cB.rejects && cB.rejects[0]) || (cB.accepts && cB.accepts[0]);
      const kA = rA ? String(rA.id || '') : '';
      const kB = rB ? String(rB.id || '') : '';
      const rCmp = kA.localeCompare(kB);
      if (rCmp !== 0) return rCmp * dirSign;
    }
    const cpCmp = compareCps(a.item.cps, b.item.cps);
    return cpCmp !== 0 ? cpCmp * dirSign : (a.origIdx - b.origIdx);
  }

  if (cA.kind === 'norm' && cB.kind === 'norm') {
    // asc: Changed (0) first, grouped by fired rules & output, then Unchanged
    // (1); desc reverses
    const rankA = cA.changed ? 0 : 1;
    const rankB = cB.changed ? 0 : 1;
    if (rankA !== rankB) return (rankA - rankB) * dirSign;
    if (cA.changed && cB.changed) {
      const fA = cA.fired.map(f => f.id || f.block).join('>');
      const fB = cB.fired.map(f => f.id || f.block).join('>');
      const fCmp = fA.localeCompare(fB);
      if (fCmp !== 0) return fCmp * dirSign;
    }
    const outCmp = compareCps(Orth.toCps(cA.output), Orth.toCps(cB.output));
    if (outCmp !== 0) return outCmp * dirSign;
    const cpCmp = compareCps(a.item.cps, b.item.cps);
    return cpCmp !== 0 ? cpCmp * dirSign : (a.origIdx - b.origIdx);
  }

  return a.origIdx - b.origIdx;
}

const TABLE_INITIAL_ROWS = 80;
const TABLE_PAGE_ROWS = 100;
let tableWindowRows = [];
let tableRenderedCount = 0;
let tableColSpan = 3;

/**
 * Renders a single comparison table row as HTML.
 * @param {!Object} row
 * @param {number} rowIdx
 * @return {string}
 */
function renderTableRowHtml(row, rowIdx) {
  const {item, cells, isDiff} = row;
  const rowCls = [
    item.custom ? 'row-custom' : '',
    isDiff ? 'row-diff' : '',
  ].filter(Boolean).join(' ');
  const cellsHtml =
      cells.map(({colId, cell}) => renderCellHtml(cell, colId)).join('');

  const diffPill = isDiff ?
      '<span class="diff-badge" title="Checked rulesets disagree on this string">Diff</span>' :
      '';
  const customPill =
      item.custom ? '<span class="custom-badge">Custom</span>' : '';
  const removeBtn = item.custom ?
      `<button type="button" class="btn-remove-custom" data-remove-custom="${
          escapeHtml(item.id)}" aria-label="Remove custom string" title="Remove custom string">×</button>` :
      '';
  const cats = item.categories || (item.category ? [item.category] : []);
  const srcs = item.sources || (item.source ? [item.source] : []);
  const seenMeta = new Set();
  const metaParts = [];
  for (const c of cats) {
    const key = String(c || '').trim().toLowerCase();
    if (!key || seenMeta.has(key) || (item.custom && key === 'custom')) {
      continue;
    }
    seenMeta.add(key);
    metaParts.push(`<span class="meta-text-item">${escapeHtml(c)}</span>`);
  }
  for (const s of srcs) {
    const key = String(s || '').trim().toLowerCase();
    if (!key || seenMeta.has(key) || (item.custom && key === 'custom')) {
      continue;
    }
    seenMeta.add(key);
    metaParts.push(`<span class="meta-text-item">${
        linkifyDocRefs(escapeHtml(s))}</span>`);
  }
  const metaHtml =
      metaParts.join('<span class="meta-sep" aria-hidden="true">·</span>');

  return `
        <tr class="${rowCls}" data-row-id="${escapeHtml(item.id)}" data-row-num="${
      rowIdx + 1}">
          <td class="col-input-str">
            <span class="row-num" aria-label="Row ${rowIdx + 1}">${
      rowIdx + 1}</span>
            ${renderStringTopHtml(item.text, diffPill + customPill + removeBtn)}
            ${renderNameGridHtml(item.text)}
          </td>
          ${cellsHtml}
          <td class="col-input-ctx">
            ${
      item.note ? `<p class="ctx-note">${
                      formatBracketedCharNamesHtml(wrapNativeTextHtml(
                          linkifyDocRefs(escapeHtml(item.note))))}</p>` :
                  ''}
            ${metaHtml ? `<div class="input-meta-row">${metaHtml}</div>` : ''}
          </td>
        </tr>`;
}

/**
 * Renders the progressive pagination footer row when more rows remain.
 * @param {number} shown
 * @param {number} total
 * @param {number} colSpan
 * @return {string}
 */
function renderTableLoadMoreRowHtml(shown, total, colSpan) {
  const remaining = total - shown;
  if (remaining <= 0) return '';
  const nextBatch = Math.min(TABLE_PAGE_ROWS, remaining);
  return `
        <tr class="table-load-more-row" data-load-more-row="true">
          <td colspan="${colSpan}">
            <div class="table-load-more-bar">
              <span class="table-load-more-status">Showing ${
      shown.toLocaleString()} of ${
      total.toLocaleString()} matching strings</span>
              <span class="table-load-more-actions">
                <button type="button" class="btn-secondary btn-table-more" data-table-load="more">Load ${
      nextBatch} more</button>
                <button type="button" class="btn-secondary btn-table-more" data-table-load="all">Show all (${
      remaining.toLocaleString()} left)</button>
              </span>
            </div>
          </td>
        </tr>`;
}

/**
 * Appends up to `count` additional rows to `#comparison-tbody` in place
 * without re-rendering already visible rows.
 * @param {number} count
 */
function appendMoreTableRows(count) {
  if (tableRenderedCount >= tableWindowRows.length) return;
  const start = tableRenderedCount;
  const end = Math.min(tableWindowRows.length, start + count);
  const chunkHtml = [];
  for (let i = start; i < end; i++) {
    chunkHtml.push(renderTableRowHtml(tableWindowRows[i], i));
  }
  tableRenderedCount = end;
  const footerRow =
      elCompTbody.querySelector('tr[data-load-more-row="true"]');
  if (footerRow) {
    footerRow.insertAdjacentHTML('beforebegin', chunkHtml.join(''));
    if (tableRenderedCount >= tableWindowRows.length) {
      footerRow.remove();
    } else {
      footerRow.outerHTML = renderTableLoadMoreRowHtml(
          tableRenderedCount, tableWindowRows.length, tableColSpan);
    }
  } else {
    elCompTbody.insertAdjacentHTML('beforeend', chunkHtml.join(''));
    if (tableRenderedCount < tableWindowRows.length) {
      elCompTbody.insertAdjacentHTML(
          'beforeend',
          renderTableLoadMoreRowHtml(
              tableRenderedCount, tableWindowRows.length, tableColSpan));
    }
  }
}

function renderComparisonTable() {
  // A checked ruleset gets a column only when the active profile has rules to
  // run in it (for example BIS AKSHAR Hindi has none under `visual`, so its
  // column is left out there).
  const checkedCols = state.rulesets.filter(m => state.checkedIds.has(m.id));
  const activeCols =
      checkedCols.filter(m => columnAppliesToProfile(m.id, state.profile));
  if (state.sortCol && state.sortCol !== 'string' &&
      state.sortCol !== 'context' &&
      !checkedCols.some(m => m.id === state.sortCol)) {
    state.sortCol = null;
  }
  // The chosen sort column survives a profile switch that hides it; it just
  // does not apply meanwhile.
  const sortColShown = state.sortCol === 'string' ||
      state.sortCol === 'context' ||
      activeCols.some(m => m.id === state.sortCol);
  const effectiveSortCol = sortColShown ? state.sortCol : null;

  const customCount = state.testStrings.filter(s => s.custom).length;
  const elBtnClearCustom = document.getElementById('btn-clear-custom');
  if (elBtnClearCustom) {
    elBtnClearCustom.textContent = `Clear custom (${customCount})`;
    elBtnClearCustom.hidden = customCount === 0;
  }
  syncDefaultColsButton();

  const sortMeta = colKey => {
    const active = state.sortCol === colKey;
    const ind = active ? (state.sortDir === 'desc' ? '↓' : '↑') : '⇅';
    const aria = active ?
        (state.sortDir === 'desc' ? 'descending' : 'ascending') :
        'none';
    const cls = active ? ' is-sortable is-sorted' : ' is-sortable';
    return {ind, aria, cls};
  };

  // Render sortable table header: Test String | Checked Rulesets | Context &
  // Notes
  const strSort = sortMeta('string');
  const ctxSort = sortMeta('context');
  let headHtml =
      `<tr>` +
      `<th class="col-input-str${
          strSort.cls}" tabindex="0" data-sort-col="string" aria-sort="${
          strSort.aria}" title="Click to sort by Test String code points">` +
      `<div class="th-inner"><span>Test String</span><span class="th-sort-ind" aria-hidden="true">${
          strSort.ind}</span></div>` +
      `</th>`;
  for (const col of activeCols) {
    const colSort = sortMeta(col.id);
    const parentDisp = displayOrthParent(col);
    const sub = parentDisp ? `inherits ${parentDisp}` : col.group;
    const colLabel = rulesetListingLabel(col);
    headHtml += `
      <th class="col-ruleset${colSort.cls}" tabindex="0" data-sort-col="${
        escapeHtml(col.id)}" aria-sort="${colSort.aria}"
          title="Click to sort by ${escapeHtml(colLabel)}">
        <div class="th-inner">
          <span>${linkifyDocRefs(escapeHtml(colLabel))}</span>
          <span class="th-sort-ind" aria-hidden="true">${colSort.ind}</span>
        </div>
        <div class="th-bottom">
          <span class="th-sub">${escapeHtml(sub)}</span>
        </div>
      </th>`;
  }
  headHtml +=
      `<th class="col-input-ctx${
          ctxSort.cls}" tabindex="0" data-sort-col="context" aria-sort="${
          ctxSort.aria}" title="Click to sort by Category &amp; Source">` +
      `<div class="th-inner"><span>Context &amp; Notes</span><span class="th-sort-ind" aria-hidden="true">${
          ctxSort.ind}</span></div>` +
      `</th></tr>`;
  elCompThead.innerHTML = headHtml;

  // Filter strings (custom strings bypass category/source filters unless
  // excluded by search query). Overlapping multi-set strings match whenever
  // any of their sources/categories is selected.
  const rawQuery = state.searchQuery;
  const filtered = state.testStrings.filter(item => {
    if (!item.custom) {
      const cats = item.categories || (item.category ? [item.category] : []);
      const srcs = item.sources || (item.source ? [item.source] : []);
      if (state.categoryFilter && !cats.includes(state.categoryFilter))
        return false;
      if (state.sourceFilter && !srcs.includes(state.sourceFilter))
        return false;
    }
    if (rawQuery.trim() && !matchesSearchFilter(item, rawQuery)) return false;
    return true;
  });

  // Evaluate all rows across checked columns
  const evaluated = filtered.map((item, origIdx) => {
    const cells =
        activeCols.map(col => ({
                         colId: col.id,
                         cell: evaluateCell(col.id, item.text, state.profile)
                       }));
    let isDiff = false;
    const appSigs = cells.filter(c => c.cell.applicable).map(c => c.cell.sig);
    if (appSigs.length > 1) {
      const first = appSigs[0];
      isDiff = appSigs.some(s => s !== first);
    }
    const row = {item, origIdx, cells, isDiff};
    rowRuleScores(row);
    return row;
  });

  const diffCount = evaluated.reduce((n, r) => n + (r.isDiff ? 1 : 0), 0);
  const canCompareDiffs = activeCols.length >= 2;
  const elBtnDiffsOnly = document.getElementById('btn-diffs-only');
  if (elBtnDiffsOnly) {
    elBtnDiffsOnly.textContent = `Diffs only (${numFmt.format(diffCount)})`;
    elBtnDiffsOnly.disabled = !canCompareDiffs;
    const isActive = Boolean(state.diffsOnly && canCompareDiffs);
    elBtnDiffsOnly.classList.toggle('is-active', isActive);
    elBtnDiffsOnly.setAttribute('aria-pressed', String(isActive));
    elBtnDiffsOnly.title = canCompareDiffs ?
        'Show only strings where checked rulesets disagree' :
        'Check at least 2 applicable rulesets to compare differences';
  }

  // Custom strings ALWAYS remain visible and pinned strictly at the top (Row
  // #1..#K), unless narrowed by Diffs only.
  const displayRows =
      (state.diffsOnly && canCompareDiffs) ?
      evaluated.filter(r => r.isDiff) :
      evaluated.slice();
  displayRows.sort(
      (a, b) => compareRowsByColumn(a, b, effectiveSortCol, state.sortDir));

  tableWindowRows = displayRows;
  tableColSpan = activeCols.length + 2;
  const elActiveStrCount = document.getElementById('active-str-count');
  if (elActiveStrCount) {
    const totalAll = state.testStrings.length;
    elActiveStrCount.textContent = displayRows.length === totalAll ?
        `${numFmt.format(totalAll)} strings` :
        `${numFmt.format(displayRows.length)} of ${numFmt.format(totalAll)} strings`;
  }

  if (displayRows.length === 0) {
    tableRenderedCount = 0;
    const emptyMsg = (state.diffsOnly && canCompareDiffs) ?
        `No differences between the checked rulesets under ${state.profile}.` :
        'No strings match the active filters.';
    elCompTbody.innerHTML = `<tr><td colspan="${
        tableColSpan}" style="text-align:center; padding: 24px; color: var(--mute);">${
        escapeHtml(emptyMsg)}</td></tr>`;
  } else {
    const initialCount = Math.min(displayRows.length, TABLE_INITIAL_ROWS);
    tableRenderedCount = initialCount;
    const htmlParts = [];
    for (let i = 0; i < initialCount; i++) {
      htmlParts.push(renderTableRowHtml(displayRows[i], i));
    }
    if (initialCount < displayRows.length) {
      htmlParts.push(renderTableLoadMoreRowHtml(
          initialCount, displayRows.length, tableColSpan));
    }
    elCompTbody.innerHTML = htmlParts.join('');
  }
}

// ===========================================================================
// 6. URL / Google Doc Loader, Floating Tooltips, Event Wiring & Bootstrap
// ===========================================================================

const elRulesDrawer = document.getElementById('rules-drawer');
const elBtnToggleRules = document.getElementById('btn-toggle-rules-drawer');
const elUrlForm = document.getElementById('url-load-form');
const elUrlInput = document.getElementById('url-input');
const elUrlStatus = document.getElementById('url-status');
const elRulesPasteForm = document.getElementById('rules-paste-form');
const elRulesPasteInput = document.getElementById('rules-paste-input');
const elStringsDrawer = document.getElementById('strings-drawer');
const elBtnToggleStrings = document.getElementById('btn-toggle-strings-drawer');
const elStringsUrlForm = document.getElementById('strings-url-form');
const elStringsUrlInput = document.getElementById('strings-url-input');
const elStringsUrlStatus = document.getElementById('strings-url-status');
const elStringsPasteForm = document.getElementById('strings-paste-form');
const elStringsPasteInput = document.getElementById('strings-paste-input');
const elTooltip = document.getElementById('tooltip-popover');
const elTooltipTitle = document.getElementById('tooltip-title');
const elTooltipBadge = document.getElementById('tooltip-badge');
const elTooltipBody = document.getElementById('tooltip-body');
const elTooltipEx = document.getElementById('tooltip-example');
const elTooltipChars = document.getElementById('tooltip-chars');
const elTooltipUsages = document.getElementById('tooltip-usages');
const MAX_TOOLTIP_SET_CHARS = 256;

function scriptTagForRuleset(rulesetId) {
  const comp = (rulesetId && state.compiled && state.compiled.get) ?
      state.compiled.get(rulesetId) :
      null;
  if (comp && comp.ruleset && comp.ruleset.script) return comp.ruleset.script;
  if (Orth.inferIsoScriptFromHint && rulesetId) {
    const inferred = Orth.inferIsoScriptFromHint(rulesetId);
    if (inferred) return inferred;
  }
  return activeScriptTag();
}

const EXTRA_SCRIPT_FONTS = {
  Latn: [
    'Noto Sans', 'Noto Serif', 'Source Serif 4', 'Newsreader', 'Roboto',
    'Fira Sans'
  ],
  Arab: [
    'Noto Naskh Arabic', 'Noto Sans Arabic', 'Noto Nastaliq Urdu', 'Amiri',
    'Scheherazade New', 'Lateef', 'Cairo', 'Tajawal'
  ],
  Hebr: [
    'Noto Sans Hebrew', 'Noto Serif Hebrew', 'Frank Ruhl Libre', 'Heebo',
    'Rubik'
  ],
  Cyrl:
      ['Noto Sans', 'Noto Serif', 'PT Sans', 'PT Serif', 'Roboto', 'Fira Sans'],
  Ethi: ['Noto Sans Ethiopic', 'Noto Serif Ethiopic', 'Abyssinica SIL'],
  Beng: [
    'Noto Sans Bengali', 'Noto Serif Bengali', 'Hind Siliguri', 'Tiro Bangla'
  ],
  Guru: [
    'Noto Sans Gurmukhi', 'Noto Serif Gurmukhi', 'Tiro Gurmukhi', 'Mukta Mahee'
  ],
  Gujr: [
    'Noto Sans Gujarati', 'Noto Serif Gujarati', 'Hind Vadodara', 'Mukta Vaani'
  ],
  Orya: ['Noto Sans Oriya', 'Noto Serif Oriya'],
  Taml: ['Noto Sans Tamil', 'Noto Serif Tamil', 'Hind Madurai', 'Tiro Tamil'],
  Telu: ['Noto Sans Telugu', 'Noto Serif Telugu', 'Hind Guntur', 'Tiro Telugu'],
  Knda: [
    'Noto Sans Kannada', 'Noto Serif Kannada', 'Hind Mysuru', 'Tiro Kannada'
  ],
  Mlym: ['Noto Sans Malayalam', 'Noto Serif Malayalam', 'Manjari', 'Chilanka'],
  Shrd: ['Noto Sans Sharada'],
  Sinh: ['Noto Sans Sinhala', 'Noto Serif Sinhala'],
  Tibt: ['Noto Sans Tibetan', 'Noto Serif Tibetan'],
  Khmr: ['Noto Sans Khmer', 'Noto Serif Khmer'],
  Brah: ['Noto Sans Brahmi'],
  Takr: ['Noto Sans Takri'],
  Khoj: ['Noto Sans Khojki'],
  Sind: ['Noto Sans Khudawadi'],
  Tirh: ['Noto Sans Tirhuta'],
  Modi: ['Noto Sans Modi'],
};

const loadedExtraScriptFonts = new Set();

function ensureExtraScriptFontsLoaded(scriptKey, fonts) {
  const fontList = fonts || (EXTRA_SCRIPT_FONTS && EXTRA_SCRIPT_FONTS[scriptKey]);
  if (loadedExtraScriptFonts.has(scriptKey) || !fontList || !fontList.length ||
      !document.head)
    return;
  loadedExtraScriptFonts.add(scriptKey);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  const families = fontList.map(f => `family=${f.replace(/ /g, '+')}`).join('&');
  link.href = `https://fonts.googleapis.com/css2?${families}&display=swap`;
  document.head.appendChild(link);
}

function preferNastaliq(langHint) {
  const s = String(langHint || '').toLowerCase();
  return /^(?:url:)?(?:ur|pnb|skr|pa[-_](?:arab|pk)|hno|lah)(?:[-_]|$)/.test(s);
}

function topFontForCps(cps, rulesetId) {
  const selMeta =
      state.byId && state.byId.get ? state.byId.get(state.selectedId) : null;
  const langHint = rulesetId ||
      String((selMeta && selMeta.lang) || state.selectedId || '');
  for (const cp of cps) {
    const key = Orth.inferIsoScriptFromCp ? Orth.inferIsoScriptFromCp(cp) : '';
    if (key === 'Deva') {
      return DEVA_FONTS[0];
    }
    if (key === 'Arab') {
      ensureExtraScriptFontsLoaded('Arab');
      return preferNastaliq(langHint) ? 'Noto Nastaliq Urdu' :
          (EXTRA_SCRIPT_FONTS.Arab ? EXTRA_SCRIPT_FONTS.Arab[0] : 'Noto Naskh Arabic');
    }
    if (key && Object.prototype.hasOwnProperty.call(EXTRA_SCRIPT_FONTS, key)) {
      ensureExtraScriptFontsLoaded(key);
      return EXTRA_SCRIPT_FONTS[key][0];
    }
  }
  const sc = scriptTagForRuleset(rulesetId);
  if (sc === 'Deva') {
    return DEVA_FONTS[0];
  }
  if (sc === 'Arab') {
    ensureExtraScriptFontsLoaded('Arab');
    return preferNastaliq(langHint) ? 'Noto Nastaliq Urdu' :
        (EXTRA_SCRIPT_FONTS.Arab ? EXTRA_SCRIPT_FONTS.Arab[0] : 'Noto Naskh Arabic');
  }
  if (sc && Object.prototype.hasOwnProperty.call(EXTRA_SCRIPT_FONTS, sc)) {
    ensureExtraScriptFontsLoaded(sc);
    return EXTRA_SCRIPT_FONTS[sc][0];
  }
  return 'Noto Sans';
}

// Single boundary anchor EDGE (§6.2): matches start-of-string on the left and
// end-of-string on the right in lookbehind=, lookahead=, <reject match=>, and
// <pattern> declarations.
const EDGE_ANCHOR_INFO = {
  title: 'EDGE',
  badge: 'String-boundary anchor (§6.2)',
  body:
      'Matches the start of the text on the left and the end of the text on the right (direction is unambiguous from context). Allowed in lookbehind=, lookahead=, <reject match=>, and <pattern> declarations; forbidden in <set>, [...], <char>, <keep match=>, <replace match=>, <accept match=>, and to=. Cannot carry ?, *, or +.',
  example:
      'lookahead="standalone | EDGE" (or <pattern id="boundary" match="standalone | EDGE"/>) drops word-final ◌् [VIRAMA] in जगत् [JA GA TA VIRAMA] before । [DANDA], before a space, and at the end of the text; <reject match="EDGE combining_mark"/> refuses a leading combining mark.',
};

/**
 * Tells whether an attribute allows the `EDGE` boundary anchor (§6.2):
 * `lookbehind`, `lookahead`, `<pattern match=>`, and `<reject match=>` (when at
 * least one side has no `lookbehind` / `lookahead` of its own).
 * @param {string} tagName
 * @param {string} attrName
 * @param {boolean=} tagHasLb
 * @param {boolean=} tagHasLa
 * @return {boolean}
 */
function allowsEdgeAnchor(
    tagName, attrName, tagHasLb = false, tagHasLa = false) {
  if (attrName === 'lookbehind' || attrName === 'lookahead') return true;
  if (attrName === 'match' && tagName === 'pattern') return true;
  return attrName === 'match' && tagName === 'reject' &&
      !(tagHasLb && tagHasLa);
}

/**
 * Renders a compact character grid in the script's top font inside
 * `#tooltip-popover` when the set or range contains a reasonable number of
 * characters (`1..256`).
 * @param {*} ranges
 * @param {*} rulesetId
 * @return {string}
 */
function renderSetCharsPreviewHtml(ranges, rulesetId) {
  if (!ranges || !ranges.length || !Orth.setCps) return '';
  const cps = Orth.setCps(ranges, MAX_TOOLTIP_SET_CHARS);
  if (!cps || !cps.length) return '';
  const topFont = topFontForCps(cps, rulesetId);
  const sc = scriptTagForRuleset(rulesetId);
  const tokFn = Orth.shortCharToken || Orth.shortCharName;
  const chips = cps.map(cp => {
    const tok = tokFn(cp, sc);
    const tip = `${tok} · ${cpTooltipText(cp)}`;
    if (isInvisibleFormatOrSpaceCp(cp)) {
      return `<span class="set-char-chip is-ctrl" title="${escapeHtml(tip)}">${
          escapeHtml(tok)}</span>`;
    }
    const ch = escapeHtml(String.fromCodePoint(cp));
    const cpHex = Orth.hex4(cp);
    if (Orth.isMark(cp)) {
      return `<span class="set-char-chip is-mark" data-cp="${cpHex}" title="${
          escapeHtml(tip)}">\u25CC${ch}</span>`;
    }
    return `<span class="set-char-chip" data-cp="${cpHex}" title="${
        escapeHtml(tip)}">${ch}</span>`;
  });
  const countLabel = cps.length === 1 ?
      '1 character' :
      `${numFmt.format(cps.length)} characters`;
  return `<div class="tooltip-chars-head">` +
      `<span class="tooltip-chars-label">${countLabel}</span>` +
      `<span class="tooltip-chars-font">${escapeHtml(topFont)}</span>` +
      `</div>` +
      `<div class="tooltip-chars-grid" style="font-family: '${
             escapeHtml(topFont)}', sans-serif;">${chips.join('')}</div>`;
}

function formatRangeEndpointDesc(cp, scriptTag) {
  const tok = (Orth.shortCharToken || Orth.shortCharName)(cp, scriptTag);
  if (isInvisibleFormatOrSpaceCp(cp)) return `[${tok}]`;
  if (Orth.isMark(cp)) return `\u25CC${String.fromCodePoint(cp)} [${tok}]`;
  return `${String.fromCodePoint(cp)} [${tok}]`;
}

/**
 * Resolves the character range `[lo - hi]` around a `-` at UTF-16 offset
 * `dashOff` inside `sourceText` (either inside `[...]` in `<orthography>` XML
 * or inside an LGR `XXXX-YYYY` range) and builds its tooltip preview card.
 * @param {string} sourceText
 * @param {number} dashOff
 * @param {string} rulesetId
 * @return {*}
 */
function resolveRangeInfoAtDash(sourceText, dashOff, rulesetId) {
  if (typeof sourceText !== 'string' || dashOff < 0 ||
      dashOff >= sourceText.length || sourceText[dashOff] !== '-') {
    return null;
  }
  const scriptTag = scriptTagForRuleset(rulesetId);

  let openBr = -1;
  for (let i = dashOff - 1; i >= 0; i--) {
    const ch = sourceText[i];
    if (ch === ']' || ch === '"' || ch === '\'' || ch === '<' || ch === '>')
      break;
    if (ch === '[' && (i === 0 || sourceText[i - 1] !== '\\')) {
      openBr = i;
      break;
    }
  }
  let closeBr = -1;
  if (openBr >= 0) {
    for (let i = dashOff + 1; i < sourceText.length; i++) {
      const ch = sourceText[i];
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '"' || ch === '\'' || ch === '<' || ch === '>') break;
      if (ch === ']') {
        closeBr = i;
        break;
      }
    }
  }

  if (openBr >= 0 && closeBr > dashOff) {
    const body = sourceText.slice(openBr + 1, closeBr);
    const relDash = dashOff - (openBr + 1);
    const tokens = [];
    let i = 0;
    while (i < body.length) {
      if (/\s/.test(body[i])) {
        i++;
        continue;
      }
      if (body[i] === '-') {
        tokens.push({kind: 'dash', pos: i});
        i++;
        continue;
      }
      const uPlusM = /^U\+([0-9A-Fa-f]{4,6})\b/.exec(body.slice(i));
      if (uPlusM) {
        const cp = parseInt(uPlusM[1], 16);
        tokens.push({kind: 'atom', cp, raw: uPlusM[0]});
        i += uPlusM[0].length;
        continue;
      }
      if (body[i] === '\\') {
        const escM =
            /^\\(?:u([0-9A-Fa-f]{4})|U([0-9A-Fa-f]{8}))/.exec(body.slice(i));
        if (!escM) return null;
        const cp = parseInt(escM[1] || escM[2], 16);
        tokens.push({kind: 'atom', cp, raw: escM[0]});
        i += escM[0].length;
        continue;
      }
      if (/[A-Z]/.test(body[i])) {
        const nmM = /^[A-Z][A-Z0-9_]*/.exec(body.slice(i));
        const name = nmM[0];
        let cp = null;
        try {
          cp = Orth.resolveUnicodeCharName ?
              Orth.resolveUnicodeCharName(
                  name, scriptTag, {allowDefer: false}) :
              null;
        } catch (_) {
          cp = null;
        }
        if (typeof cp !== 'number') return null;
        tokens.push({kind: 'atom', cp, raw: name});
        i += name.length;
        continue;
      }
      const cp = body.codePointAt(i);
      const step = cp > 0xFFFF ? 2 : 1;
      if (cp === 0x25CC && i + step < body.length) {
        const nextCp = body.codePointAt(i + step);
        if (Orth.isMark(nextCp)) {
          const nextStep = nextCp > 0xFFFF ? 2 : 1;
          tokens.push({
            kind: 'atom',
            cp: nextCp,
            raw: body.slice(i, i + step + nextStep),
          });
          i += step + nextStep;
          continue;
        }
      }
      tokens.push({kind: 'atom', cp, raw: body.slice(i, i + step)});
      i += step;
    }

    for (let t = 0; t < tokens.length; t++) {
      if (tokens[t].kind === 'atom' && t + 2 < tokens.length &&
          tokens[t + 1].kind === 'dash' && tokens[t + 2].kind === 'atom') {
        const loTok = tokens[t];
        const dashTok = tokens[t + 1];
        const hiTok = tokens[t + 2];
        if (dashTok.pos === relDash) {
          if (loTok.cp < 0 || loTok.cp > hiTok.cp || hiTok.cp > 0x10FFFF ||
              (loTok.cp <= 0xDFFF && hiTok.cp >= 0xD800)) {
            return null;
          }
          const count = hiTok.cp - loTok.cp + 1;
          const spaced = loTok.raw.length > 1 || hiTok.raw.length > 1;
          return {
            title: spaced ? `[${loTok.raw} - ${hiTok.raw}]` :
                            `[${loTok.raw}-${hiTok.raw}]`,
            badge: `U+${Orth.hex4(loTok.cp)}–U+${Orth.hex4(hiTok.cp)}`,
            body: '',
            example: `Range from ${
                formatRangeEndpointDesc(loTok.cp, scriptTag)} to ${
                formatRangeEndpointDesc(hiTok.cp, scriptTag)} (${
                numFmt.format(count)} character${count === 1 ? '' : 's'}).`,
            charsHtml:
                renderSetCharsPreviewHtml([[loTok.cp, hiTok.cp]], rulesetId),
          };
        }
        t += 2;
      }
    }
    return null;
  }

  // LGR `<class>0915-0939</class>` (क–ह) hex range outside `[...]`
  const leftM = /([0-9A-Fa-f]{4,6})$/.exec(
      sourceText.slice(Math.max(0, dashOff - 6), dashOff));
  const rightM =
      /^([0-9A-Fa-f]{4,6})/.exec(sourceText.slice(dashOff + 1, dashOff + 7));
  if (leftM && rightM) {
    const lo = parseInt(leftM[1], 16);
    const hi = parseInt(rightM[1], 16);
    if (!Number.isNaN(lo) && !Number.isNaN(hi) && lo >= 0 && lo <= hi &&
        hi <= 0x10FFFF && !(lo <= 0xDFFF && hi >= 0xD800)) {
      const count = hi - lo + 1;
      return {
        title: `${leftM[1].toUpperCase()}-${rightM[1].toUpperCase()}`,
        badge: `U+${Orth.hex4(lo)}–U+${Orth.hex4(hi)}`,
        body: '',
        example: `Range from ${formatRangeEndpointDesc(lo, scriptTag)} to ${
            formatRangeEndpointDesc(hi, scriptTag)} (${
            numFmt.format(count)} character${count === 1 ? '' : 's'}).`,
        charsHtml: renderSetCharsPreviewHtml([[lo, hi]], rulesetId),
      };
    }
  }
  return null;
}

/**
 * Resolves an inline `[...]` character set when the user clicks `[` or `]`
 * inside `value`, `lookbehind`, `match`, or `lookahead`.
 * @param {string} sourceText
 * @param {number} brOff
 * @param {string} rulesetId
 * @return {?Object}
 */
function resolveBracketSetInfoAtOffset(sourceText, brOff, rulesetId) {
  if (typeof sourceText !== 'string' || brOff < 0 ||
      brOff >= sourceText.length ||
      (sourceText[brOff] !== '[' && sourceText[brOff] !== ']')) {
    return null;
  }
  let openBr = -1;
  let closeBr = -1;
  if (sourceText[brOff] === '[') {
    openBr = brOff;
    for (let i = brOff + 1; i < sourceText.length; i++) {
      const ch = sourceText[i];
      if (ch === '"' || ch === '\'' || ch === '<' || ch === '>' || ch === '[') {
        break;
      }
      if (ch === ']') {
        closeBr = i;
        break;
      }
    }
  } else {
    closeBr = brOff;
    for (let i = brOff - 1; i >= 0; i--) {
      const ch = sourceText[i];
      if (ch === '"' || ch === '\'' || ch === '<' || ch === '>' || ch === ']') {
        break;
      }
      if (ch === '[') {
        openBr = i;
        break;
      }
    }
  }
  if (openBr < 0 || closeBr <= openBr) return null;

  let attrName = '';
  const tagLt = sourceText.lastIndexOf('<', openBr);
  if (tagLt >= 0 && sourceText.indexOf('>', tagLt) > openBr) {
    const pre = sourceText.slice(tagLt, openBr + 1);
    const am = /([A-Za-z_:][-A-Za-z0-9._:]*)\s*=\s*["'][^"']*$/.exec(pre);
    if (am) attrName = am[1];
  }
  if (attrName === 'to') return null;

  const scriptTag = scriptTagForRuleset(rulesetId);
  const rawBody = sourceText.slice(openBr + 1, closeBr);
  const canonExpr =
      canonicalizeAttrExprFromNativeChars(`[${rawBody}]`, scriptTag)
          .replace(/&/g, '&amp;')
          .replace(/"/g, '&quot;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
  let ranges = null;
  try {
    const miniXml =
        `<orthography id="${scriptTag || 'Deva'}" unicodeVersion="17.0"><definitions><set id="b" value="${
            canonExpr}"/></definitions></orthography>`;
    const p = Orth.parseOrthography(miniXml, {script: scriptTag});
    const c = p && p.orth ? Orth.compile([p.orth], {script: scriptTag}) : null;
    const got = c && c.ok && c.ruleset ? c.ruleset.classes.get('b') : null;
    if (Array.isArray(got) && got.length > 0) {
      ranges = got;
    }
  } catch (_) {
    ranges = null;
  }
  if (!ranges) return null;

  const count = Orth.setSize(ranges);
  const compactBody = rawBody.replace(/\s+/g, ' ').trim();
  const title = compactBody.length <= 44 ? `[${compactBody}]` :
                                           `[${compactBody.slice(0, 41)}…]`;
  const desc = count === 1 ? 'Resolves to 1 character.' :
                             `Resolves to ${numFmt.format(count)} characters.`;
  return {
    title,
    badge: attrName === 'value' ? 'Character Set (§6.1)' :
                                  'Inline Set (§6.1–§6.2)',
    body: '',
    example: desc,
    charsHtml: renderSetCharsPreviewHtml(ranges, rulesetId),
  };
}

/**
 * Resolves a `[sc=..., gc=..., jt=...]` Unicode property expression at `propOff`
 * inside `<set value="..."/>` into a tooltip preview card.
 * @param {string} sourceText
 * @param {number} propOff
 * @param {string} rulesetId
 * @return {?Object}
 */
function resolvePropSetInfoAtOffset(sourceText, propOff, rulesetId) {
  if (typeof sourceText !== 'string' || propOff < 0 ||
      propOff >= sourceText.length || !Orth.resolveUnicodePropertyExpr) {
    return null;
  }
  let openBr = -1;
  let closeBr = -1;
  if (sourceText[propOff] === '[') {
    openBr = propOff;
  } else {
    for (let i = propOff; i >= 0; i--) {
      const ch = sourceText[i];
      if (ch === '"' || ch === '\'' || ch === '<' || ch === '>') break;
      if (ch === ']' && i < propOff) break;
      if (ch === '[') {
        openBr = i;
        break;
      }
    }
  }
  if (openBr < 0) return null;
  for (let i = Math.max(openBr + 1, propOff); i < sourceText.length; i++) {
    const ch = sourceText[i];
    if (ch === '"' || ch === '\'' || ch === '<' || ch === '>' || ch === '[') {
      break;
    }
    if (ch === ']') {
      closeBr = i;
      break;
    }
  }
  if (closeBr <= openBr) return null;

  let attrName = '';
  const tagLt = sourceText.lastIndexOf('<', openBr);
  if (tagLt >= 0 && sourceText.indexOf('>', tagLt) > openBr) {
    const pre = sourceText.slice(tagLt, openBr + 1);
    const am = /([A-Za-z_:][-A-Za-z0-9._:]*)\s*=\s*["'][^"']*$/.exec(pre);
    if (am) attrName = am[1];
  }
  if (attrName !== 'value') return null;

  const inner = sourceText.slice(openBr + 1, closeBr);
  if (!inner.includes('=')) return null;
  const comp = state.compiled && state.compiled.get(rulesetId);
  const uVer = (comp && comp.ok && comp.ruleset && comp.ruleset.unicodeVersion) ||
      Orth.UCD_PROPS_VERSION || '17.0';
  let resolved;
  try {
    resolved = Orth.resolveUnicodePropertyExpr(inner, {unicodeVersion: uVer});
  } catch (_) {
    return null;
  }
  const ranges = resolved && resolved.set;
  if (!ranges || ranges.length === 0) return null;
  const count = Orth.setSize(ranges);
  const predDesc = resolved.predicates
                       .map(p => `${p.propLabel} = ${p.longName} (${p.val})`)
                       .join(' ∩ ');
  const compact = `[${inner.replace(/\s+/g, ' ').trim()}]`;
  const desc = count === 1 ? 'Resolves to 1 character.' :
                             `Resolves to ${numFmt.format(count)} characters.`;
  return {
    title: compact.length <= 44 ? compact : `${compact.slice(0, 41)}…`,
    badge: `Unicode Property Set (§6.1 · UCD ${uVer})`,
    body: predDesc,
    example: desc,
    charsHtml: renderSetCharsPreviewHtml(ranges, rulesetId),
  };
}

function setUrlStatus(msg, statusClass) {
  elUrlStatus.textContent = msg;
  elUrlStatus.className = 'url-status' + (statusClass ? ' ' + statusClass : '');
}

function setStringsUrlStatus(msg, statusClass) {
  elStringsUrlStatus.textContent = msg;
  elStringsUrlStatus.className =
      'url-status strings-status' + (statusClass ? ' ' + statusClass : '');
}

function resolveFetchableUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  let u;
  try {
    u = new URL(trimmed);
  } catch (_) {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  if (u.hostname === 'docs.google.com') {
    const docMatch = /^\/document\/d\/([A-Za-z0-9_-]+)/.exec(u.pathname);
    if (docMatch) {
      return `https://docs.google.com/document/d/${
          docMatch[1]}/export?format=txt`;
    }
  }
  return u.toString();
}

function syncLoadQueryParam(urlStr) {
  try {
    const u = new URL(window.location.href);
    if (urlStr)
      u.searchParams.set('load', urlStr);
    else
      u.searchParams.delete('load');
    // Also clean up the legacy `?url=` alias so generatePermalink does not
    // retain a stale URL that shadows pasted rulesets.
    u.searchParams.delete('url');
    window.history.replaceState(null, '', u.toString());
  } catch (_) { /* ignore file:// URLs */
  }
}

function syncTestsQueryParam(urlStr) {
  try {
    const u = new URL(window.location.href);
    if (urlStr)
      u.searchParams.set('tests', urlStr);
    else
      u.searchParams.delete('tests');
    window.history.replaceState(null, '', u.toString());
  } catch (_) { /* ignore file:// URLs */
  }
}

/**
 * Words a loader failure. `fetch()` rejects with a bare TypeError for CORS and
 * network failures alike; an HTTP status (thrown below as `HTTP 404`) is
 * neither.
 * @param {*} err
 * @return {string}
 */
function describeFetchError(err) {
  const msg = (err && err.message) || 'network';
  return /^HTTP \d+/.test(msg) ? `Fetch failed (${msg})` :
                                 `CORS / network error (${msg})`;
}


let rulesLoadSeq = 0;
let rulesAbortCtrl = null;
let stringsLoadSeq = 0;
let stringsAbortCtrl = null;

async function loadStringsFromUrl(rawUrl, opts) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return;
  const fetchUrl = resolveFetchableUrl(trimmed);
  if (!fetchUrl) {
    setStringsUrlStatus('Invalid URL (must use https://)', 'is-error');
    return;
  }
  const mySeq = ++stringsLoadSeq;
  if (stringsAbortCtrl) stringsAbortCtrl.abort();
  const ctrl =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
  stringsAbortCtrl = ctrl;
  setStringsUrlStatus('Fetching test strings…', '');
  try {
    const resp = await fetch(
        fetchUrl,
        Object.assign(
            {credentials: 'omit'}, ctrl ? {signal: ctrl.signal} : {}));
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const text = await resp.text();
    if (mySeq !== stringsLoadSeq) return;
    const entries = parseBatchStringsText(text, 'Loaded URL');
    if (entries.length === 0) {
      setStringsUrlStatus('No valid test strings found at URL', 'is-error');
      return;
    }
    const persisted = Boolean(opts && opts.persisted);
    const count = upsertCustomStrings(entries, {persisted});
    syncTestsQueryParam(trimmed);
    setStringsUrlStatus(
        `Loaded ${count} test string${count === 1 ? '' : 's'} at top of table`,
        'is-ok');
  } catch (err) {
    if ((err && err.name === 'AbortError') || mySeq !== stringsLoadSeq) return;
    setStringsUrlStatus(describeFetchError(err), 'is-error');
  }
}

/**
 * Forgets everything keyed by ruleset ids that are being replaced: drafts,
 * hide-comments bookkeeping, editor snapshots and undo/redo edit/jump entries.
 * Without this a re-used id (`url:hi_Deva`, `url:orthography_1`) keeps showing
 * the previous document's draft instead of the newly loaded XML.
 * @param {!Set<string>} ids
 */
function forgetRulesetEditorState(ids) {
  if (ids.size === 0) return;
  for (const id of ids) {
    delete state.edits[id];
    state.editedWhileHidden.delete(id);
    state.currentSnap.delete(id);
    state.seededDirtyUndo.delete(id);
    lastGoodAutoItems.delete(id);
    rulesetCommentCache.delete(id);
  }
  const keepEdit = e => !ids.has(e.rulesetId);
  const keepNav = e =>
      !(ids.has(e.before && e.before.selectedId) ||
        ids.has(e.after && e.after.selectedId));
  state.undoHistory = state.undoHistory.filter(keepEdit);
  state.redoHistory = state.redoHistory.filter(keepEdit);
  state.navHistory = state.navHistory.filter(keepNav);
  savePersistedEdits();
  if (traceCtx && ids.has(traceCtx.rulesetId)) hideTracePopover();
}

/**
 * Extracts `id` and `parent` from the first non-comment `<orthography ...>`
 * opening tag in `xml`.
 * @param {?string} xml
 * @return {{orthId: string, parent: string}}
 */
function extractOrthTagAttrs(xml) {
  const stripped = stripXmlCommentsAndPis(xml || '');
  const m = /<orthography\b([^>]*)>/.exec(stripped);
  if (!m) return {orthId: '', parent: ''};
  const idM = /\bid\s*=\s*["']([^"']+)["']/.exec(m[1]);
  const parM = /\bparent\s*=\s*["']([^"']+)["']/.exec(m[1]);
  return {
    orthId: idM ? idM[1].trim() : '',
    parent: parM ? parM[1].trim() : '',
  };
}

function buildBatchRootMap(items) {
  const batchRoots = new Map();
  const byLocale = new Map();
  const byScriptAndId = new Map();
  const byIdList = new Map();
  for (const item of items) {
    const uid = item.id || `url:${item.locale}`;
    const parsedAttrs = (!item.orthId || !item.parent) ?
        extractOrthTagAttrs(item.xml) :
        {orthId: '', parent: ''};
    const orthId = item.orthId || parsedAttrs.orthId;
    const parent = item.parent || parsedAttrs.parent;
    const scriptHint = item.script ||
        (Orth.inferIsoScriptFromHint &&
         (Orth.inferIsoScriptFromHint(parent) ||
          Orth.inferIsoScriptFromHint(item.locale))) ||
        '';
    if (item.locale && !byLocale.has(item.locale)) {
      byLocale.set(item.locale, uid);
    }
    if (orthId && !byLocale.has(orthId)) {
      byLocale.set(orthId, uid);
    }
    if (orthId) {
      if (!byIdList.has(orthId)) byIdList.set(orthId, []);
      byIdList.get(orthId).push({uid, orthId, parent, script: scriptHint});
      if (scriptHint) {
        const skKey = `${scriptHint}:${orthId}`;
        if (!byScriptAndId.has(skKey)) byScriptAndId.set(skKey, uid);
      }
    }
    const m = /^und_([A-Za-z]{4})$/.exec(item.locale);
    if (m) {
      const sc = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase();
      batchRoots.set(sc, uid);
    } else if (
        !parent && orthId &&
        (Orth.isSupportedIsoScript ? Orth.isSupportedIsoScript(orthId) :
                                     /^[A-Z][a-z]{3}$/.test(orthId))) {
      if (!batchRoots.has(orthId)) batchRoots.set(orthId, uid);
    }
  }
  batchRoots._byLocale = byLocale;
  batchRoots._byScriptAndId = byScriptAndId;
  batchRoots._byIdList = byIdList;
  return batchRoots;
}

function resolveBatchParentId(item, batchRoots) {
  const parsedAttrs = (!item || (item.orthId && item.parent)) ?
      {orthId: '', parent: ''} :
      extractOrthTagAttrs(item.xml);
  const orthId = (item && item.orthId) || parsedAttrs.orthId;
  const parent = (item && item.parent) || parsedAttrs.parent;
  const itemScript = (item && item.script) || '';
  if (parent) {
    if (batchRoots && itemScript && batchRoots._byScriptAndId &&
        batchRoots._byScriptAndId.has(`${itemScript}:${parent}`)) {
      return batchRoots._byScriptAndId.get(`${itemScript}:${parent}`);
    }
    if (batchRoots && batchRoots._byIdList && batchRoots._byIdList.has(parent)) {
      const cands = batchRoots._byIdList.get(parent);
      if (cands.length === 1) return cands[0].uid;
      if (itemScript) {
        const hit = cands.find(c => c.script === itemScript);
        if (hit) return hit.uid;
      }
      return cands[0].uid;
    }
    if (batchRoots && batchRoots._byLocale &&
        batchRoots._byLocale.has(parent)) {
      return batchRoots._byLocale.get(parent);
    }
    if (state.byId.has(parent)) return parent;
    // Prefer Proposal group roots/parents over References/Snippets when
    // multiple bundled rulesets share the same `<orthography id="...">`.
    const orderedRulesets = state.rulesets.slice().sort(
        (a, b) => (a.group === 'Proposal' ? 0 : 1) -
            (b.group === 'Proposal' ? 0 : 1));
    for (const r of orderedRulesets) {
      const comp = state.compiled && state.compiled.get(r.id);
      if (comp && comp.ok && comp.ruleset && comp.ruleset.id === parent) {
        if (!itemScript || comp.ruleset.script === itemScript) return r.id;
      }
      const rAttrs = extractOrthTagAttrs(r.originalXml);
      if (rAttrs.orthId === parent) return r.id;
    }
  }
  if (/^und(?:_|$)/i.test((item && item.locale) || '') ||
      (!parent && orthId &&
       (Orth.isSupportedIsoScript ? Orth.isSupportedIsoScript(orthId) :
                                    /^[A-Z][a-z]{3}$/.test(orthId)))) {
    return null;
  }
  const sc = (item && item.script) ||
      (Orth.inferIsoScriptFromHint &&
       Orth.inferIsoScriptFromHint((item && item.locale) || '')) ||
      '';
  if (!sc) return null;
  if (batchRoots.has(sc)) return batchRoots.get(sc);
  if (state.byId.has(`und_${sc}`)) return `und_${sc}`;
  return null;
}

function registerExtractedOrthographies(extracted, sourceLabel, opts) {
  const standalone = Boolean(opts && opts.standalone);
  // Remove previous URL-loaded rulesets first so repeated loads replace
  // cleanly, together with the editor state keyed by their ids.
  forgetRulesetEditorState(
      new Set(state.rulesets.filter(r => r.group === 'Loaded from URL')
                  .map(r => r.id)));
  state.rulesets = state.rulesets.filter(r => r.group !== 'Loaded from URL');
  state.byId.clear();
  for (const r of state.rulesets) state.byId.set(r.id, r);

  // Assign chain-qualified UI ids so sibling short child ids (`id="sd"`
  // under `parent="Deva"` vs `parent="Arab"`) resolve without collision.
  const enriched = extracted.map(item => {
    const attrs = extractOrthTagAttrs(item.xml);
    const orthId = item.orthId || attrs.orthId || '';
    const parent = item.parent || attrs.parent || '';
    const script = item.script || '';
    const qualified = (parent && orthId && script && !orthId.includes('_')) ?
        `${orthId}_${script}` :
        (item.locale || orthId || 'orthography');
    return Object.assign({}, item, {
      orthId,
      parent,
      id: `url:${qualified}`,
    });
  });

  const seenUiIds = new Set();
  for (let idx = 0; idx < enriched.length; idx++) {
    let cid = enriched[idx].id;
    if (seenUiIds.has(cid) || state.byId.has(cid)) {
      cid = `${cid}_${idx + 1}`;
    }
    enriched[idx].id = cid;
    seenUiIds.add(cid);
  }

  const batchRoots = standalone ? new Map() : buildBatchRootMap(enriched);
  const byUiId = new Map(enriched.map(it => [it.id, it]));
  const lookupParentMeta = (parId, curItem) => {
    const sc = (curItem && curItem.script) || '';
    if (sc && batchRoots._byScriptAndId &&
        batchRoots._byScriptAndId.has(`${sc}:${parId}`)) {
      return byUiId.get(batchRoots._byScriptAndId.get(`${sc}:${parId}`)) || null;
    }
    const resolvedUid = resolveBatchParentId(
        {orthId: '', parent: parId, script: sc, xml: ''}, batchRoots);
    return (resolvedUid && (byUiId.get(resolvedUid) || state.byId.get(resolvedUid))) ||
        null;
  };
  const seenChainKeys = new Set();
  const duplicateChains = [];

  const addedIds = [];
  enriched.forEach((item, idx) => {
    const baseId = item.id;
    const parent = standalone ? null : resolveBatchParentId(item, batchRoots);
    const chainKey = Orth.inheritanceChainKey ?
        Orth.inheritanceChainKey(item, lookupParentMeta) :
        `${item.parent || ''}/${item.orthId || item.locale}`;
    if (chainKey && seenChainKeys.has(chainKey)) {
      duplicateChains.push(chainKey);
    } else if (chainKey) {
      seenChainKeys.add(chainKey);
    }
    const dispLocale =
        (item.parent && item.orthId && item.script && !item.orthId.includes('_')) ?
        `${item.orthId}_${item.script}` :
        item.locale;

    const orthDispId = item.orthId || dispLocale;

    const meta = {
      id: baseId,
      file: `${dispLocale}.xml`,
      label: `${orthDispId} (${standalone ? 'Imported' : 'URL'})`,
      system: standalone ? 'Imported' : 'Loaded',
      lang: dispLocale,
      group: 'Loaded from URL',
      parent,
      description: `Loaded from ${sourceLabel}`,
      originalXml: item.xml,
    };
    state.rulesets.push(meta);
    state.byId.set(meta.id, meta);
    addedIds.push(meta.id);
  });

  if (duplicateChains.length > 0 && typeof console !== 'undefined') {
    console.warn(
        'Duplicate <orthography> inheritance chain loaded:',
        duplicateChains.join(', '));
  }

  for (const aid of addedIds) {
    if (aid.includes('Deva') || addedIds.length <= 8) state.checkedIds.add(aid);
  }
  if (addedIds.length > 0) state.selectedId = addedIds[0];

  recompileAll();
  refreshDerivedTestStrings();
  populateFilterDropdowns();
  renderRulesetList();
  renderEditorPanel(true);
  renderComparisonTable();
  return addedIds.length;
}

function migrateLegacyOrthographyXml(rawXml, opts = {}) {
  let inferredScript = null;
  const noteCpScript = cp => {
    if (!inferredScript && cp >= 0x80 && Orth.inferIsoScriptFromCp) {
      inferredScript = Orth.inferIsoScriptFromCp(cp) || null;
    }
  };
  const convertLegacyBracket = body => {
    if (body.includes('=')) return '[' + body + ']';
    if (!Orth.shortCharToken) return '[' + body + ']';
    const cps = Array.from(body, ch => ch.codePointAt(0));
    let i = 0;
    const out = [];
    const isWs = c => c === 0x20 || c === 0x09 || c === 0x0A || c === 0x0D;
    const isUp = c => c >= 0x41 && c <= 0x5A;
    const isCont = c =>
        (c >= 0x41 && c <= 0x5A) || (c >= 0x30 && c <= 0x39) || c === 0x5F;
    const readEnd = () => {
      const c0 = cps[i];
      if (c0 === 0x55 && i + 1 < cps.length && cps[i + 1] === 0x2B) {
        const rawRest = cps.slice(i).map(x => String.fromCodePoint(x)).join('');
        const m = /^U\+([0-9A-Fa-f]{4,6})(?![0-9A-Za-z_])/.exec(rawRest);
        if (m) {
          i += m[0].length;
          const parsedCp = parseInt(m[1], 16);
          noteCpScript(parsedCp);
          return {cp: parsedCp, tok: 'U+' + Orth.hex4(parsedCp)};
        }
      }
      if (c0 === 0x5C && i + 1 < cps.length &&
          (cps[i + 1] === 0x75 || cps[i + 1] === 0x55)) {
        const rawRest = cps.slice(i).map(x => String.fromCodePoint(x)).join('');
        const m = /^\\(?:u([0-9A-Fa-f]{4})|U([0-9A-Fa-f]{8}))/.exec(rawRest);
        if (m) {
          i += m[0].length;
          const parsedCp = parseInt(m[1] || m[2], 16);
          noteCpScript(parsedCp);
          return {cp: parsedCp, tok: 'U+' + Orth.hex4(parsedCp)};
        }
        const badM = /^\\[uU][0-9A-Za-z_]*/.exec(rawRest);
        if (badM) {
          i += badM[0].length;
          return {cp: null, tok: badM[0]};
        }
      }
      if (isUp(c0)) {
        let end = i + 1;
        while (end < cps.length && isCont(cps[end])) end++;
        if (!(end < cps.length && cps[end] >= 0x61 && cps[end] <= 0x7A)) {
          const tok =
              cps.slice(i, end).map(x => String.fromCodePoint(x)).join('');
          i = end;
          return {cp: null, tok};
        }
      }
      // Skip U+25CC (DOTTED CIRCLE) when followed by a combining mark, as the
      // ◌+mark notation is a display artifact of Native chars mode and the mark
      // alone is what the expression means. Mirrors L1652-1657 and L5131-5143.
      if (c0 === 0x25CC && i + 1 < cps.length && Orth.isMark(cps[i + 1])) {
        i++;
        return readEnd();
      }
      i++;
      noteCpScript(c0);
      const tok = Orth.shortCharToken(c0, inferredScript || undefined);
      return {
        cp: c0,
        tok: /^[A-Z][A-Z0-9_]*$/.test(tok) ? tok : 'U+' + Orth.hex4(c0),
      };
    };
    while (i < cps.length) {
      if (isWs(cps[i])) {
        i++;
        continue;
      }
      const a = readEnd();
      let ws = i;
      while (ws < cps.length && isWs(cps[ws])) ws++;
      if (ws < cps.length && cps[ws] === 0x2D) {
        let after = ws + 1;
        while (after < cps.length && isWs(cps[after])) after++;
        if (after < cps.length && cps[after] !== 0x2D) {
          i = after;
          const b = readEnd();
          if (a.cp !== null && b.cp !== null && a.cp + 1 === b.cp) {
            out.push(a.tok, b.tok);
          } else {
            out.push(`${a.tok} - ${b.tok}`);
          }
          continue;
        }
      }
      out.push(a.tok);
    }
    return '[' + out.join(' ') + ']';
  };
  let legacyScript = null;
  let legacyLocale = null;
  const migrateMarkup = xml =>
      xml.replace(
             /(<orthography\b)([^>]*?)(\/?>)/,
             (m, tag, attrs, close) => {
               const scriptM = /\bscript\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(attrs);
               const locM = /\blocale\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(attrs);
               if (scriptM) legacyScript = scriptM[1] !== undefined ? scriptM[1] : scriptM[2];
               if (locM) legacyLocale = locM[1] !== undefined ? locM[1] : locM[2];
               if (!legacyScript && !legacyLocale) return m;
               const stripped = attrs.replace(/\b(?:script|locale)\s*=\s*(?:"[^"]*"|'[^']*')\s*/g, '');
               return `${tag}${stripped}${close}`;
             })
          .replace(/<(\/?)charSet\b/g, '<$1set')
          .replace(/<(\/?)wellFormedness\b/g, '<$1validation')
          .replace(/<(\/?)visualNormalization\b/g, '<$1visual')
          .replace(/<(\/?)readingNormalization\b/g, '<$1reading')
          .replace(/<(\/?)indexNormalization\b/g, '<$1matching')
          .replace(/<(\/?)rewrite\b/g, '<$1replace')
          .replace(
              /<(keep|replace|reject)\b([^>]*?)(\/?>)/g,
              (_, tag, attrs, close) => `<${tag}${
                  attrs.replace(/\b(?:before|left)(\s*=)/g, 'lookbehind$1')
                      .replace(
                          /\b(?:after|right)(\s*=)/g, 'lookahead$1')}${close}`)
          .replace(/<pattern\b([^>]*?)\bvalue(\s*=)/g, '<pattern$1match$2')
          // Migrate legacy separate START / END anchors to single EDGE (§6.2).
          // An <accept> spans the whole text anyway, so its anchors are simply
          // dropped.
          .replace(
              /<(pattern|keep|replace|reject|accept)\b([^>]*?)(\/?>)/g,
              (_, tag, attrs, close) => `<${tag}${
                  attrs.replace(
                      /(\b(?:lookbehind|match|lookahead)\s*=\s*)(["'])([\s\S]*?)\2/g,
                      (_m, pre, quote, val) => pre + quote +
                          (tag === 'accept' ?
                               val.replace(/^\s*START\b\s*/, '')
                                   .replace(/\s*\bEND\s*$/, '') :
                               val.replace(/\b(?:START|END)\b/g, 'EDGE')) +
                          quote)}${close}`)
          .replace(
              /<(reject|accept)\b([^>]*?)\s+description\s*=\s*(?:"[^"]*"|'[^']*')([^>]*?)(\/?>)/g,
              '<$1$2$3$4')
          .replace(
              /<(keep|reject|accept|replace)\b([^>]*?)\s+id\s*=\s*(?:"[^"]*"|'[^']*')([^>]*?)(\/?>)/g,
              '<$1$2$3$4')
          .replace(
              /(<set\b[^>]*?\bvalue\s*=\s*)(["'])([\s\S]*?)\2/g,
              (_, pre, quote, val) => {
                let depth = 0;
                let out = '';
                for (let i = 0; i < val.length; i++) {
                  const ch = val[i];
                  if (ch === '\\' && i + 1 < val.length) {
                    out += ch + val[++i];
                    continue;
                  }
                  if (ch === '[')
                    depth++;
                  else if (ch === ']' && depth > 0)
                    depth--;
                  const isUPlus = i > 0 &&
                      (val[i - 1] === 'U' || val[i - 1] === 'u') &&
                      (i === 1 || !/[0-9A-Za-z_]/.test(val[i - 2])) &&
                      /^[0-9A-Fa-f]{4,6}(?![0-9A-Za-z_])/.test(
                          val.slice(i + 1));
                  out += (depth === 0 && ch === '+' && !isUPlus) ? '|' : ch;
                }
                const upgraded = out
                    .replace(/(?:\\p)?\{([^}]*=[^}]*)\}/g, '[$1]')
                    .replace(/\[([^\]]*)\]/g, (m, b) => convertLegacyBracket(b));
                return pre + quote + upgraded + quote;
              })
          .replace(
              /(\b(?:lookbehind|match|lookahead)\s*=\s*)(["'])([\s\S]*?)\2/g,
              (_, pre, quote, val) => pre + quote +
                  val.replace(
                      /\[([^\]]*)\]/g, (_m, b) => convertLegacyBracket(b)) +
                  quote)
          .replace(
              /(\b(?:value|lookbehind|match|lookahead|to)\s*=\s*)(["'])([\s\S]*?)\2/g,
              (_, pre, quote, val) => {
                let up = val.replace(
                    /\\(?:u([0-9A-Fa-f]{4})|U([0-9A-Fa-f]{8}))/g,
                    (_m, h4, h8) =>
                        ' U+' + Orth.hex4(parseInt(h4 || h8, 16)) + ' ');
                // cleanup double spaces and leading/trailing spaces
                up = up.replace(/ +/g, ' ').replace(/^ | $/g, '');
                return pre + quote + up + quote;
              });
  // Comments are prose: a `<keep>` mentioned in one is not an element.
  const markupConverted = String(rawXml)
                              .split(/(<!--[\s\S]*?-->)/g)
                              .map((part, i) => {
                                if (i % 2 === 1) return part;
                                for (const ch of part)
                                  noteCpScript(ch.codePointAt(0));
                                return migrateMarkup(part);
                              })
                              .join('');
  let migrated = canonicalizeNativeCharsInXml(
      markupConverted, inferredScript || undefined);
  // Resolve pre-Snapshot-16 1-character <set id="x" value="[TOK]"/> references
  // and lowercase Unicode character names inside <replace ... to="..."/>.
  const singleCharSetTok = new Map();
  const aliasSetTok = new Map();
  const setScanSrc = migrated.replace(/<!--[\s\S]*?-->/g, '');
  const setTagRe = /<set\b((?:"[^"]*"|'[^']*'|[^>"'<])*?)\/?>/g;
  let stm;
  while ((stm = setTagRe.exec(setScanSrc)) !== null) {
    const idM = /\bid\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(stm[1]);
    const valM = /\bvalue\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(stm[1]);
    const sid = idM ? (idM[1] !== undefined ? idM[1] : idM[2]).trim() : '';
    const sval = valM ? (valM[1] !== undefined ? valM[1] : valM[2]).trim() : '';
    if (!/^[a-z][a-z0-9_]*$/.test(sid) || !sval) continue;
    const unbr = sval.startsWith('[') && sval.endsWith(']') ?
        sval.slice(1, -1).trim() :
        sval;
    if (/^(?:[A-Z][A-Z0-9_]*|U\+[0-9A-Fa-f]{4,6})$/.test(unbr)) {
      singleCharSetTok.set(sid, unbr);
    } else if (/^[a-z][a-z0-9_]*$/.test(unbr)) {
      aliasSetTok.set(sid, unbr);
    }
  }
  for (const [aid, target] of aliasSetTok.entries()) {
    let cur = target;
    let guard = 0;
    while (aliasSetTok.has(cur) && guard++ < 16) cur = aliasSetTok.get(cur);
    if (singleCharSetTok.has(cur)) {
      singleCharSetTok.set(aid, singleCharSetTok.get(cur));
    }
  }
  migrated =
      migrated.split(/(<!--[\s\S]*?-->)/g)
          .map(
              (part, idx) => idx % 2 === 1 ?
                  part :
                  part.replace(
                      /(<replace\b[^>]*?\bto\s*=\s*)(["'])([\s\S]*?)\2/g,
                      (_m, pre, quote, val) => {
                        const mapped =
                            val.trim()
                                .split(/\s+/)
                                .filter(Boolean)
                                .map(t => {
                                  if (singleCharSetTok.has(t)) {
                                    return singleCharSetTok.get(t);
                                  }
                                  if (/^[a-z][a-z0-9_]*$/.test(t) &&
                                      Orth.resolveUnicodeCharName) {
                                    const up = t.toUpperCase();
                                    try {
                                      const cp = Orth.resolveUnicodeCharName(
                                          up, inferredScript || undefined,
                                          {allowDefer: false});
                                      if (typeof cp === 'number' && cp >= 0) {
                                        return up;
                                      }
                                    } catch (_) { /* keep t */
                                    }
                                  }
                                  return t;
                                })
                                .join(' ');
                        return pre + quote + mapped + quote;
                      }))
          .join('');
  migrated = migrated.replace(
      /(<orthography\b[^>]*>)([\s\S]*?)(<\/orthography\s*>)/g,
      (fullMatch, openTag, inner, closeTag) => {
        const noCmts = inner.replace(/<!--[\s\S]*?-->/g, '');
        if (/<definitions\b/.test(noCmts) ||
            !/<(?:set|pattern)\b/.test(noCmts)) {
          return fullMatch;
        }
        const tRe =
            /<!--[\s\S]*?-->|<(?:set|pattern)\b(?:"[^"]*"|'[^']*'|[^>"'<])*?(?:\/>|>\s*<\/(?:set|pattern)>)|<\/?[A-Za-z_:](?:"[^"]*"|'[^']*'|[^>"'<])*>/g;
        let firstDeclStart = -1;
        let lastDeclEnd = -1;
        let pendingCmtStart = -1;
        let prevEndPos = 0;
        let tm;
        while ((tm = tRe.exec(inner)) !== null) {
          const gap = inner.slice(prevEndPos, tm.index);
          const tok = tm[0];
          if (tok.startsWith('<!--')) {
            if (/\n[ \t]*\n/.test(gap) || pendingCmtStart < 0) {
              pendingCmtStart = tm.index;
            }
            prevEndPos = tm.index + tok.length;
            continue;
          }
          if (/\n[ \t]*\n/.test(gap)) {
            pendingCmtStart = -1;
          }
          if (/^<(?:set|pattern)\b/.test(tok)) {
            if (firstDeclStart < 0) {
              firstDeclStart = pendingCmtStart >= 0 ? pendingCmtStart : tm.index;
            }
            let endPos = tm.index + tok.length;
            const sameLineRest = /^[ \t]*<!--[^\n]*?-->/.exec(inner.slice(endPos));
            if (sameLineRest) endPos += sameLineRest[0].length;
            lastDeclEnd = endPos;
          }
          pendingCmtStart = -1;
          prevEndPos = tm.index + tok.length;
        }
        if (firstDeclStart < 0 || lastDeclEnd < firstDeclStart) {
          return fullMatch;
        }
        let lineStart = firstDeclStart;
        while (lineStart > 0 && inner[lineStart - 1] !== '\n') lineStart--;
        const beforeDecls = inner.slice(0, lineStart);
        const declSlice = inner.slice(lineStart, lastDeclEnd);
        const afterDecls = inner.slice(lastDeclEnd);
        const rawDeclLines = declSlice.replace(/^\n+|\n+$/g, '').split('\n');
        let minInd = Infinity;
        for (const ln of rawDeclLines) {
          if (!ln.trim()) continue;
          const mInd = /^[ \t]*/.exec(ln)[0].length;
          if (mInd < minInd) minInd = mInd;
        }
        if (!Number.isFinite(minInd)) minInd = 0;
        const indentedDecls =
            rawDeclLines.map(ln => ln.trim() ? '    ' + ln.slice(minInd) : '')
                .join('\n');
        const lead = beforeDecls.trim() ?
            `${beforeDecls.replace(/[ \t]*$/, '')}\n\n` :
            '\n';
        const trail = afterDecls.trim() ?
            `\n\n  ${afterDecls.trimStart()}` :
            '\n';
        return `${openTag}${lead}  <definitions>\n${
            indentedDecls}\n  </definitions>${trail}${closeTag}`;
      });
  const injectMissingMeta = Boolean(opts && opts.injectMissingMeta);
  const defaultId = (opts && opts.defaultId) || '';
  const defaultParent = (opts && opts.defaultParent) || '';
  if (injectMissingMeta || migrated !== String(rawXml)) {
    if (!legacyScript && !inferredScript && Orth.inferIsoScriptFromCp) {
      const bareBody = migrated.replace(/<!--[\s\S]*?-->/g, '');
      const attrRe =
          /\b(?:value|lookbehind|match|lookahead|to)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      let am;
      while ((am = attrRe.exec(bareBody)) !== null && !inferredScript) {
        const expr = am[1] !== undefined ? am[1] : am[2];
        const scPred = /\{[^}]*\bsc\s*=\s*([A-Z][a-z]{3})\b/.exec(expr);
        if (scPred && scPred[1] !== 'Zzzz' && scPred[1] !== 'Zinh' &&
            scPred[1] !== 'Zyyy') {
          inferredScript = scPred[1];
          break;
        }
        const cpM = /\bU\+([0-9A-Fa-f]{4,6})\b/.exec(expr);
        if (cpM) {
          const cp = parseInt(cpM[1], 16);
          if (cp >= 0x80) {
            const sc = Orth.inferIsoScriptFromCp(cp);
            if (sc && sc !== 'Zzzz' && sc !== 'Zinh' && sc !== 'Zyyy') {
              inferredScript = sc;
              break;
            }
          }
        }
        if (Orth.resolveUnicodeCharName) {
          const words = expr.match(/\b[A-Z][A-Z0-9_]{1,}\b/g) || [];
          for (const w of words) {
            if (w === 'SPACE' || w === 'ZWJ' || w === 'ZWNJ' || w === 'ZWSP' ||
                w === 'CGJ' || w === 'WJ' || w === 'NBSP') {
              continue;
            }
            try {
              const cp = Orth.resolveUnicodeCharName(
                  w, undefined, {allowDefer: false});
              if (typeof cp === 'number' && cp >= 0x80) {
                const sc = Orth.inferIsoScriptFromCp(cp);
                if (sc && sc !== 'Zzzz' && sc !== 'Zinh' && sc !== 'Zyyy') {
                  inferredScript = sc;
                  break;
                }
              }
            } catch (ex) {
              const uniqM =
                  /requires a script context\b[^[]*\[U\+([0-9A-Fa-f]{4,6})\]/
                      .exec(String(ex && ex.message || ''));
              if (uniqM) {
                const sc = Orth.inferIsoScriptFromCp(parseInt(uniqM[1], 16));
                if (sc && sc !== 'Zzzz' && sc !== 'Zinh' && sc !== 'Zyyy') {
                  inferredScript = sc;
                  break;
                }
              }
            }
          }
        }
      }
    }
    const scr = legacyScript || inferredScript || 'Deva';
    // Upgrade every <orthography> opening tag outside XML comments that lacks
    // id= / unicodeVersion= (or parent= for legacy child edits), and strip the
    // retired NFC opt-out attribute from legacy links/drafts.
    migrated = migrated.replace(
        /<!--[\s\S]*?-->|(<orthography\b)([^>]*?)(\/?>)/g,
        (m, tag, attrs, close) => {
          if (!tag) return m;
          const cleanAttrs =
              attrs.replace(/\s+\bapplyNfc\s*=\s*(?:"[^"]*"|'[^']*')/g, '');
          const hasId = /\bid\s*=/.test(cleanAttrs);
          const hasParent = /\bparent\s*=/.test(cleanAttrs);
          const hasVer = /\bunicodeVersion\s*=/.test(cleanAttrs);
          let extra = '';
          if (!hasId) extra += ` id="${defaultId || scr}"`;
          if (!hasParent && defaultParent) {
            extra += ` parent="${defaultParent}"`;
          }
          if (!hasParent && !defaultParent && !hasVer) {
            extra += ' unicodeVersion="17.0"';
          }
          return (extra || cleanAttrs !== attrs) ?
              `${tag}${extra}${cleanAttrs}${close}` :
              m;
        });
    if (injectMissingMeta) {
      migrated = transformExprAttrsInXml(
          migrated, inner => inner.replace(/\bZWS\b/g, 'ZWSP'));
    }
  }
  return migrated;
}

function stripXmlCommentsAndPis(s) {
  return String(s)
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<\?[\s\S]*?\?>/g, '')
      .trim();
}

function isNativeOrthographyText(raw) {
  const stripped = stripXmlCommentsAndPis(raw);
  if (/^<(?:[A-Za-z_][\w.-]*:)?lgr[\s>/]/.test(stripped)) return false;
  // Strip comment lines (# ...) before checking for `<orthography` to avoid
  // false positives on e.g. the DoNotEmit tab banner text.
  const noComments = stripped.replace(/^[ \t]*#.*$/gm, '');
  return /^<(?:orthography|ldml)\b/.test(stripped) ||
      noComments.includes('<orthography');
}

/**
 * Detects LGR/DoNotEmit imports, migrates pre-v0.3 markup, and extracts every
 * standalone `<orthography>` block, injecting missing root `id=` /
 * `unicodeVersion=` when inferred from script context.
 * @param {string} rawText
 * @return {{converted: ?string, extracted: !Array<!Object>}}
 */
function extractAndNormalizeOrthographies(rawText) {
  const converted =
      isNativeOrthographyText(rawText) ? null : detectAndConvertImport(rawText);
  const migratedText = migrateLegacyOrthographyXml(converted || rawText);
  let extracted = Orth.extractOrthographies(migratedText);
  for (const item of extracted) {
    if (item.script && !/^<orthography\b[^>]*\bid\s*=/.test(item.xml)) {
      item.xml = item.xml.replace(
          /^<orthography\b([^>]*?)(\/?>)/,
          (_, attrs, close) => {
            const hasVer = /\bunicodeVersion\s*=/.test(attrs);
            const hasPar = /\bparent\s*=/.test(attrs);
            const verAttr = (!hasPar && !hasVer) ? ' unicodeVersion="17.0"' : '';
            return `<orthography id="${item.script}"${verAttr}${attrs}${close}`;
          });
    }
  }
  if (extracted.length === 0 && isNativeOrthographyText(migratedText)) {
    extracted = [{locale: 'custom_Deva', xml: migratedText}];
  }
  return {converted, extracted};
}

async function loadFromUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return;
  const fetchUrl = resolveFetchableUrl(trimmed);
  if (!fetchUrl) {
    setUrlStatus('Invalid URL (must use https://)', 'is-error');
    return;
  }
  const mySeq = ++rulesLoadSeq;
  if (rulesAbortCtrl) rulesAbortCtrl.abort();
  const ctrl =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
  rulesAbortCtrl = ctrl;
  setUrlStatus('Fetching…', '');
  try {
    const resp = await fetch(
        fetchUrl,
        Object.assign(
            {credentials: 'omit'}, ctrl ? {signal: ctrl.signal} : {}));
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const text = await resp.text();
    if (mySeq !== rulesLoadSeq) return;
    const {converted, extracted} = extractAndNormalizeOrthographies(text);
    if (extracted.length === 0) {
      setUrlStatus('No <orthography> blocks found', 'is-error');
      return;
    }
    const count = registerExtractedOrthographies(
        extracted, trimmed, {standalone: Boolean(converted)});
    syncLoadQueryParam(trimmed);
    setUrlStatus(`Loaded ${count} ruleset${count === 1 ? '' : 's'}`, 'is-ok');
  } catch (err) {
    if ((err && err.name === 'AbortError') || mySeq !== rulesLoadSeq) return;
    setUrlStatus(describeFetchError(err), 'is-error');
  }
}

// Floating Tooltip Controller (click-to-open modal; supports clicking a
// character chip inside #tooltip-popover to open second-level #font-popover on
// top without closing #tooltip-popover)
let tooltipPinnedByClick = false;
let tooltipPinnedAt = 0;
let programmaticScrollAt = 0;

function clearDefHighlights() {
  for (const container of [elCodegenPre, elXmlHighlight]) {
    if (!container) continue;
    container.querySelectorAll('.is-def-hl').forEach(el => {
      el.classList.remove('is-def-hl');
    });
  }
  if (elLineGutter) {
    elLineGutter.querySelectorAll('.is-def-ln').forEach(el => {
      el.classList.remove('is-def-ln');
    });
  }
}

function rectOverlapArea(x0, y0, x1, y1, r, margin) {
  const m = margin || 0;
  const ix = Math.max(0, Math.min(x1, r.right + m) - Math.max(x0, r.left - m));
  const iy = Math.max(0, Math.min(y1, r.bottom + m) - Math.max(y0, r.top - m));
  return ix * iy;
}

function showTooltipAtRect(rect, info, pinnedByClick = true) {
  hideFontPopover();
  tooltipPinnedByClick = Boolean(pinnedByClick);
  tooltipPinnedAt = Date.now();
  elTooltipTitle.innerHTML =
      formatBracketedCharNamesHtml(escapeHtml(info.title || ''), false);
  if (info.jumpAction) {
    elTooltipBadge.className = 'tooltip-badge is-jump';
    elTooltipBadge.innerHTML =
        `<button type="button" class="tooltip-jump-badge"` +
        ` data-jump-def-id="${escapeHtml(info.jumpAction.id)}"` +
        ` data-jump-def-origin="${escapeHtml(info.jumpAction.origin)}"` +
        ` data-jump-def-line="${Number(info.jumpAction.line) || 1}"` +
        ` title="${
            escapeHtml(
                info.jumpAction.tip ||
                'Click to jump to declaration line')}">` +
        `${escapeHtml(info.jumpAction.label)}` +
        `</button>`;
  } else {
    elTooltipBadge.className = 'tooltip-badge';
    elTooltipBadge.innerHTML = linkifyDocRefs(escapeHtml(info.badge || ''));
  }
  const hasBody = Boolean(info.body);
  elTooltipBody.hidden = !hasBody;
  elTooltipBody.innerHTML = hasBody ?
      wrapNativeTextHtml(formatBracketedCharNamesHtml(
          linkifyDocRefs(escapeHtml(info.body)), true)) :
      '';
  const hasEx = Boolean(info.example);
  elTooltipEx.hidden = !hasEx;
  elTooltipEx.innerHTML = hasEx ?
      wrapNativeTextHtml(formatBracketedCharNamesHtml(
          linkifyDocRefs(escapeHtml(info.example)), true)) :
      '';
  const hasChars = Boolean(info.charsHtml);
  if (elTooltipChars) {
    elTooltipChars.hidden = !hasChars;
    elTooltipChars.innerHTML = hasChars ? info.charsHtml : '';
  }
  const hasUsages = Boolean(info.usagesHtml);
  if (elTooltipUsages) {
    elTooltipUsages.hidden = !hasUsages;
    elTooltipUsages.innerHTML = hasUsages ? info.usagesHtml : '';
  }
  elTooltip.classList.add('is-visible');
  elTooltip.setAttribute('aria-hidden', 'false');

  const tipRect = elTooltip.getBoundingClientRect();
  const w = tipRect.width || 360;
  const h = tipRect.height || 180;
  const pad = 10;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const clampX = x => Math.max(pad, Math.min(x, Math.max(pad, vw - w - pad)));
  const clampY = y => Math.max(pad, Math.min(y, Math.max(pad, vh - h - pad)));

  const avoidRects = Array.isArray(info.avoidRects) ? info.avoidRects : [];
  const forbidden =
      [rect].concat(avoidRects).filter(r => r && r.height > 0 && r.width >= 0);

  const candidates = [
    [rect.left, rect.bottom + 8],
    [rect.left, rect.top - h - 8],
  ];
  if (avoidRects.length > 0) {
    let maxRight = rect.right;
    for (const ar of forbidden) {
      if (ar.right > maxRight) maxRight = ar.right;
      candidates.push([rect.left, ar.bottom + 8]);
      candidates.push([rect.left, ar.top - h - 8]);
    }
    candidates.push([maxRight + 12, rect.top]);
    candidates.push([vw - w - pad, rect.top]);
    candidates.push([vw - w - pad, rect.bottom + 8]);
    if (elEditorBody) {
      const ebRect = elEditorBody.getBoundingClientRect();
      candidates.push([ebRect.left - w - 10, rect.top]);
    }
  }

  let bestLeft = clampX(rect.left);
  let bestTop = clampY(rect.bottom + 8);
  let bestOverlap = Infinity;
  let bestDist = Infinity;

  for (const [rawX, rawY] of candidates) {
    const cx = clampX(rawX);
    const cy = clampY(rawY);
    let overlap = 0;
    for (const fr of forbidden) {
      overlap += rectOverlapArea(cx, cy, cx + w, cy + h, fr, 2);
    }
    const dist =
        Math.abs(cy - (rect.bottom + 8)) + Math.abs(cx - rect.left) * 0.65;
    if (overlap < bestOverlap - 0.5 ||
        (Math.abs(overlap - bestOverlap) <= 0.5 && dist < bestDist)) {
      bestOverlap = overlap;
      bestDist = dist;
      bestLeft = cx;
      bestTop = cy;
    }
  }

  elTooltip.style.transform =
      `translate(${Math.round(bestLeft)}px, ${Math.round(bestTop)}px)`;
}

function hideTooltip() {
  const wasVisible = elTooltip && elTooltip.classList.contains('is-visible');
  tooltipPinnedByClick = false;
  if (wasVisible) {
    clearDefHighlights();
  }
  if (elTooltipChars) {
    elTooltipChars.hidden = true;
    elTooltipChars.innerHTML = '';
  }
  if (elTooltipUsages) {
    elTooltipUsages.hidden = true;
    elTooltipUsages.innerHTML = '';
  }
  elTooltip.classList.remove('is-visible');
  elTooltip.setAttribute('aria-hidden', 'true');
}

const REF_LOOKUP_ATTRS =
    new Set(['value', 'lookbehind', 'match', 'lookahead', 'to']);
const RESERVED_EXPR_NAMES = new Set(['true', 'false']);

/**
 * Extracts a referenced `<set>` or `<pattern>` identifier at UTF-16 offset
 * `off` inside `xml` when `off` lies inside `value`, `lookbehind`, `match`,
 * `lookahead`, or `to` (outside `[...]` literals). Example: clicking
 * `anusvara_host` in `lookbehind="anusvara_host"` returns `{refId:
 * 'anusvara_host',
 * ...}`.
 * @param {*} xml
 * @param {*} off
 * @return {*}
 */
function findReferencedIdAtOffset(xml, off) {
  if (typeof xml !== 'string' || off < 0 || off > xml.length) return null;
  const tagRe =
      /<!--[\s\S]*?(?:-->|$)|<([A-Za-z_:][-A-Za-z0-9._:]*)((?:"[^"]*"|'[^']*'|[^>"'<])*?)(\/?>)/g;
  let m;
  while ((m = tagRe.exec(xml)) !== null) {
    const tagStart = m.index;
    const tagEnd = tagStart + m[0].length;
    if (off < tagStart || off > tagEnd) continue;
    if (m[0].startsWith('<!--') || m[0].startsWith('</')) return null;

    const tagName = m[1];
    const rest = m[2];
    const restOff = tagStart + 1 + tagName.length;
    const attrRe = /([A-Za-z_:][-A-Za-z0-9._:]*)(\s*=\s*)("[^"]*"|'[^']*')/g;
    let ownId = '';
    let hitAttr = null;
    let am;
    while ((am = attrRe.exec(rest)) !== null) {
      const aName = am[1];
      const vStart = restOff + am.index + am[1].length + am[2].length + 1;
      const vEnd = vStart + am[3].length - 2;
      if (aName === 'id') ownId = xml.slice(vStart, vEnd).trim();
      if (off >= vStart && off <= vEnd) {
        hitAttr = {attrName: aName, vStart, vEnd};
      }
    }
    if (!hitAttr || !REF_LOOKUP_ATTRS.has(hitAttr.attrName)) return null;
    const val = xml.slice(hitAttr.vStart, hitAttr.vEnd);
    const rel = off - hitAttr.vStart;

    let inBracket = false;
    if (hitAttr.attrName !== 'to') {
      let depth = 0;
      for (let i = 0; i < rel; i++) {
        if (val[i] === '\\') {
          i++;
          continue;
        }
        if (val[i] === '[')
          depth++;
        else if (val[i] === ']' && depth > 0)
          depth--;
      }
      inBracket = depth > 0;
    }

    let s = rel;
    let e = rel;
    while (s > 0 && /[A-Za-z0-9_]/.test(val[s - 1])) s--;
    while (e < val.length && /[A-Za-z0-9_]/.test(val[e])) e++;
    if (s === e) return null;
    const refId = val.slice(s, e);
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(refId) ||
        RESERVED_EXPR_NAMES.has(refId))
      return null;
    if (inBracket && !/^[A-Z][A-Z0-9_]*$/.test(refId)) return null;
    const preferParent =
        (tagName === 'char' || tagName === 'set' || tagName === 'pattern') &&
        ownId === refId;
    return {
      refId,
      attrName: hitAttr.attrName,
      tagName,
      preferParent,
      absStart: hitAttr.vStart + s
    };
  }
  return null;
}

/**
 * Resolves `refId` across `rulesetId`'s inheritance chain (`preferParent`
 * resolves a redeclared
 * `<char>`/`<set>`/`<pattern>`'s self-reference to its inherited parent
 * definition) and builds a tooltip card with an action button to traverse
 * directly to that declaration line.
 * @param {*} rulesetId
 * @param {*} refId
 * @param {*} preferParent
 * @return {*}
 */
function resolveIdDefinitionInfo(rulesetId, refId, preferParent) {
  if (!rulesetId || !refId || RESERVED_EXPR_NAMES.has(refId)) return null;
  const chainIds = buildChainIds(rulesetId);
  const searchIds = (preferParent && chainIds.length > 1) ?
      chainIds.slice(0, -1) :
      chainIds;
  let foundOrigin = null;
  let foundRec = null;

  for (let i = searchIds.length - 1; i >= 0; i--) {
    const cid = searchIds[i];
    const parsed = Orth.parseOrthography(activeXml(cid), {origin: cid});
    if (!parsed.orth) continue;
    for (let k = parsed.orth.names.length - 1; k >= 0; k--) {
      const rec = parsed.orth.names[k];
      if (rec.a && rec.a.id === refId) {
        foundOrigin = cid;
        foundRec = rec;
        break;
      }
    }
    if (foundRec) break;
  }
  if (!foundRec || !foundOrigin) return null;

  const dispXml = displayedXmlForEditor(foundOrigin);
  const declRe = new RegExp(`<(?:char|set|pattern)\\b[^>]*\\bid\\s*=\\s*["']${
      refId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`);
  const dm = declRe.exec(dispXml);
  const declOff = dm ? dm.index : 0;
  const defLine = dm ? dispXml.slice(0, declOff).split('\n').length : 1;

  const evalRsId = preferParent ? foundOrigin : rulesetId;
  const hoverList = buildXmlHoverIndex(foundOrigin, dispXml, evalRsId);
  const hoverHit =
      hoverList.find(h => h.tag === foundRec.tag && h.id === refId);
  const attrKey =
      (foundRec.tag === 'set' || foundRec.tag === 'char') ? 'value' : 'match';
  const defSnippet = `<${foundRec.tag} id="${refId}" ${attrKey}="${
      foundRec.a[attrKey] || ''}"/>`;
  const inheritedSuffix = foundOrigin !== rulesetId ? ' (inherited)' : '';
  const foundMeta = state.byId.get(foundOrigin);
  const foundFile = (foundMeta && foundMeta.file) || `${foundOrigin}.xml`;
  const jumpLabel = `${foundFile} · Line ${defLine} ↵`;
  const jumpTip =
      `Click to go to ${foundFile}${inheritedSuffix} · Line ${defLine}`;

  let charsHtml = '';
  if (foundRec.tag === 'char') {
    const lookupRsId = preferParent ? foundOrigin : rulesetId;
    const targetComp =
        state.compiled.get(lookupRsId) || state.compiled.get(foundOrigin);
    const cp = (targetComp && targetComp.ok && targetComp.ruleset &&
                targetComp.ruleset.charAliases &&
                targetComp.ruleset.charAliases.get(refId));
    if (typeof cp === 'number') {
      charsHtml = renderSetCharsPreviewHtml([[cp, cp]], lookupRsId);
    }
  } else if (foundRec.tag === 'set') {
    const lookupRsId = preferParent ? foundOrigin : rulesetId;
    const targetComp =
        state.compiled.get(lookupRsId) || state.compiled.get(foundOrigin);
    const ranges = (targetComp && targetComp.ok && targetComp.ruleset &&
                    targetComp.ruleset.classes.get(refId)) ||
        null;
    if (ranges) {
      charsHtml = renderSetCharsPreviewHtml(ranges, lookupRsId);
    }
  }

  return {
    title: defSnippet,
    badge: jumpLabel,
    body: '',
    example: (hoverHit && hoverHit.example) ? hoverHit.example : '',
    charsHtml,
    defTag: foundRec.tag,
    defOrigin: foundOrigin,
    jumpAction: {
      id: refId,
      origin: foundOrigin,
      line: defLine,
      label: jumpLabel,
      tip: jumpTip,
    },
  };
}

function isRectInEditorViewport(r) {
  if (!r || !(r.height > 0) || !elEditorBody) return false;
  const bodyRect = elEditorBody.getBoundingClientRect();
  const topBound = Math.max(0, bodyRect.top) - 2;
  const botBound = Math.min(window.innerHeight, bodyRect.bottom) + 2;
  return r.top >= topBound && r.bottom <= botBound;
}

function findElementSpanInCurrentView(originId, tag, elemId, elemOrd = null) {
  if (!elemId && typeof elemOrd !== 'number') return null;
  if (state.editorView === 'xml') {
    if (originId !== state.selectedId || !elXmlHighlight) return null;
    if (!elemId && typeof elemOrd === 'number') {
      return elXmlHighlight.querySelector(
          `.xml-el-span[data-el-ord="${elemOrd}"]`);
    }
    const wantSet = tag === 'set' || tag === 'charSet';
    for (const span of elXmlHighlight.querySelectorAll('.xml-el-span')) {
      const txt = span.textContent || '';
      if (!hasXmlIdAttr(txt, elemId)) continue;
      if (tag === 'pattern' && !/^<pattern\b/.test(txt)) continue;
      if (wantSet && !/^<(?:set|charSet)\b/.test(txt)) continue;
      if (tag && !wantSet && tag !== 'pattern' &&
          !new RegExp(`^<${tag}\\b`).test(txt)) {
        continue;
      }
      return span;
    }
    return null;
  }
  return null;
}

function applyDefHighlightAndViewportRule(defInfo) {
  if (!defInfo || !defInfo.jumpAction) return defInfo;
  clearDefHighlights();
  const refId = defInfo.jumpAction.id;
  const hit =
      findElementSpanInCurrentView(defInfo.defOrigin, defInfo.defTag, refId);
  if (!hit) return defInfo;
  hit.classList.add('is-def-hl');
  syncGutterTraceMarkers();
  const r = hit.getBoundingClientRect();
  if (isRectInEditorViewport(r)) {
    return Object.assign({}, defInfo, {
      title: refId,
      badge: '',
      jumpAction: null,
      avoidRects: [r],
    });
  }
  return defInfo;
}

function exprReferencesTargetId(attrName, expr, targetId) {
  if (!expr || !targetId) return false;
  const isUpperAlias = /^[A-Z][A-Z0-9_]*$/.test(targetId);
  if (attrName === 'to' && !isUpperAlias) return false;
  const esc = targetId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (isUpperAlias) {
    const cleaned = String(expr).replace(/\bU\+[0-9A-Fa-f]{4,6}\b/g, ' ');
    return new RegExp(`\\b${esc}\\b`).test(cleaned);
  }
  const raw = String(expr);
  let out = '';
  let depth = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '\\' && i + 1 < raw.length) {
      i++;
      continue;
    }
    if (raw[i] === '[')
      depth++;
    else if (raw[i] === ']' && depth > 0)
      depth--;
    else if (depth === 0)
      out += raw[i];
  }
  return new RegExp(`\\b${esc}\\b`).test(out);
}

function findElementLineInDisplayedXml(dispXml, tag, elemId, elemOrd = null) {
  if (!dispXml) return 1;
  if (!elemId && typeof elemOrd === 'number') {
    for (const d of parseXmlTagMetaList(dispXml)) {
      if (d.ord === elemOrd && d.line >= 1) return d.line;
    }
    return 1;
  }
  if (!elemId) return 1;
  const escTag = (tag === 'set' || tag === 'charSet') ?
      '(?:set|charSet)' :
      String(tag).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escId = String(elemId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<${escTag}\\b[^>]*\\bid\\s*=\\s*["']${escId}["']`);
  const m = re.exec(dispXml);
  return m ? dispXml.slice(0, m.index).split('\n').length : 1;
}

/**
 * Formats an XML element tag and all its attributes onto a single line for
 * reference lists (e.g. `<reject match="excess_cluster_viramas"/>`), so CSS
 * ellipsis truncation keeps as much of the line as fits.
 * @param {{tag: string, attrs: (!Object<string, string>|undefined)}} tagMeta
 * @return {string}
 */
function formatUsageElementCode(tagMeta) {
  const attrs = tagMeta && tagMeta.attrs ? Object.entries(tagMeta.attrs) : [];
  const attrStr = attrs
      .map(([k, v]) => ` ${k}="${String(v).replace(/\s+/g, ' ').trim()}"`)
      .join('');
  return `<${tagMeta.tag}${attrStr}/>`;
}

/**
 * Collects all elements (`<set>`, `<pattern>`, `<reject>`, `<accept>`,
 * `<keep>`, `<replace>`) across `rulesetId`'s chain that reference `targetId`,
 * builds `#tooltip-usages` HTML with full-row clickable jumps, and returns the
 * bounding rects of any usage elements currently visible in the editor viewport
 * so `#tooltip-popover` never hides them.
 * @param {string} rulesetId
 * @param {string} declOriginId
 * @param {string} declTag
 * @param {string} targetId
 * @return {{usagesHtml: string, inViewportRects: !Array<!DOMRect>}}
 */
function collectIdUsages(rulesetId, declOriginId, declTag, targetId) {
  if (!rulesetId || !targetId ||
      !(declTag === 'char' || declTag === 'set' || declTag === 'charSet' ||
        declTag === 'pattern')) {
    return {usagesHtml: '', inViewportRects: []};
  }
  const chainIds = buildChainIds(rulesetId);
  // List usages in the viewed file first, then the rest of its chain.
  const orderedOrigins =
      [rulesetId].concat(chainIds.filter(c => c !== rulesetId));

  // Track overridden ids so shadowed parent elements are not listed as active
  // usages when inspecting a child ruleset.
  const activeKeyWinner = new Map();
  for (const cid of chainIds) {
    for (const t of parseXmlTagMetaList(activeXml(cid))) {
      if (t.attrs && t.attrs.id) {
        const normTag = t.tag === 'charSet' ? 'set' : t.tag;
        activeKeyWinner.set(`${normTag}:${t.attrs.id}`, cid);
      }
    }
  }

  const usages = [];
  const normDeclTag = declTag === 'charSet' ? 'set' : declTag;
  const refAttrs = normDeclTag === 'char' ?
      ['value', 'lookbehind', 'match', 'lookahead', 'to'] :
      ['value', 'lookbehind', 'match', 'lookahead'];
  for (const cid of orderedOrigins) {
    const dispXml = displayedXmlForEditor(cid);
    const meta = state.byId.get(cid);
    const fileLabel = (meta && meta.file) || `${cid}.xml`;
    for (const t of parseXmlTagMetaList(activeXml(cid))) {
      const uId = (t.attrs && t.attrs.id) || '';
      const normTag = t.tag === 'charSet' ? 'set' : t.tag;
      if (cid === declOriginId && uId === targetId && normTag === normDeclTag) {
        continue;
      }
      if (uId && chainIds.length > 1 &&
          !(uId === targetId && normTag === normDeclTag)) {
        const winner = activeKeyWinner.get(`${normTag}:${uId}`);
        if (winner && winner !== cid) continue;
      }
      const refsTarget = refAttrs.some(
          attr =>
              t.attrs && exprReferencesTargetId(attr, t.attrs[attr], targetId));
      if (!refsTarget) continue;
      const line = findElementLineInDisplayedXml(dispXml, t.tag, uId, t.ord);
      const elemCode = formatUsageElementCode(t);
      const sameFile = cid === rulesetId &&
          (!state.editorView || state.editorView === 'xml');
      const jumpLabel =
          sameFile ? `Line ${line} ↵` : `${fileLabel} · Line ${line} ↵`;
      usages.push({
        origin: cid,
        tag: t.tag,
        id: uId,
        ord: typeof t.ord === 'number' ? t.ord : null,
        line,
        elemCode,
        jumpLabel,
      });
    }
  }

  if (usages.length === 0) {
    const unusedNote = `<div class="tooltip-unused-note">Unused <code>&lt;${
        escapeHtml(
            normDeclTag)}&gt;</code> — not referenced by any pattern or rule.</div>`;
    return {usagesHtml: unusedNote, inViewportRects: []};
  }

  const inViewportRects = [];
  if (typeof document !== 'undefined') {
    for (const u of usages) {
      if (!u.id && typeof u.ord !== 'number') continue;
      const domHit =
          findElementSpanInCurrentView(u.origin, u.tag, u.id, u.ord);
      if (domHit) {
        const r = domHit.getBoundingClientRect();
        if (isRectInEditorViewport(r)) {
          inViewportRects.push(r);
        }
      }
    }
  }

  const rowsHtml =
      usages
          .map(u => {
            const canJump = Boolean(u.id || typeof u.ord === 'number');
            const codeHtml = `<code class="tooltip-usage-code">${
                escapeHtml(u.elemCode)}</code>`;
            if (!canJump) {
              return `<div class="tooltip-usage-row" title="${
                  escapeHtml(u.elemCode)}">${codeHtml}` +
                  `<span class="tooltip-badge">Line ${u.line}</span></div>`;
            }
            const dest = u.jumpLabel.replace(' ↵', '');
            return `<button type="button" class="tooltip-usage-row is-jumpable"` +
                ` data-jump-usage-id="${escapeHtml(u.id || '')}"` +
                ` data-jump-usage-ord="${
                    typeof u.ord === 'number' ? u.ord : ''}"` +
                ` data-jump-usage-origin="${escapeHtml(u.origin)}"` +
                ` data-jump-usage-line="${u.line}"` +
                ` title="${escapeHtml(`${u.elemCode}\nClick to go to ${dest}`)}">` +
                `${codeHtml}` +
                `<span class="tooltip-jump-badge tooltip-usage-jump">${
                    escapeHtml(u.jumpLabel)}</span></button>`;
          })
          .join('');

  const usagesHtml =
      `<div class="tooltip-usages-head">Used in (${usages.length})</div>` +
      `<div class="tooltip-usages-list">${rowsHtml}</div>`;
  return {usagesHtml, inViewportRects};
}

function enrichHoverInfoWithUsages(info, rulesetId, originId) {
  if (!info || !info.id ||
      !(info.tag === 'char' || info.tag === 'set' || info.tag === 'charSet' ||
        info.tag === 'pattern')) {
    return info;
  }
  const {usagesHtml, inViewportRects} =
      collectIdUsages(rulesetId, originId || rulesetId, info.tag, info.id);
  if (!usagesHtml) return info;
  return Object.assign({}, info, {
    usagesHtml,
    avoidRects: inViewportRects,
  });
}

function jumpToElementInEditor(
    elemId, elemOrigin, isDecl, elemOrd = null, savedBeforeLoc = null) {
  const hasOrd = elemOrd !== null && elemOrd !== undefined && elemOrd !== '' &&
      !Number.isNaN(Number(elemOrd));
  const ordNum = hasOrd ? Number(elemOrd) : null;
  if (!elemId && ordNum === null) return;
  const beforeLoc = savedBeforeLoc || captureEditorLocation();
  hideTooltip();
  jumpToRuleInEditor(
      elemId, elemOrigin || state.selectedId, 'is-def-hl', ordNum);
  if (state.editorView === 'xml') {
    const val = elXmlTextarea.value;
    if (elemId) {
      const escId = elemId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const declRe = new RegExp(
          isDecl ?
              `<(?:char|set|charSet|pattern)\\b[^>]*\\bid\\s*=\\s*["']${escId}["']` :
              `<[A-Za-z_:][-A-Za-z0-9._:]*\\b[^>]*\\bid\\s*=\\s*["']${
                  escId}["']`);
      const dm = declRe.exec(val);
      if (dm) {
        elXmlTextarea.focus({preventScroll: true});
        elXmlTextarea.setSelectionRange(dm.index, dm.index);
      }
    } else if (ordNum !== null && elXmlHighlight) {
      const sp =
          elXmlHighlight.querySelector(`.xml-el-span[data-el-ord="${ordNum}"]`);
      const lnIdx = sp && sp.dataset ? Number(sp.dataset.line) : -1;
      if (lnIdx >= 0) {
        let off = 0;
        let curLn = 0;
        while (curLn < lnIdx && off < val.length) {
          const nl = val.indexOf('\n', off);
          if (nl < 0) break;
          off = nl + 1;
          curLn++;
        }
        elXmlTextarea.focus({preventScroll: true});
        elXmlTextarea.setSelectionRange(off, off);
      }
    }
  }
  recordEditorJump(beforeLoc, elemId || `rule#${ordNum}`);
}

function jumpToDefinitionInEditor(defId, defOrigin) {
  jumpToElementInEditor(defId, defOrigin, true);
}

function syncTargetQueryParam(view) {
  try {
    const u = new URL(window.location.href);
    if (view === 'donotemit' || view === 'icu' || view === 'pynini' ||
        view === 'lgr') {
      u.searchParams.set('target', view);
    } else {
      u.searchParams.delete('target');
    }
    window.history.replaceState(null, '', u.toString());
  } catch (_) { /* ignore file:// URLs */
  }
}

// ===========================================================================
// Normalization / Validation trace popover & CLDR rule highlighting
// ===========================================================================

const elTracePopover = document.getElementById('trace-popover');
const elTraceHead = document.getElementById('trace-head');
const elTraceTitle = document.getElementById('trace-title');
const elTraceSteps = document.getElementById('trace-steps');
const elTraceClose = document.getElementById('trace-close');
const elTraceBackRulesets = document.getElementById('trace-back-rulesets');
const elTraceBackRow = document.getElementById('trace-back-row');
const elPanelSelector = document.getElementById('panel-selector');
const elTraceDock = document.getElementById('trace-dock');
const elTraceDockEditor = document.getElementById('trace-dock-editor');
const elEditorPanel = document.getElementById('xml-editor-panel');
const narrowWorkbenchQuery =
    window.matchMedia ? window.matchMedia('(max-width: 1000px)') : null;
let tracePos = {x: 0, y: 0};
let traceUserMoved = false;
let traceCtx =
    null;  // {rulesetId, text, profile} of the cell whose trace is open
let traceDocked =
    false;  // true while the trace sits in a dock slot beside the code

function syncGutterTraceMarkers() {
  if (!elLineGutter) return;
  const gutterRows = elLineGutter.children;
  for (let i = 0; i < gutterRows.length; i++) {
    gutterRows[i].classList.remove('is-traced-ln', 'is-def-ln', 'is-unused-ln');
  }
  const container = state.editorView === 'xml' ? elXmlHighlight : elCodegenPre;
  if (!container) return;
  for (const sp of container.querySelectorAll('.is-fired, .is-shielded')) {
    const lnIdx = (sp.dataset && sp.dataset.line !== undefined) ?
        Number(sp.dataset.line) :
        -1;
    if (lnIdx >= 0 && lnIdx < gutterRows.length) {
      gutterRows[lnIdx].classList.add('is-traced-ln');
    }
  }
  for (const sp of container.querySelectorAll('.is-def-hl')) {
    const lnIdx = (sp.dataset && sp.dataset.line !== undefined) ?
        Number(sp.dataset.line) :
        -1;
    if (lnIdx >= 0 && lnIdx < gutterRows.length) {
      gutterRows[lnIdx].classList.add('is-def-ln');
    }
  }
  for (const sp of container.querySelectorAll('.is-unused-decl')) {
    const lnIdx = (sp.dataset && sp.dataset.line !== undefined) ?
        Number(sp.dataset.line) :
        -1;
    if (lnIdx >= 0 && lnIdx < gutterRows.length) {
      gutterRows[lnIdx].classList.add('is-unused-ln');
    }
  }
}

function clearFiredRuleHighlights() {
  for (const container of [elCodegenPre, elXmlHighlight]) {
    if (!container) continue;
    container.querySelectorAll('.is-fired, .is-shielded').forEach(el => {
      el.classList.remove('is-fired', 'is-shielded');
    });
  }
  if (elLineGutter) {
    elLineGutter.querySelectorAll('.is-traced-ln')
        .forEach(el => el.classList.remove('is-traced-ln'));
  }
  elCompTbody.querySelectorAll('td.is-traced-cell')
      .forEach(td => td.classList.remove('is-traced-cell'));
}

function scrollEditorToRuleSpan(span) {
  if (!span) return;
  programmaticScrollAt = Date.now();
  if (state.editorView === 'xml') {
    const top = Math.max(
        0, span.offsetTop - Math.floor(elXmlTextarea.clientHeight / 2) + 12);
    elXmlTextarea.scrollTop = top;
    elXmlHighlight.scrollTop = elXmlTextarea.scrollTop;
    if (elLineGutter) elLineGutter.scrollTop = elXmlTextarea.scrollTop;
  } else if (elCodegenPre) {
    const top = Math.max(
        0, span.offsetTop - Math.floor(elCodegenPre.clientHeight / 2) + 12);
    elCodegenPre.scrollTop = top;
    if (elLineGutter) elLineGutter.scrollTop = elCodegenPre.scrollTop;
  }
}

function hasXmlIdAttr(text, id) {
  if (!id || !text) return false;
  const esc = String(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\bid\\s*=\\s*["']${esc}["']`).test(text);
}

function findRuleSpanInCodeEl(codeEl, ruleOrd, ruleId) {
  if (!codeEl) return null;
  const hasOrd = ruleOrd !== null && ruleOrd !== undefined && ruleOrd !== '' &&
      !Number.isNaN(Number(ruleOrd));
  const ordNum = hasOrd ? Number(ruleOrd) : null;
  if (ordNum !== null) {
    const byOrd = codeEl.querySelector(`.xml-el-span[data-el-ord="${ordNum}"]`);
    if (byOrd) return byOrd;
  }
  if (ruleId) {
    for (const sp of codeEl.querySelectorAll('.xml-el-span')) {
      if (hasXmlIdAttr(sp.textContent, ruleId)) return sp;
    }
  }
  return null;
}

function jumpToRuleInEditor(ruleId, originId, highlightCls, ruleOrd = null) {
  const hasOrd = ruleOrd !== null && ruleOrd !== undefined && ruleOrd !== '' &&
      !Number.isNaN(Number(ruleOrd));
  if (!ruleId && !hasOrd) return;
  const targetRsId =
      (originId && state.byId.has(originId)) ? originId : state.selectedId;

  if (state.selectedId !== targetRsId || state.editorView !== 'xml') {
    state.selectedId = targetRsId;
    state.editorView = 'xml';
    syncTargetQueryParam('xml');
    renderRulesetList();
    renderEditorPanel(true);
  }

  const codeEl = elXmlHighlight;
  if (!codeEl) return;
  codeEl.querySelectorAll('.is-fired, .is-shielded, .is-def-hl')
      .forEach(
          el => el.classList.remove('is-fired', 'is-shielded', 'is-def-hl'));
  const span = findRuleSpanInCodeEl(codeEl, ruleOrd, ruleId);
  if (span) {
    span.classList.add(
        highlightCls === 'is-def-hl' ?
            'is-def-hl' :
            (highlightCls === 'is-shielded' ? 'is-shielded' : 'is-fired'));
    syncGutterTraceMarkers();
    scrollEditorToRuleSpan(span);
    return;
  }
  syncGutterTraceMarkers();
}

/**
 * Renders "before → after" as shaped glyphs, then the same pair as aligned
 * code-point grids.
 * @param {*} before
 * @param {*} after
 * @param {*=} rulesetId
 * @return {*}
 */
function renderTraceDiffHtml(before, after, rulesetId) {
  const arrow = '<span class="trace-arrow" aria-hidden="true">→</span>';
  const emptyCps = '<span class="empty-glyph">(empty)</span>';
  return `<div class="trace-diff">${renderGlyphHtml(before, rulesetId)}${arrow}${
             renderGlyphHtml(after, rulesetId)}</div>` +
      `<div class="trace-cps">${renderNameGridHtml(before) || emptyCps}${
             arrow}${renderNameGridHtml(after) || emptyCps}</div>`;
}

function compactTraceExpr(expr, maxLen = 36) {
  const s = String(expr || '').replace(/\s+/g, ' ').trim();
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
}

/**
 * Fills the trace title and steps for `ctx` = {rulesetId, text, profile};
 * returns false when the ruleset does not compile.
 *
 * Under `validation`, only the entries that explain the verdict are listed:
 * every `<reject>` that triggered, or, when none did, the `<accept>` that
 * failed. A valid string lists the `<accept>` that matched. A `<reject>` that
 * did not trigger says nothing about the verdict and is left out.
 * @param {*} ctx
 * @return {*}
 */
function renderTraceContent(ctx) {
  const {rulesetId, text, profile} = ctx;
  const prof = Orth.canonicalProfile ? Orth.canonicalProfile(profile) : profile;
  const comp = state.compiled.get(rulesetId);
  if (!comp || !comp.ok) return false;
  const rs = comp.ruleset;
  const meta = state.byId.get(rulesetId);
  const rsLabel = meta ? meta.label : rulesetId;
  const hasInheritance = buildChainIds(rulesetId).length > 1;
  const originChip = orig => (hasInheritance && orig) ?
      `<span class="trace-origin-chip" title="Defined in ${escapeHtml(orig)}">${
          escapeHtml(orig)}</span>` :
      '';
  const jumpAttrs = (ruleId, origin, hlKind, ruleOrd = null) => {
    const hasOrd =
        ruleOrd !== null && ruleOrd !== undefined && !Number.isNaN(ruleOrd);
    const isSynthetic =
        ruleId === 'unpaired_surrogate' || ruleId === 'noncharacter';
    if (isSynthetic || (!ruleId && !hasOrd)) return '';
    return ` data-jump-rule="${escapeHtml(ruleId || '')}" data-jump-ord="${
        hasOrd ? ruleOrd : ''}" data-jump-origin="${
        escapeHtml(origin || rulesetId)}" data-jump-kind="${
        hlKind}" title="Show this rule in the code"`;
  };
  const stepsHtml = [];

  if (prof === 'validation') {
    const wf = Orth.checkWellFormed(rs, text, {trace: true});
    const wfStepHtml = (cls, label, st, hlKind) => {
      let ruleDesc = label;
      if (st.id) {
        ruleDesc = `${label}: <code>${escapeHtml(st.id)}</code>`;
      } else if (st.kind === 'reject' && st.match) {
        const ctxExpr = [
          st.lookbehind ? `${st.lookbehind} { ` : '',
          st.match,
          st.lookahead ? ` } ${st.lookahead}` : '',
        ].join('');
        ruleDesc = `${label}: <code>${
            escapeHtml(compactTraceExpr(ctxExpr, 48))}</code>`;
      }
      const attrs = jumpAttrs(st.id, st.origin, hlKind, st.ord);
      const jumpCue = attrs ?
          '<span class="trace-jump-cue" aria-hidden="true">View rule ↗</span>' :
          '';
      return `<div class="trace-step ${cls}"${attrs}>
        <div class="trace-step-top">
          <span class="trace-rule">${ruleDesc}</span>
          ${jumpCue}
          ${originChip(st.origin)}
        </div>
      </div>`;
    };
    let acceptMatched = false;
    for (const st of (wf.steps || [])) {
      if (st.kind === 'nfc') {
        stepsHtml.push(`<div class="trace-step">
          <span class="trace-rule">NFC pre-normalization</span>
          ${renderTraceDiffHtml(st.before, st.after, rulesetId)}
        </div>`);
      } else if (st.kind === 'reject') {
        if (st.matched) {
          stepsHtml.push(wfStepHtml(
              'is-fail', '✗ Triggered &lt;reject&gt;', st, 'is-fired'));
        }
      } else if (st.matched) {
        acceptMatched = true;
        stepsHtml.push(
            wfStepHtml('is-ok', '✓ Matched &lt;accept&gt;', st, 'is-shielded'));
      } else if (!wf.valid) {
        stepsHtml.push(
            wfStepHtml('is-fail', '✗ Failed &lt;accept&gt;', st, 'is-fired'));
      }
    }
    if (wf.valid && !acceptMatched) {
      stepsHtml.push(
          '<div class="trace-step is-ok">✓ Valid: no &lt;reject&gt; triggered</div>');
    }
  } else {
    const result = Orth.normalize(rs, text, profile, {trace: true});
    for (const step of (result.trace || [])) {
      if (step.kind === 'nfc') {
        stepsHtml.push(`<div class="trace-step">
          <span class="trace-rule">NFC normalization</span>
          ${renderTraceDiffHtml(step.before, step.after, rulesetId)}
        </div>`);
      } else if (step.kind === 'donotemit') {
        const dneKeys = (Array.isArray(step.seqHexes) && step.seqHexes.length) ?
            step.seqHexes.join('|') :
            (step.seqHex || '1');
        stepsHtml.push(`<div class="trace-step" data-jump-dne="${
            escapeHtml(dneKeys)}" title="Show UCD DoNotEmit.txt entry">
          <div class="trace-step-top">
            <span class="trace-rule">UCD DoNotEmit.txt (${
            escapeHtml(step.ruleId || 'pass')})</span>
            <span class="trace-jump-cue" aria-hidden="true">View rule ↗</span>
            <span class="trace-origin-chip" title="UCD DoNotEmit.txt pass (§2.2, §5)">DoNotEmit</span>
          </div>
          ${renderTraceDiffHtml(step.before, step.after, rulesetId)}
        </div>`);
      } else if (step.kind === 'shielded') {
        const specs = step.shieldSpecs || [];
        const shieldTitleHtml = specs.length > 0 ?
            specs
                .map(
                    sp => sp.id ? `<code>${escapeHtml(sp.id)}</code>` :
                                  (sp.match ? `&lt;keep&gt; (<code>${
                                                  escapeHtml(compactTraceExpr(
                                                      sp.match, 28))}</code>)` :
                                              '&lt;keep&gt;'))
                .join(', ') :
            '&lt;keep&gt;';
        const primarySpec = specs[0] || null;
        const shieldOrig =
            (primarySpec && primarySpec.origin) || step.origin || rulesetId;
        const jumpId =
            primarySpec ? (primarySpec.id || '') : (step.ruleId || '');
        const jumpOrd = primarySpec && typeof primarySpec.ord === 'number' ?
            primarySpec.ord :
            step.ruleOrd;
        const blockedRuleHtml = step.ruleId ?
            `<code>${escapeHtml(step.ruleId)}</code>` :
            `&lt;replace&gt;${
                step.matchExpr ? ` (<code>${
                                     escapeHtml(compactTraceExpr(
                                         step.matchExpr, 28))}</code>)` :
                                 ''}`;
        const shAttrs = jumpAttrs(jumpId, shieldOrig, 'is-shielded', jumpOrd);
        const shCue = shAttrs ?
            '<span class="trace-jump-cue" aria-hidden="true">View rule ↗</span>' :
            '';
        stepsHtml.push(`<div class="trace-step is-ok"${shAttrs}>
          <div class="trace-step-top">
            <span class="trace-shield">🛡 Protected by ${shieldTitleHtml}</span>
            ${shCue}
            ${originChip(shieldOrig)}
          </div>
          <div class="trace-desc">Blocked ${blockedRuleHtml} (${
            escapeHtml(step.block)}): kept ${
            renderGlyphHtml(step.before, rulesetId)} instead of ${
            renderGlyphHtml(step.wouldBe, rulesetId)} <code>[${
            escapeHtml(
                (Orth.formatShortCharTokens ||
                 Orth.formatShortCharNames)(step.wouldBe))}]</code></div>
        </div>`);
      } else {
        const specs = step.shieldSpecs || [];
        const shieldHtml = specs.length > 0 ?
            `<span class="trace-shield">🛡 ${
                specs.map(sp => sp.id ? escapeHtml(sp.id) : '&lt;keep&gt;')
                    .join(', ')}</span>` :
            '';
        let ruleTitleHtml;
        if (step.ruleId) {
          ruleTitleHtml = `&lt;replace id="${escapeHtml(step.ruleId)}"&gt; (${
              escapeHtml(step.block)})`;
        } else {
          const summary = step.toExpr ?
              `${compactTraceExpr(step.matchExpr, 26)} → ${
                  compactTraceExpr(step.toExpr, 18)}` :
              `delete ${compactTraceExpr(step.matchExpr, 32)}`;
          ruleTitleHtml = `&lt;replace&gt; <code>${
              escapeHtml(summary)}</code> (${escapeHtml(step.block)})`;
        }
        const repAttrs =
            jumpAttrs(step.ruleId, step.origin, 'is-fired', step.ruleOrd);
        const repCue = repAttrs ?
            '<span class="trace-jump-cue" aria-hidden="true">View rule ↗</span>' :
            '';
        stepsHtml.push(`<div class="trace-step"${repAttrs}>
          <div class="trace-step-top">
            <span class="trace-rule">${ruleTitleHtml}</span>
            ${repCue}
            ${originChip(step.origin)}
          </div>
          ${shieldHtml}
          ${renderTraceDiffHtml(step.before, step.after, rulesetId)}
        </div>`);
      }
    }
    if (stepsHtml.length === 0) {
      stepsHtml.push(
          '<div class="trace-step is-ok">No replaces or &lt;keep&gt; shields triggered: output unchanged</div>');
    }
  }

  elTraceTitle.innerHTML =
      `${escapeHtml(rsLabel)} · <code>${escapeHtml(prof)}</code>`;
  elTraceSteps.innerHTML = stepsHtml.join('');
  return true;
}

/**
 * Places the floating trace strictly below or above the examined `<tr>` so that
 * the row's `Test String`, `Context & Notes`, and result cells are never
 * covered.
 * @param {*} anchorEl
 */
function positionTraceNear(anchorEl) {
  elTracePopover.style.maxHeight = '';
  const rowEl =
      (anchorEl && anchorEl.closest && anchorEl.closest('tr')) || anchorEl;
  const rowRect = rowEl.getBoundingClientRect();
  const anchorRect = anchorEl.getBoundingClientRect();
  const popRect = elTracePopover.getBoundingClientRect();
  const popW = popRect.width || 420;
  const popH = Math.min(popRect.height || 260, 420);
  const pad = 10;
  const gap = 8;

  let left = Math.min(anchorRect.left, window.innerWidth - popW - pad);
  left = Math.max(pad, left);

  const spaceBelow = window.innerHeight - rowRect.bottom - gap - pad;
  const spaceAbove = rowRect.top - gap - pad;
  let top;
  if (spaceBelow >= popH) {
    top = rowRect.bottom + gap;
  } else if (spaceAbove >= popH) {
    top = rowRect.top - popH - gap;
  } else if (spaceBelow >= spaceAbove) {
    top = Math.max(rowRect.bottom + gap, pad);
    elTracePopover.style.maxHeight =
        `${Math.max(120, Math.floor(window.innerHeight - top - pad))}px`;
  } else {
    const availH = Math.max(120, Math.floor(rowRect.top - gap - pad));
    elTracePopover.style.maxHeight = `${availH}px`;
    const clampedH = Math.min(popH, availH);
    top = Math.max(pad, rowRect.top - clampedH - gap);
  }
  tracePos = {x: Math.round(left), y: Math.round(top)};
  elTracePopover.style.transform =
      `translate(${tracePos.x}px, ${tracePos.y}px)`;
}

/**
 * Picks where a docked trace goes. Side by side, it sits above the ruleset list
 * (pushing the list down) so the whole code panel stays visible. Below 1000px
 * the panels stack, so it sits inside the code panel, directly above the code.
 * @return {*}
 */
function traceDockSlot() {
  const inEditor = (narrowWorkbenchQuery && narrowWorkbenchQuery.matches) ||
      Boolean(elEditorPanel && elEditorPanel.classList.contains('is-maximized'));
  return inEditor ? elTraceDockEditor : elTraceDock;
}

function setTraceDockSlotsHidden(exceptSlot) {
  for (const slot of [elTraceDock, elTraceDockEditor]) {
    if (slot) slot.hidden = slot !== exceptSlot;
  }
}

/**
 * Moves the trace out of the floating layer into the dock slot beside the
 * code.
 */
function dockTracePopover() {
  const slot = traceDockSlot();
  if (!slot || !elTracePopover) return;
  if (elTracePopover.parentNode !== slot) {
    slot.appendChild(elTracePopover);
  }
  setTraceDockSlotsHidden(slot);
  traceDocked = true;
  traceUserMoved = false;
  if (elPanelSelector) {
    elPanelSelector.classList.toggle('has-docked-trace', slot === elTraceDock);
  }
  if (elTraceBackRow) {
    const hasRow = Boolean(traceCtx && traceCtx.rowId);
    elTraceBackRow.hidden = !hasRow;
    if (hasRow) {
      elTraceBackRow.textContent =
          traceCtx.rowNum ? `↓ Row #${traceCtx.rowNum}` : '↓ Row';
    }
  }
  elTracePopover.classList.remove('is-dragging');
  elTracePopover.classList.add('is-docked');
  elTracePopover.style.transform = '';
  elTracePopover.style.maxHeight = '';
}

/**
 * Returns a docked trace to the floating layer (the caller positions or hides
 * it).
 */
function undockTracePopover() {
  if (!traceDocked) return;
  traceDocked = false;
  elTracePopover.classList.remove('is-docked');
  if (elPanelSelector) {
    elPanelSelector.classList.remove('has-docked-trace');
  }
  if (elTraceBackRow) {
    elTraceBackRow.hidden = true;
  }
  document.body.appendChild(elTracePopover);
  setTraceDockSlotsHidden(null);
}

/**
 * Scrolls the page so the code panel, and the trace docked beside it, are on
 * screen.
 */
function scrollWorkbenchIntoView() {
  const stacked = Boolean(narrowWorkbenchQuery && narrowWorkbenchQuery.matches);
  const target = stacked ? elEditorPanel : elWorkbenchGrid;
  if (!target) return;
  const rect = target.getBoundingClientRect();
  if (rect.top >= 0 && rect.bottom <= window.innerHeight) return;
  window.scrollTo(
      {top: Math.max(0, window.scrollY + rect.top - 8), behavior: 'auto'});
}

function showTracePopover(rulesetId, text, profile, anchorEl) {
  const rowEl = anchorEl && anchorEl.closest ? anchorEl.closest('tr') : null;
  const ctx = {
    rulesetId,
    text,
    profile,
    rowId: rowEl ? rowEl.dataset.rowId : null,
    rowNum: rowEl ? rowEl.dataset.rowNum : null,
  };
  hideFontPopover();
  hideTooltip();
  if (!renderTraceContent(ctx)) return;
  traceCtx = ctx;
  undockTracePopover();

  const wasOpen = elTracePopover.classList.contains('is-visible');
  elTracePopover.classList.add('is-visible');
  elTracePopover.setAttribute('aria-hidden', 'false');
  if (wasOpen && traceUserMoved) {
    elTracePopover.style.transform =
        `translate(${tracePos.x}px, ${tracePos.y}px)`;
  } else {
    positionTraceNear(anchorEl);
  }
}

function hideTracePopover() {
  if (elTracePopover) {
    undockTracePopover();
    elTracePopover.classList.remove('is-visible', 'is-dragging');
    elTracePopover.setAttribute('aria-hidden', 'true');
    elTracePopover.style.maxHeight = '';
  }
  traceUserMoved = false;
  traceCtx = null;
}

/**
 * Re-renders an open trace after the rules change, so a docked trace matches
 * the code beside it.
 */
function refreshOpenTrace() {
  if (!traceCtx || !elTracePopover.classList.contains('is-visible')) return;
  if (!renderTraceContent(traceCtx)) {
    elTraceSteps.innerHTML =
        '<div class="trace-step is-fail">This ruleset no longer compiles. Fix the error shown under the code to see the trace again.</div>';
  }
}

/**
 * Jumps from a trace step to its rule: docks the trace beside the code, opens
 * the rule's file and highlights the rule, and scrolls the page so both are on
 * screen.
 * @param {*} stepEl
 */
function openTraceStepInEditor(stepEl) {
  const beforeLoc = captureEditorLocation();
  for (const el of elTraceSteps.querySelectorAll('.is-active-step')) {
    el.classList.remove('is-active-step');
  }
  stepEl.classList.add('is-active-step');
  dockTracePopover();
  if (stepEl.dataset.jumpDne) {
    if (traceCtx && traceCtx.rulesetId && state.byId.has(traceCtx.rulesetId) &&
        state.selectedId !== traceCtx.rulesetId) {
      state.selectedId = traceCtx.rulesetId;
      renderRulesetList();
      renderEditorPanel(true);
    }
    state.editorView = 'donotemit';
    syncTargetQueryParam('donotemit');
    syncEditorViewMode();
    renderCompileStatusAndCodegen();
    clearFiredRuleHighlights();
    if (stepEl.dataset.jumpDne !== '1' && elCodegenPre) {
      let firstDneRow = null;
      for (const key of stepEl.dataset.jumpDne.split('|').filter(Boolean)) {
        const dneRow =
            elCodegenPre.querySelector(`[data-dne-seq="${CSS.escape(key)}"]`);
        if (dneRow) {
          dneRow.classList.add('is-fired');
          if (!firstDneRow) firstDneRow = dneRow;
        }
      }
      syncGutterTraceMarkers();
      if (firstDneRow) {
        scrollEditorToRuleSpan(firstDneRow);
      }
    }
  } else {
    const hasJumpOrd =
        stepEl.dataset.jumpOrd !== undefined && stepEl.dataset.jumpOrd !== '';
    jumpToRuleInEditor(
        stepEl.dataset.jumpRule, stepEl.dataset.jumpOrigin || null,
        stepEl.dataset.jumpKind || 'is-fired',
        hasJumpOrd ? Number(stepEl.dataset.jumpOrd) : null);
  }
  scrollWorkbenchIntoView();
  stepEl.scrollIntoView({block: 'nearest'});
  recordEditorJump(
      beforeLoc,
      stepEl.dataset.jumpRule ||
          (stepEl.dataset.jumpOrd !== undefined &&
                   stepEl.dataset.jumpOrd !== '' ?
               `rule#${stepEl.dataset.jumpOrd}` :
               'DoNotEmit.txt'));
}

// Highlight fired/refused/shielded rules in the parent or child CLDR XML file
// that holds the first responsible rule.
function highlightFiredRules(rulesetId, text, profile) {
  const comp = state.compiled.get(rulesetId);
  if (!comp || !comp.ok) return;

  const firedItems = [];   // [{id, ord, origin}]
  const shieldItems = [];  // [{id, ord, origin}]
  let dneSeqHex = '';
  const prof = Orth.canonicalProfile ? Orth.canonicalProfile(profile) : profile;
  const isRealRule = r => Boolean(
      (r.id && r.id !== 'unpaired_surrogate' && r.id !== 'noncharacter') ||
      typeof r.ord === 'number');

  if (prof === 'validation') {
    const wf = Orth.checkWellFormed(comp.ruleset, text, {trace: true});
    if (wf.valid) {
      for (const st of (wf.steps || [])) {
        if (st.kind === 'accept' && st.matched && isRealRule(st)) {
          shieldItems.push({
            id: st.id || null,
            ord: typeof st.ord === 'number' ? st.ord : null,
            origin: st.origin || rulesetId,
          });
        }
      }
    } else {
      for (const r of wf.rejects) {
        if (isRealRule(r)) {
          firedItems.push({
            id: r.id || null,
            ord: typeof r.ord === 'number' ? r.ord : null,
            origin: r.origin || rulesetId,
          });
        }
      }
      if (wf.rejects.length === 0) {
        for (const a of wf.accepts) {
          if (isRealRule(a)) {
            firedItems.push({
              id: a.id || null,
              ord: typeof a.ord === 'number' ? a.ord : null,
              origin: a.origin || rulesetId,
            });
          }
        }
      }
    }
  } else {
    const result = Orth.normalize(comp.ruleset, text, profile, {trace: true});
    for (const st of (result.trace || [])) {
      if (st.kind === 'donotemit' && !dneSeqHex && st.seqHex) {
        dneSeqHex = st.seqHex;
      }
      if (st.kind === 'replace' &&
          (st.ruleId || typeof st.ruleOrd === 'number')) {
        firedItems.push({
          id: st.ruleId || null,
          ord: typeof st.ruleOrd === 'number' ? st.ruleOrd : null,
          origin: st.origin || rulesetId,
        });
      }
      for (const sp of (st.shieldSpecs || [])) {
        if (sp.id || typeof sp.ord === 'number') {
          shieldItems.push({
            id: sp.id || null,
            ord: typeof sp.ord === 'number' ? sp.ord : null,
            origin: sp.origin || st.origin || rulesetId,
          });
        }
      }
    }
  }

  const primaryRule = firedItems[0] || shieldItems[0] || null;
  if (!primaryRule && dneSeqHex) {
    if (state.selectedId !== rulesetId || state.editorView !== 'donotemit') {
      state.selectedId = rulesetId;
      state.editorView = 'donotemit';
      syncTargetQueryParam('donotemit');
      renderRulesetList();
      renderEditorPanel(true);
    }
    clearFiredRuleHighlights();
    if (elCodegenPre) {
      const dneRow = elCodegenPre.querySelector(
          `[data-dne-seq="${CSS.escape(dneSeqHex)}"]`);
      if (dneRow) {
        dneRow.classList.add('is-fired');
        syncGutterTraceMarkers();
        scrollEditorToRuleSpan(dneRow);
      }
    }
    return;
  }
  const targetOrigin = (primaryRule && primaryRule.origin &&
                        state.byId.has(primaryRule.origin)) ?
      primaryRule.origin :
      rulesetId;

  if (state.selectedId !== targetOrigin || state.editorView !== 'xml') {
    state.selectedId = targetOrigin;
    state.editorView = 'xml';
    syncTargetQueryParam('xml');
    renderRulesetList();
    renderEditorPanel(true);
  }

  clearFiredRuleHighlights();

  const codeEl = elXmlHighlight;
  if (!codeEl) return;

  let firstHighlighted = null;
  for (const item of firedItems) {
    if (item.origin !== targetOrigin) continue;
    const sp = findRuleSpanInCodeEl(codeEl, item.ord, item.id);
    if (sp) {
      sp.classList.add('is-fired');
      if (!firstHighlighted) firstHighlighted = sp;
    }
  }
  for (const item of shieldItems) {
    if (item.origin !== targetOrigin) continue;
    const sp = findRuleSpanInCodeEl(codeEl, item.ord, item.id);
    if (sp) {
      sp.classList.add('is-shielded');
      if (!firstHighlighted) firstHighlighted = sp;
    }
  }
  syncGutterTraceMarkers();
  if (firstHighlighted) {
    scrollEditorToRuleSpan(firstHighlighted);
  }
}

// ===========================================================================
// Multi-font visual fidelity magnifier
// ===========================================================================

const DEVA_FONTS = [
  'Noto Sans Devanagari',
  'Noto Serif Devanagari',
  'Tiro Devanagari Hindi',
  'Tiro Devanagari Marathi',
  'Tiro Devanagari Sanskrit',
  'Akshar',
  'Annapurna SIL',
  'Mukta',
  'Anek Devanagari',
  'Baloo 2',
  'Eczar',
  'Hind',
  'Poppins',
  'Karma',
  'Kalam',
  'Rozha One',
  'Glegoo',
  'Halant',
  'Laila',
  'Sahitya',
  'Vesper Libre',
  'Yatra One',
  'Modak',
  'Teko',
  'Rajdhani',
  'Khand',
  'Yantramanav',
  'Martel',
  'Palanquin',
  'Pragati Narrow',
  'Sarala',
  'Tillana',
];
const FONT_POPOVER_INITIAL_COUNT = 8;

let devaFontsLoaded = false;
function ensureDevaFontsLoaded() {
  if (devaFontsLoaded) return;
  devaFontsLoaded = true;
  const chunks = [DEVA_FONTS.slice(0, 16), DEVA_FONTS.slice(16)];
  chunks.forEach((list, idx) => {
    const link = document.getElementById(`deva-fonts-link-${idx + 1}`);
    if (link && list.length > 0) {
      const families =
          list.map(f => `family=${f.replace(/ /g, '+')}`).join('&');
      link.href = `https://fonts.googleapis.com/css2?${families}&display=swap`;
      link.media = 'all';
    }
  });
}

function fontsForNativeText(text) {
  const cps = Orth.toCps(text);
  const selMeta =
      state.byId && state.byId.get ? state.byId.get(state.selectedId) : null;
  const langHint =
      String((selMeta && selMeta.lang) || state.selectedId || '').toLowerCase();
  const nastaliq = preferNastaliq(langHint);
  const arabFontsForLocale = () => {
    const base = EXTRA_SCRIPT_FONTS.Arab;
    ensureExtraScriptFontsLoaded('Arab', base);
    return nastaliq ? ['Noto Nastaliq Urdu'].concat(
                          base.filter(f => f !== 'Noto Nastaliq Urdu')) :
                      base;
  };
  for (const cp of cps) {
    if (Orth.inferIsoScriptFromCp && Orth.inferIsoScriptFromCp(cp) === 'Deva') {
      ensureDevaFontsLoaded();
      return DEVA_FONTS;
    }
  }
  for (const cp of cps) {
    const key = Orth.inferIsoScriptFromCp ? Orth.inferIsoScriptFromCp(cp) : '';
    if (key === 'Arab') return arabFontsForLocale();
    if (key && Object.prototype.hasOwnProperty.call(EXTRA_SCRIPT_FONTS, key)) {
      ensureExtraScriptFontsLoaded(key, EXTRA_SCRIPT_FONTS[key]);
      return EXTRA_SCRIPT_FONTS[key];
    }
    if (isExtendedLatinCp(cp)) {
      ensureExtraScriptFontsLoaded('Latn', EXTRA_SCRIPT_FONTS.Latn);
      return EXTRA_SCRIPT_FONTS.Latn;
    }
  }
  const activeSc = activeScriptTag();
  if (activeSc === 'Arab') return arabFontsForLocale();
  if (activeSc &&
      Object.prototype.hasOwnProperty.call(EXTRA_SCRIPT_FONTS, activeSc)) {
    ensureExtraScriptFontsLoaded(activeSc, EXTRA_SCRIPT_FONTS[activeSc]);
    return EXTRA_SCRIPT_FONTS[activeSc];
  }
  ensureDevaFontsLoaded();
  return DEVA_FONTS;
}

const elFontPopover = document.getElementById('font-popover');
const elFontPopoverTitle = document.getElementById('font-popover-title');
const elFontPopoverInspect = document.getElementById('font-popover-inspect');
const elFontPopoverStatus = document.getElementById('font-popover-status');
const elFontPopoverList = document.getElementById('font-popover-list');
let fontPopoverOpenedAt = 0;
let fontPopoverText = '';  // the characters on show, for the "Copy" button

function renderFontRowsHtml(fonts, sampleText, previewScript) {
  let html = '';
  for (const font of fonts) {
    const gfUrl = buildGoogleFontSpecimenUrl(font, sampleText, previewScript);
    html += `<div class="font-row">
      <a class="font-name-link" href="${
        escapeHtml(gfUrl)}" target="_blank" rel="noopener" title="Open ${
        escapeHtml(font)} on Google Fonts ↗">${escapeHtml(font)}</a>
      <span class="font-sample" style="font-family: '${font}', sans-serif;">${
        escapeHtml(sampleText)}</span>
    </div>`;
  }
  return html;
}

function updateFontPopoverFallbackStatus(fontList) {
  if (!elFontPopoverStatus) return;
  elFontPopoverStatus.hidden = true;
  if (typeof document === 'undefined' || !document.fonts ||
      !document.fonts.check || !fontList || !fontList.length) {
    return;
  }
  const checkFallback = () => {
    if (!elFontPopover || !elFontPopover.classList.contains('is-visible')) {
      return;
    }
    const probeFonts = fontList.slice(0, 3);
    const anyLoaded = probeFonts.some(f => {
      try {
        return document.fonts.check(`16px "${f}"`);
      } catch (_) {
        return true;
      }
    });
    if (!anyLoaded && document.fonts.status === 'loaded') {
      elFontPopoverStatus.textContent =
          'Webfonts offline — showing system fallback';
      elFontPopoverStatus.hidden = false;
    } else {
      elFontPopoverStatus.hidden = true;
    }
  };
  checkFallback();
  if (document.fonts.ready && document.fonts.ready.then) {
    document.fonts.ready.then(checkFallback).catch(() => {});
  }
}

function inferPreviewScriptForText(cps) {
  for (const cp of cps) {
    const sc = Orth.inferIsoScriptFromCp ? Orth.inferIsoScriptFromCp(cp) : null;
    if (sc) return sc;
  }
  for (const cp of cps) {
    if (isExtendedLatinCp(cp)) {
      return 'Latn';
    }
  }
  return activeScriptTag() || 'Deva';
}

function buildGoogleFontSpecimenUrl(font, sampleText, previewScript) {
  const familySlug = encodeURIComponent(font).replace(/%20/g, '+');
  const baseUrl = font.startsWith('Noto ') ?
      `https://fonts.google.com/noto/specimen/${familySlug}` :
      `https://fonts.google.com/specimen/${familySlug}`;
  return `${baseUrl}?specimen.preview.text=${
      encodeURIComponent(
          sampleText)}&preview.script=${encodeURIComponent(previewScript)}`;
}

function showFontPopover(rawText, anchorRect, opts) {
  const showDetails = Boolean(opts && opts.showDetails);
  const keepTooltip = Boolean(opts && opts.keepTooltip);
  const rawStr = String(rawText || '');
  const stripped = rawStr.replace(/\u25CC/g, '');
  const text = stripped.length > 0 ? stripped : rawStr.trim();
  if (!text) return;

  if (!keepTooltip) {
    hideTooltip();
  }
  fontPopoverOpenedAt = Date.now();
  fontPopoverText = text;

  const cps = Orth.toCps(text);
  const hasVisibleGlyph = cps.some(cp => !isInvisibleFormatOrSpaceCp(cp));
  const elFontPopoverHead =
      elFontPopover ? elFontPopover.querySelector('.font-popover-head') : null;
  if (elFontPopoverHead) elFontPopoverHead.hidden = false;
  if (elFontPopoverTitle) {
    elFontPopoverTitle.textContent =
        hasVisibleGlyph ? 'Displayed as:' : 'Code point:';
  }

  if (elFontPopoverInspect) {
    if (showDetails || !hasVisibleGlyph) {
      elFontPopoverInspect.hidden = false;
      elFontPopoverInspect.innerHTML =
          renderStringTopHtml(text, '') + renderCpGridHtml(text);
    } else {
      elFontPopoverInspect.hidden = true;
      elFontPopoverInspect.innerHTML = '';
    }
  }

  if (!hasVisibleGlyph) {
    if (elFontPopoverStatus) elFontPopoverStatus.hidden = true;
    if (elFontPopoverList) {
      elFontPopoverList.hidden = true;
      elFontPopoverList.innerHTML = '';
    }
  } else {
    if (elFontPopoverList) elFontPopoverList.hidden = false;
    const fontList = fontsForNativeText(text);
    const sampleText =
        (cps.length > 0 && Orth.isMark(cps[0])) ? `\u25CC${text}` : text;
    const previewScript = inferPreviewScriptForText(cps);
    const initialFonts = fontList.slice(0, FONT_POPOVER_INITIAL_COUNT);
    const extraFonts = fontList.slice(FONT_POPOVER_INITIAL_COUNT);
    let html = renderFontRowsHtml(initialFonts, sampleText, previewScript);
    if (extraFonts.length > 0) {
      html += `<button type="button" class="font-more-btn" id="btn-more-fonts">Show ${
          extraFonts.length} more fonts ▾</button>`;
    }
    elFontPopoverList.innerHTML = html;
    elFontPopoverList.scrollTop = 0;
    const moreBtn = elFontPopoverList.querySelector('#btn-more-fonts');
    if (moreBtn) {
      moreBtn.addEventListener('click', ev => {
        ev.preventDefault();
        ev.stopPropagation();
        moreBtn.insertAdjacentHTML(
            'beforebegin',
            renderFontRowsHtml(extraFonts, sampleText, previewScript));
        moreBtn.remove();
      });
    }
    updateFontPopoverFallbackStatus(fontList);
  }
  elFontPopover.classList.add('is-visible');
  elFontPopover.setAttribute('aria-hidden', 'false');

  const pad = 10;
  elFontPopover.style.maxHeight = '';
  let popRect = elFontPopover.getBoundingClientRect();
  const popW = popRect.width || 220;
  let left;
  let top;
  if (opts && opts.underAnchor) {
    // Directly under the anchor, or over it when that side has more room, and
    // never across it: a written sequence stays readable beside its
    // renderings. The font list shrinks when neither side fits it whole.
    const gap = 6;
    const roomBelow = window.innerHeight - anchorRect.bottom - gap - pad;
    const roomAbove = anchorRect.top - gap - pad;
    const below = popRect.height <= roomBelow || roomBelow >= roomAbove;
    elFontPopover.style.maxHeight =
        `${Math.max(150, Math.floor(below ? roomBelow : roomAbove))}px`;
    popRect = elFontPopover.getBoundingClientRect();
    left = Math.max(
        pad, Math.min(anchorRect.left, window.innerWidth - popW - pad));
    top = below ? anchorRect.bottom + gap :
                  anchorRect.top - gap - popRect.height;
  } else {
    const popH = popRect.height || 360;
    left = anchorRect.right + 8;
    if (left + popW + pad > window.innerWidth) {
      left = Math.max(pad, anchorRect.left - popW - 8);
    }
    top = anchorRect.top;
    if (top + popH + pad > window.innerHeight) {
      top = Math.max(pad, window.innerHeight - popH - pad);
    }
  }
  elFontPopover.style.transform =
      `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

function hideFontPopover() {
  if (elFontPopover) {
    elFontPopover.classList.remove('is-visible');
    elFontPopover.setAttribute('aria-hidden', 'true');
  }
}

// ===========================================================================
// Shareable permalink with URI-encoded JSON + base64url
// ===========================================================================

function showToast(msg, durationMs = 3000) {
  if (typeof document === 'undefined') return;
  let toastEl = document.getElementById('app-toast');
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.id = 'app-toast';
    toastEl.className = 'app-toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    toastEl.style.cssText =
        'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);' +
        'background:#202124;color:#fff;padding:8px 16px;border-radius:4px;' +
        'font-size:13px;z-index:9999;box-shadow:0 2px 6px rgba(0,0,0,0.3);' +
        'transition:opacity 0.2s;opacity:0;pointer-events:none;';
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = msg;
  toastEl.style.opacity = '1';
  if (toastEl._timer) clearTimeout(toastEl._timer);
  toastEl._timer = setTimeout(() => {
    toastEl.style.opacity = '0';
  }, durationMs);
}

function generatePermalink() {
  const stateObj = {
    f: 11,  // edits are v0.3-schema XML (mandatory id/parent/unicodeVersion,
            // always NFC, stable UCD names / <char>, <definitions>,
            // lookbehind/lookahead, U+XXXX): restore verbatim
    s: state.selectedId,
    v: state.editorView,
    c: Array.from(state.checkedIds),
    p: state.profile,
    h: state.hideComments,
  };
  if (state.showNativeChars) stateObj.n = 1;
  if (state.diffsOnly) stateObj.d = 1;
  if (state.sortCol) {
    stateObj.sc = state.sortCol;
    stateObj.sd = state.sortDir === 'desc' ? 'desc' : 'asc';
  }
  // Include edits only for modified bundled rulesets
  const edits = {};
  for (const [id, xml] of Object.entries(state.edits)) {
    if (!id.startsWith('url:') && isDirty(id)) edits[id] = xml;
  }
  if (Object.keys(edits).length > 0) stateObj.e = edits;

  // Include pasted / loaded URL rulesets when no ?load= URL is in query params
  let hasLoadQuery = false;
  try {
    const curParams = new URLSearchParams(window.location.search);
    hasLoadQuery = Boolean(curParams.get('load') || curParams.get('url'));
  } catch (_) { /* ignore */
  }
  const urlRulesets = state.rulesets.filter(r => r.group === 'Loaded from URL');
  if (urlRulesets.length > 0 && !hasLoadQuery) {
    stateObj.u = urlRulesets.map(
        r => Object.assign(
            {
              id: r.id,
              locale: r.lang || r.id.replace(/^url:/, ''),
              xml: activeXml(r.id),
            },
            r.system && r.system !== 'Loaded' ? {sys: r.system} : null));
  } else if (urlRulesets.length > 0) {
    for (const r of urlRulesets) {
      if (isDirty(r.id)) {
        if (!stateObj.e) stateObj.e = {};
        stateObj.e[r.id] = state.edits[r.id];
      }
    }
  }

  // Include custom strings (excluding ?tests= URL-loaded strings when ?tests=
  // is already preserved on the permalink URL)
  let hasTestsQuery = false;
  try {
    const curParams = new URLSearchParams(window.location.search);
    hasTestsQuery = Boolean(curParams.get('tests'));
  } catch (_) { /* ignore */
  }
  const custom = state.testStrings.filter(
      s => s.custom && !(hasTestsQuery && s.source === 'Loaded URL'));
  if (custom.length > 0)
    stateObj.t = custom.map(s => ({text: s.text, note: s.note}));

  try {
    const json = JSON.stringify(stateObj);
    const encoded = btoa(encodeURIComponent(json))
                        .replace(/\+/g, '-')
                        .replace(/\//g, '_')
                        .replace(/=+$/, '');
    const u = new URL(window.location.href);
    // Keep ?load= / ?tests=: the state refers to their rulesets and strings.
    // Drop only the deep-link parameters that the state itself supersedes.
    for (const k of ['profile', 'ruleset', 'target', 'sort']) {
      u.searchParams.delete(k);
    }
    const hash = `state=${encoded}`;
    if (hash.length > 500000) {
      showToast('Permalink exceeds maximum URL size (500,000 characters)');
      return window.location.href;
    }
    u.hash = hash;
    const finalUrl = u.toString();
    if (finalUrl.length > 500000) {
      showToast('Permalink exceeds maximum URL size (500,000 characters)');
      return window.location.href;
    }
    try {
      if (typeof window !== 'undefined' && window.history &&
          window.history.replaceState) {
        window.history.replaceState(null, '', finalUrl);
      }
    } catch (_) {
      showToast('Could not update browser history: URL too large');
    }
    return finalUrl;
  } catch (_) {
    return window.location.href;
  }
}

const VALID_EDITOR_VIEWS = ['donotemit', 'xml', 'icu', 'pynini', 'lgr'];

function normalizeEditorView(rawView) {
  // 'merged' named a retired tab; old links to it open the CLDR editor.
  if (rawView === 'cldr' || rawView === 'merged') return 'xml';
  return (typeof rawView === 'string' && VALID_EDITOR_VIEWS.includes(rawView)) ?
      rawView :
      null;
}

function restoreFromPermalink() {
  const hash = window.location.hash;
  if (!hash.startsWith('#state=')) return false;
  try {
    const encoded = hash.slice(7).replace(/-/g, '+').replace(/_/g, '/');
    const padded = encoded + '='.repeat((4 - encoded.length % 4) % 4);
    const json = decodeURIComponent(atob(padded));
    const obj = JSON.parse(json);
    if (!obj || typeof obj !== 'object') return false;
    // Rulesets are not loaded yet at this point; init() validates the selection
    // once they are.
    if (typeof obj.s === 'string' && obj.s) state.selectedId = obj.s;
    const normView = normalizeEditorView(obj.v);
    if (normView) state.editorView = normView;
    if (Array.isArray(obj.c)) {
      state.checkedIds.clear();
      for (const id of obj.c) {
        if (typeof id === 'string' && id) state.checkedIds.add(id);
      }
    }
    const canonP =
        obj.p && Orth.canonicalProfile ? Orth.canonicalProfile(obj.p) : obj.p;
    if (PROFILE_IDS.includes(canonP)) state.profile = canonP;
    if (obj.h !== undefined) state.hideComments = Boolean(obj.h);
    if (obj.n !== undefined) state.showNativeChars = Boolean(obj.n);
    if (obj.d !== undefined) state.diffsOnly = Boolean(obj.d);
    if (typeof obj.sc === 'string' && obj.sc) {
      state.sortCol = obj.sc;
      state.sortDir = obj.sd === 'desc' ? 'desc' : 'asc';
    }
    const isCurrentFmt = Number(obj.f) >= 11;
    if (Array.isArray(obj.u) && obj.u.length > 0) {
      state.permalinkUrlRulesets =
          obj.u
              .filter(
                  it => it && typeof it.xml === 'string' &&
                      typeof it.locale === 'string')
              .map(
                  it => isCurrentFmt ?
                      it :
                      ({
                        ...it,
                        xml: migrateLegacyOrthographyXml(
                            it.xml, {injectMissingMeta: true}),
                      }));
    }
    if (obj.e && typeof obj.e === 'object') {
      state.pendingLegacyEditMeta = !isCurrentFmt ? new Set() : null;
      for (const [ek, ev] of Object.entries(obj.e)) {
        if (typeof ev !== 'string') continue;
        // Only links written before v0.3 (f < 10) need migrating; a current
        // link must restore the sender's XML byte for byte.
        if (isCurrentFmt) {
          state.edits[ek] = String(ev);
        } else if (state.byId && state.byId.has(ek)) {
          const origAttrs = extractOrthTagAttrs(state.byId.get(ek).originalXml);
          state.edits[ek] = migrateLegacyOrthographyXml(ev, {
            injectMissingMeta: true,
            defaultId: origAttrs.orthId,
            defaultParent: origAttrs.parent,
          });
        } else {
          // Defer meta injection to init() once bundled rulesets' original
          // id/parent headers are loaded so child edits get parent= instead of
          // unicodeVersion="17.0".
          state.edits[ek] = String(ev);
          state.pendingLegacyEditMeta.add(ek);
        }
      }
    }
    if (Array.isArray(obj.t)) {
      // Restore custom strings in the sender's order as non-persisted session
      // rows so viewing a permalink never overwrites localStorage.
      const restored = [];
      obj.t.forEach((item, i) => {
        if (!item || typeof item.text !== 'string') return;
        const norm = normalizeTestItem(
            {
              id: derivedRowId('custom', item.text),
              text: item.text,
              note: item.note,
              source: 'Permalink',
              category: 'custom',
              custom: true,
              persisted: false,
            },
            i);
        if (norm) restored.push(norm);
      });
      state.testStrings = restored.concat(state.testStrings);
    }
    return true;
  } catch (_) {
    return false;
  }
}

// ===========================================================================
// RFC 7940 LGR XML & DoNotEmit paste import
// ===========================================================================

function detectAndConvertImport(rawText) {
  const trimmed = String(rawText || '').trim();
  const stripped = stripXmlCommentsAndPis(trimmed);
  // Detect LGR XML (including namespace-prefixed `<lgr:lgr ...>`)
  if (/^<(?:[A-Za-z_][\w.-]*:)?lgr[\s>/]/.test(stripped) ||
      (/<(?:[A-Za-z_][\w.-]*:)?lgr[\s>/]/.test(stripped) &&
       !stripped.includes('<orthography'))) {
    const converted = Orth.parseLgrToOrthography(trimmed);
    if (converted) return converted;
  }
  // Detect UCD DoNotEmit.txt format: lines like "093E 0947 ; 094B"
  // (◌ा + ◌े → ◌ो) or "0905 093E; 0906; Indic_Vowel_Letter" (अ + ◌ा → आ)
  const dneRe = /^[ \t]*[0-9A-Fa-f]{4,6}(?:[ \t]+[0-9A-Fa-f]{4,6})*[ \t]*;/m;
  if (dneRe.test(trimmed)) {
    const rawRules =
        Orth.parseDoNotEmitToOrthography(trimmed)
            .filter(r => r.kind !== 'Malayalam_Chillu')
            .map((r, i) => {
              const lhsStr = Orth.fromCps(r.from);
              const rhsStr = Orth.fromCps(r.to);
              const nfcRhsStr = Orth.nfc(rhsStr);
              const isPrefId = r.from.length > r.to.length && r.to.length > 0 &&
                  r.to.every((c, k) => r.from[k] === c);
              const suffixStr = isPrefId ? lhsStr.slice(rhsStr.length) : null;
              return {
                ...r,
                idx: i,
                lhsStr,
                rhsStr,
                nfcRhsStr,
                isPrefId,
                suffixStr
              };
            })
            .filter(
                r =>
                    !(r.rhsStr.startsWith(r.lhsStr) ||
                      r.nfcRhsStr.startsWith(r.lhsStr)));
    rawRules.sort((a, b) => (b.from.length - a.from.length) || (a.idx - b.idx));
    // Order feeder rules (whose RHS overlaps another rule's LHS, such as
    // अ + ◌ा → आ before आ + ◌े → ओ or ٷ → ٴى before ى + ◌ٔ → ئ) ahead of
    // their consumers so sequential <replace> passes converge in one call,
    // without reversing longer-before-shorter LHS containment order.
    const strOverlapsNonEmpty = (x, y) => {
      if (!x || !y) return false;
      if (x.includes(y) || y.includes(x)) return true;
      const lim = Math.min(x.length, y.length);
      for (let k = 1; k < lim; k++) {
        if (x.endsWith(y.slice(0, k)) || y.endsWith(x.slice(0, k))) return true;
      }
      return false;
    };
    const entries = rawRules;
    let rules;
    if (rawRules.length > 512) {
      rules = rawRules;
    } else {
      rules = [];
      const remaining = rawRules.slice();
      while (remaining.length > 0) {
        let pick = 0;
        for (let i = 0; i < remaining.length; i++) {
          const cand = remaining[i];
          const blockedByOther = remaining.some(
              (o, j) => j !== i &&
                  ((o.lhsStr !== cand.lhsStr &&
                    o.lhsStr.includes(cand.lhsStr)) ||
                   (!(o.lhsStr !== cand.lhsStr &&
                      cand.lhsStr.includes(o.lhsStr)) &&
                    (strOverlapsNonEmpty(o.rhsStr, cand.lhsStr) ||
                     (o.rhsStr !== cand.rhsStr &&
                      strOverlapsNonEmpty(cand.nfcRhsStr, cand.lhsStr)) ||
                     (() => {
                       const maxK = Math.min(
                           cand.lhsStr.length - 1, o.lhsStr.length - 1);
                       for (let k = 1; k <= maxK; k++) {
                         if (cand.lhsStr.endsWith(o.lhsStr.slice(0, k))) {
                           const candLhs = cand.lhsStr.slice(0, -k) + o.rhsStr;
                           if (entries.some(e3 => e3.lhsStr === candLhs)) {
                             return true;
                           }
                         }
                       }
                       return false;
                     })()))));
          if (!blockedByOther) {
            pick = i;
            break;
          }
        }
        rules.push(remaining.splice(pick, 1)[0]);
      }
    }
    if (rules.length > 0) {
      const fmtCp = Orth.uPlus || (c => 'U+' + Orth.hex4(c));

      const hasZwjViramaAaDel = rules.some(
          r => r.suffixStr === '\u094D\u093E' ||
              r.suffixStr === '\u094D\u200D\u093E');

      const patternLines = [];
      const visualLines = [];

      if (hasZwjViramaAaDel) {
        patternLines.push(
            '    <pattern id="dne_del" match="U+094D U+200D? U+093E"/>');
      }

      const seenPrefixCps = new Set();
      for (const r of rules) {
        let matchCps = r.from;
        let toCps = r.to;
        let lbCps = [];

        if (r.isPrefId) {
          lbCps = r.to;
          const lbKey = lbCps.map(Orth.hex4).join(' ');
          if (r.suffixStr === '\u094D\u093E' ||
              r.suffixStr === '\u094D\u200D\u093E') {
            if (seenPrefixCps.has(lbKey)) continue;
            seenPrefixCps.add(lbKey);
            const lbExpr = lbCps.map(fmtCp).join(' ');
            visualLines.push(
                `    <!-- ${lbKey} + (094D 093E | 094D 200D 093E) → ${lbKey} -->`);
            visualLines.push(
                `    <replace lookbehind="${lbExpr}" match="dne_del+" to=""/>`);
            continue;
          }
          matchCps = r.from.slice(r.to.length);
          toCps = [];
        }

        const lbExpr = lbCps.map(fmtCp).join(' ');
        const matchExpr = matchCps.map(fmtCp).join(' ');
        const toExpr = toCps.map(fmtCp).join(' ');
        const fromHex = r.from.map(Orth.hex4).join(' ');
        const toHex = r.to.map(Orth.hex4).join(' ');
        const patId = `dne_${r.idx}`;

        patternLines.push(`    <pattern id="${patId}" match="${matchExpr}"/>`);
        visualLines.push(`    <!-- ${fromHex} → ${toHex}${
            r.kind ? ' (' + r.kind + ')' : ''} -->`);
        let tag = `    <replace`;
        if (lbExpr) tag += ` lookbehind="${lbExpr}"`;
        tag += ` match="${patId}${toExpr ? '' : '+'}"`;
        if (toExpr) tag += ` to="${toExpr}"`;
        tag += `/>`;
        visualLines.push(tag);
      }

      const defsBlock = patternLines.length > 0 ?
          ['  <definitions>', ...patternLines, '  </definitions>'] :
          [];
      let dneScript = null;
      if (Orth.inferIsoScriptFromCp) {
        for (const r of rules) {
          for (const cp of r.from) {
            const sc = Orth.inferIsoScriptFromCp(cp);
            if (sc) {
              dneScript = sc;
              break;
            }
          }
          if (dneScript) break;
        }
      }
      const lines = [
        `<orthography id="${dneScript || 'Deva'}" unicodeVersion="17.0">`,
        '  <!-- Imported from UCD DoNotEmit.txt -->',
        ...defsBlock,
        '  <visual>',
        ...visualLines,
        '  </visual>',
        '</orthography>',
      ];
      return lines.join('\n');
    }
  }
  return null;
}


function bindEvents() {
  let activeHoverAccentEl = null;

  const clearHoverAccent = () => {
    if (activeHoverAccentEl) {
      activeHoverAccentEl.classList.remove('is-hovered');
      activeHoverAccentEl = null;
    }
  };

  const setHoverAccent = el => {
    if (activeHoverAccentEl === el) return;
    clearHoverAccent();
    if (el && el.classList) {
      el.classList.add('is-hovered');
      activeHoverAccentEl = el;
    }
  };

  const findRangeDashNearTarget = under => {
    if (!under || !under.closest) return null;
    const direct = under.closest('.xml-range-dash');
    if (direct) return direct;
    if (under.classList &&
        (under.classList.contains('xml-val-val') ||
         under.classList.contains('xml-match-val')) &&
        under.textContent === ' ') {
      for (const sib
               of [under.previousElementSibling, under.nextElementSibling]) {
        if (!sib) continue;
        if (sib.classList && sib.classList.contains('xml-range-dash'))
          return sib;
        if (sib.querySelector) {
          const inner = sib.querySelector('.xml-range-dash');
          if (inner) return inner;
        }
      }
    }
    return null;
  };

  const cancelXmlHover = () => {
    clearHoverAccent();
  };

  const resolveHoverElementText = el => {
    if (!el) return '';
    if (el.dataset && el.dataset.cp) {
      const cp = parseInt(el.dataset.cp, 16);
      return (!Number.isNaN(cp) && cp >= 0 && cp <= 0x10FFFF &&
              !(cp >= 0xD800 && cp <= 0xDFFF)) ?
          String.fromCodePoint(cp) :
          '';
    }
    const rawTxt = (el.textContent || '').trim();
    if (el.classList &&
        (el.classList.contains('xml-char-name') ||
         el.classList.contains('hl-char-name'))) {
      const cp = resolveHoverNamedCharCp(rawTxt);
      return cp !== null ? String.fromCodePoint(cp) : '';
    }
    const escHex = parseEscCpHex(rawTxt);
    if (escHex) {
      return String.fromCodePoint(parseInt(escHex, 16));
    }
    if (el.classList &&
        (el.classList.contains('cp-unit') || el.classList.contains('hl-esc') ||
         el.classList.contains('xml-esc'))) {
      if (/^[0-9A-Fa-f]{4,6}$/.test(rawTxt)) {
        const cp = parseInt(rawTxt, 16);
        return (!Number.isNaN(cp) && cp >= 0 && cp <= 0x10FFFF &&
                !(cp >= 0xD800 && cp <= 0xDFFF)) ?
            String.fromCodePoint(cp) :
            '';
      }
      return '';
    }
    if (el.classList && el.classList.contains('xml-char-esc')) {
      return '';
    }
    return el.textContent || '';
  };

  // Opens the font popover for a clicked character element. An element inside
  // a written sequence shows the whole sequence, with the popover under (or
  // over) the sequence so that it stays readable; any other element shows
  // what it names, with the popover beside it.
  const openCharPopover = (el, opts) => {
    const seq = charSequenceAt(el);
    const text = seq ? seq.text : resolveHoverElementText(el);
    if (!text) return false;
    showFontPopover(
        text,
        seq ? seq.range.getBoundingClientRect() : el.getBoundingClientRect(),
        Object.assign({showDetails: true, underAnchor: Boolean(seq)}, opts));
    return true;
  };

  // Hovering a code point or short name tints the sequence a click would open.
  // (Inside the CLDR editor the pointer is over the textarea, which reports
  // the token under it from its own mousemove handler.)
  document.addEventListener('mouseover', ev => {
    if (ev.target === elXmlTextarea) return;
    setSeqHover(
        ev.target && ev.target.closest ?
            ev.target.closest(
                '.hl-char-name, .hl-esc[data-cp], .xml-char-name, ' +
                '.xml-char-esc, .xml-esc, .char-name-hover[data-cp]') :
            null);
  });

  // Click inside #tooltip-popover: close button, jump to definition or usage,
  // follow § links, or click any character chip / named character / native
  // glyph to open second-level #font-popover ("Displayed as:") on top without
  // closing #tooltip-popover.
  elTooltip.addEventListener('click', ev => {
    if (ev.target && ev.target.closest && ev.target.closest('#tooltip-close')) {
      ev.preventDefault();
      ev.stopPropagation();
      hideFontPopover();
      hideTooltip();
      return;
    }
    if (ev.target && ev.target.closest && ev.target.closest('a[href]')) return;
    const jumpBtn = ev.target && ev.target.closest ?
        ev.target.closest('[data-jump-def-id]') :
        null;
    if (jumpBtn) {
      ev.preventDefault();
      ev.stopPropagation();
      hideFontPopover();
      jumpToDefinitionInEditor(
          jumpBtn.dataset.jumpDefId, jumpBtn.dataset.jumpDefOrigin || null);
      return;
    }
    const usageBtn = ev.target && ev.target.closest ?
        ev.target.closest('[data-jump-usage-id], [data-jump-usage-ord]') :
        null;
    if (usageBtn) {
      ev.preventDefault();
      ev.stopPropagation();
      hideFontPopover();
      jumpToElementInEditor(
          usageBtn.dataset.jumpUsageId || '',
          usageBtn.dataset.jumpUsageOrigin || null, false,
          usageBtn.dataset.jumpUsageOrd !== undefined &&
                  usageBtn.dataset.jumpUsageOrd !== '' ?
              Number(usageBtn.dataset.jumpUsageOrd) :
              null);
      return;
    }
    const charHit = ev.target && ev.target.closest ?
        ev.target.closest(
            '.set-char-chip[data-cp], .char-name-hover[data-cp], .native-hover') :
        null;
    if (charHit && openCharPopover(charHit, {keepTooltip: true})) {
      ev.stopPropagation();
    }
  });

  document.addEventListener('mousedown', ev => {
    if (elFontPopover && elFontPopover.contains(ev.target)) return;
    if (elTooltip && elTooltip.contains(ev.target)) {
      hideFontPopover();
      return;
    }
    clearHoverAccent();
    hideFontPopover();
    hideTooltip();
  });

  window.addEventListener('scroll', () => {
    if (Date.now() -
            Math.max(
                tooltipPinnedAt, fontPopoverOpenedAt, programmaticScrollAt) <
        160) {
      return;
    }
    clearHoverAccent();
    hideFontPopover();
    hideTooltip();
  }, {passive: true});

  // Subtle underline/dash highlight cue inside #xml-editor (modals open on
  // click only, never on hover).
  elXmlTextarea.addEventListener('mousemove', ev => {
    if (state.editorView !== 'xml' || ev.buttons !== 0) {
      clearHoverAccent();
      setSeqHover(null);
      return;
    }
    elXmlTextarea.style.pointerEvents = 'none';
    elXmlHighlight.style.pointerEvents = 'auto';
    const under = document.elementFromPoint(ev.clientX, ev.clientY);
    elXmlHighlight.style.pointerEvents = '';
    elXmlTextarea.style.pointerEvents = '';

    if (setSeqHover(
            under && under.closest ?
                under.closest('.xml-char-name, .xml-char-esc') :
                null)) {
      clearHoverAccent();
      return;
    }
    const dashSpan = findRangeDashNearTarget(under);
    if (dashSpan && dashSpan.dataset &&
        dashSpan.dataset.charOff !== undefined) {
      setHoverAccent(dashSpan);
      return;
    }
    const brSpan = under && under.closest ?
        under.closest('.xml-bracket-delim[data-char-off]') :
        null;
    if (brSpan) {
      setHoverAccent(brSpan);
      return;
    }
    const propSpan = under && under.closest ?
        under.closest('.xml-prop-delim[data-char-off], .xml-prop-tok[data-char-off]') :
        null;
    if (propSpan) {
      setHoverAccent(propSpan);
      return;
    }
    const refSpan = under && under.closest ?
        under.closest('.xml-ref, .xml-match-ref, .xml-val-to, .xml-val-id') :
        null;
    if (refSpan) {
      setHoverAccent(refSpan);
      return;
    }
    const escSpan = under && under.closest ?
        under.closest('.xml-char-esc, .xml-esc') :
        null;
    if (escSpan && resolveHoverElementText(escSpan)) {
      setHoverAccent(escSpan);
      return;
    }
    clearHoverAccent();
  });

  // Track whether #xml-editor already held focus before mousedown so routine
  // caret-placement clicks while actively editing don't pop tooltips over code
  // (Alt/Cmd/Ctrl+Click always inspects; plain click still works on first click
  // from outside or in read-only views).
  let xmlTextareaFocusedBeforeClick = false;
  elXmlTextarea.addEventListener('mousedown', () => {
    xmlTextareaFocusedBeforeClick = (document.activeElement === elXmlTextarea);
  });

  // Clicking inside #xml-editor opens:
  //   1. #font-popover ("Displayed as:") on character names / escapes / glyphs
  //   2. #tooltip-popover on character-range `-` dashes
  //   3. #tooltip-popover on referenced <set>/<pattern> ids (highlighting def)
  //   4. #tooltip-popover on XML element / id= declarations (listing usages)
  elXmlTextarea.addEventListener('click', ev => {
    if (state.editorView !== 'xml') return;
    if (elXmlTextarea.selectionStart !== elXmlTextarea.selectionEnd) return;
    if (!elXmlTextarea.readOnly && xmlTextareaFocusedBeforeClick &&
        !(ev.altKey || ev.metaKey || ev.ctrlKey)) {
      hideFontPopover();
      hideTooltip();
      return;
    }

    let under = null;
    if (ev.clientX || ev.clientY) {
      elXmlTextarea.style.pointerEvents = 'none';
      elXmlHighlight.style.pointerEvents = 'auto';
      under = document.elementFromPoint(ev.clientX, ev.clientY);
      elXmlHighlight.style.pointerEvents = '';
      elXmlTextarea.style.pointerEvents = '';
    }

    const nativeSpan = under && under.closest ?
        under.closest(
            '.xml-deva, .xml-deva-cmt, .xml-char-name, .xml-char-esc, .xml-esc') :
        null;
    if (nativeSpan && openCharPopover(nativeSpan)) return;

    const dashSpan = findRangeDashNearTarget(under);
    if (dashSpan && dashSpan.dataset &&
        dashSpan.dataset.charOff !== undefined) {
      const dashOff = Number(dashSpan.dataset.charOff);
      const rangeInfo = resolveRangeInfoAtDash(
          elXmlTextarea.value, dashOff, state.selectedId);
      if (rangeInfo) {
        clearDefHighlights();
        showTooltipAtRect(dashSpan.getBoundingClientRect(), rangeInfo, true);
        return;
      }
    }

    const brSpan = under && under.closest ?
        under.closest('.xml-bracket-delim[data-char-off]') :
        null;
    if (brSpan) {
      const brOff = Number(brSpan.dataset.charOff);
      const brInfo = resolveBracketSetInfoAtOffset(
          elXmlTextarea.value, brOff, state.selectedId);
      if (brInfo) {
        clearDefHighlights();
        showTooltipAtRect(brSpan.getBoundingClientRect(), brInfo, true);
        return;
      }
    }

    const propSpan = under && under.closest ?
        under.closest('.xml-prop-delim[data-char-off], .xml-prop-tok[data-char-off]') :
        null;
    if (propSpan) {
      const propOff = Number(propSpan.dataset.charOff);
      const propInfo = resolvePropSetInfoAtOffset(
          elXmlTextarea.value, propOff, state.selectedId);
      if (propInfo) {
        clearDefHighlights();
        showTooltipAtRect(propSpan.getBoundingClientRect(), propInfo, true);
        return;
      }
    }

    const refSpan = under && under.closest ?
        under.closest('.xml-ref, .xml-match-ref, .xml-val-to') :
        null;
    const refOff =
        (refSpan && refSpan.dataset && refSpan.dataset.charOff !== undefined) ?
        Number(refSpan.dataset.charOff) :
        elXmlTextarea.selectionStart;
    const hit = findReferencedIdAtOffset(elXmlTextarea.value, refOff);
    if (hit && hit.refId === 'EDGE') {
      const anchorEl = refSpan ||
          elXmlHighlight.querySelector(`[data-char-off="${hit.absStart}"]`) ||
          elXmlTextarea;
      clearDefHighlights();
      showTooltipAtRect(
          anchorEl.getBoundingClientRect(), EDGE_ANCHOR_INFO, true);
      return;
    }
    if (hit) {
      const rawDefInfo = resolveIdDefinitionInfo(
          state.selectedId, hit.refId, hit.preferParent);
      if (rawDefInfo) {
        const defInfo = applyDefHighlightAndViewportRule(rawDefInfo);
        const anchorEl = refSpan ||
            elXmlHighlight.querySelector(`[data-char-off="${hit.absStart}"]`) ||
            (under && under.closest ? under.closest('[data-tag-idx]') : null) ||
            elXmlTextarea;
        showTooltipAtRect(anchorEl.getBoundingClientRect(), defInfo, true);
        return;
      }
    }

    const span =
        under && under.closest ? under.closest('[data-tag-idx]') : null;
    if (span) {
      const idx = Number(span.dataset.tagIdx);
      const rawInfo = state.xmlHoverTags[idx];
      if (rawInfo) {
        clearDefHighlights();
        const info = enrichHoverInfoWithUsages(
            rawInfo, state.selectedId, state.selectedId);
        showTooltipAtRect(span.getBoundingClientRect(), info, true);
        return;
      }
    }

    hideFontPopover();
    hideTooltip();
  });

  elXmlTextarea.addEventListener('mouseleave', () => {
    clearHoverAccent();
    setSeqHover(null);
  });

  // Click inspection inside read-only #codegen-output (DoNotEmit, ICU, Pynini,
  // LGR)
  elCodegenPre.addEventListener('click', ev => {
    if (window.getSelection && window.getSelection().toString().length > 0)
      return;

    const nativeSpan = ev.target && ev.target.closest ?
        ev.target.closest(
            '.hl-deva, .xml-deva, .xml-deva-cmt, .hl-char-name, .xml-char-name, .xml-char-esc, .hl-esc[data-cp], .xml-esc') :
        null;
    if (nativeSpan && openCharPopover(nativeSpan)) return;

    if (state.editorView === 'lgr') {
      const srcText = elCodegenPre.dataset.rawCode || '';
      const dashSpan = findRangeDashNearTarget(ev.target);
      if (dashSpan && dashSpan.dataset &&
          dashSpan.dataset.charOff !== undefined) {
        const dashOff = Number(dashSpan.dataset.charOff);
        const rangeInfo =
            resolveRangeInfoAtDash(srcText, dashOff, state.selectedId);
        if (rangeInfo) {
          clearDefHighlights();
          showTooltipAtRect(dashSpan.getBoundingClientRect(), rangeInfo, true);
          return;
        }
      }
      const brSpan = ev.target && ev.target.closest ?
          ev.target.closest('.xml-bracket-delim[data-char-off]') :
          null;
      if (brSpan) {
        const brOff = Number(brSpan.dataset.charOff);
        const brInfo =
            resolveBracketSetInfoAtOffset(srcText, brOff, state.selectedId);
        if (brInfo) {
          clearDefHighlights();
          showTooltipAtRect(brSpan.getBoundingClientRect(), brInfo, true);
          return;
        }
      }
    }

    hideFontPopover();
    hideTooltip();
  });

  // Ruleset list: checkbox toggles table column, row click selects in panel
  elRulesetList.addEventListener('click', ev => {
    if (ev.target.closest('a')) return;
    const check = ev.target.closest('[data-check-id]');
    if (check) {
      const id = check.dataset.checkId;
      if (check.checked)
        state.checkedIds.add(id);
      else
        state.checkedIds.delete(id);
      renderComparisonTable();
      return;
    }
    const row = ev.target.closest('[data-ruleset-id]');
    if (row) {
      const wasKeyboard = ev.detail === 0 || ev.pointerType === '';
      state.selectedId = row.dataset.rulesetId;
      renderRulesetList();
      renderEditorPanel(true);
      if (wasKeyboard) {
        const nextBtn = elRulesetList.querySelector(`[data-ruleset-id="${CSS.escape(state.selectedId)}"] .ruleset-label`);
        if (nextBtn) nextBtn.focus();
      }
    }
  });

  elBtnToggleRules.addEventListener('click', () => {
    const willOpen = elRulesDrawer.hidden;
    elRulesDrawer.hidden = !willOpen;
    elBtnToggleRules.setAttribute('aria-expanded', String(willOpen));
    elBtnToggleRules.textContent = willOpen ? 'Load Rules ▴' : 'Load Rules ▾';
  });

  document.getElementById('btn-default-cols').addEventListener('click', () => {
    state.checkedIds =
        new Set(DEFAULT_CHECKED_IDS.filter(id => state.byId.has(id)));
    renderRulesetList();
    renderComparisonTable();
  });

  // Draggable vertical resizer between Rulesets & Test String Sources and Code
  // Panel
  if (elWorkbenchResizer && elWorkbenchGrid) {
    const clampSelectorWidth = rawW => {
      const gridRect = elWorkbenchGrid.getBoundingClientRect();
      const maxW = Math.max(240, Math.min(640, (gridRect.width || 1100) - 372));
      return Math.round(Math.max(220, Math.min(maxW, rawW)));
    };
    const applySelectorWidth = (w, persist) => {
      elWorkbenchGrid.style.setProperty('--selector-width', `${w}px`);
      const gridRect = elWorkbenchGrid.getBoundingClientRect();
      const rawPct = Math.round((w / (gridRect.width || 1100)) * 100);
      const pct = Math.max(20, Math.min(80, rawPct));
      elWorkbenchResizer.setAttribute('aria-valuenow', String(pct));
      if (persist) {
        try {
          window.localStorage.setItem(STORAGE_SPLIT_W_KEY, String(w));
        } catch (_) { /* ignore storage errors */
        }
      }
    };
    let resizeDrag = null;
    elWorkbenchResizer.addEventListener('pointerdown', ev => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      const selEl = elWorkbenchGrid.querySelector('.panel-selector');
      const startW = selEl ? selEl.getBoundingClientRect().width : 380;
      resizeDrag = {px: ev.clientX, startW};
      elWorkbenchResizer.classList.add('is-dragging');
      document.body.classList.add('is-resizing-panels');
      if (elWorkbenchResizer.setPointerCapture)
        elWorkbenchResizer.setPointerCapture(ev.pointerId);
    });
    elWorkbenchResizer.addEventListener('pointermove', ev => {
      if (!resizeDrag) return;
      const nextW =
          clampSelectorWidth(resizeDrag.startW + (ev.clientX - resizeDrag.px));
      applySelectorWidth(nextW, false);
    });
    const endPanelResize = ev => {
      if (!resizeDrag) return;
      const selEl = elWorkbenchGrid.querySelector('.panel-selector');
      if (selEl)
        applySelectorWidth(
            clampSelectorWidth(selEl.getBoundingClientRect().width), true);
      resizeDrag = null;
      elWorkbenchResizer.classList.remove('is-dragging');
      document.body.classList.remove('is-resizing-panels');
      if (ev && ev.pointerId !== undefined &&
          elWorkbenchResizer.hasPointerCapture &&
          elWorkbenchResizer.hasPointerCapture(ev.pointerId)) {
        elWorkbenchResizer.releasePointerCapture(ev.pointerId);
      }
    };
    elWorkbenchResizer.addEventListener('pointerup', endPanelResize);
    elWorkbenchResizer.addEventListener('pointercancel', endPanelResize);
    elWorkbenchResizer.addEventListener('dblclick', () => {
      elWorkbenchGrid.style.removeProperty('--selector-width');
      elWorkbenchResizer.setAttribute('aria-valuenow', '34');
      try {
        window.localStorage.removeItem(STORAGE_SPLIT_W_KEY);
      } catch (_) { /* ignore storage errors */
      }
    });
    elWorkbenchResizer.addEventListener('keydown', ev => {
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
      ev.preventDefault();
      const selEl = elWorkbenchGrid.querySelector('.panel-selector');
      const curW = selEl ? selEl.getBoundingClientRect().width : 380;
      const step = ev.shiftKey ? 48 : 20;
      const nextW =
          clampSelectorWidth(curW + (ev.key === 'ArrowRight' ? step : -step));
      applySelectorWidth(nextW, true);
    });
  }

  // Comments & Native chars toggles
  const refreshDisplayedEditorForToggle = () => {
    hideFontPopover();
    hideTooltip();
    const nextVal = displayedXmlForEditor(state.selectedId);
    elXmlTextarea.value = nextVal;
    syncSnapshotToDisplayed(state.selectedId, nextVal);
    renderCompileStatusAndCodegen();
    syncXmlHighlight();
  };
  if (elShowComments) {
    elShowComments.addEventListener('change', () => {
      state.hideComments = !elShowComments.checked;
      refreshDisplayedEditorForToggle();
    });
  }
  if (elShowNativeChars) {
    elShowNativeChars.addEventListener('change', () => {
      state.showNativeChars = Boolean(elShowNativeChars.checked);
      refreshDisplayedEditorForToggle();
    });
  }

  const jumpToActiveCompileError = () => {
    const errInfo = state.activeCompileError;
    if (!errInfo) return;
    const beforeLoc = captureEditorLocation();
    if (errInfo.targetId && errInfo.targetId !== state.selectedId &&
        state.byId.has(errInfo.targetId)) {
      const childId = state.selectedId;
      const targetComp = state.compiled.get(errInfo.targetId);
      state.selectedId = errInfo.targetId;
      state.editorView = 'xml';
      syncTargetQueryParam('xml');
      renderRulesetList();
      renderEditorPanel(true);
      if (targetComp && targetComp.ok) {
        state.activeCompileError =
            Object.assign({}, errInfo, {inCurrentBuffer: true});
        showIssueBox(
            'error', [`(via ${childId}) ${errInfo.message}`],
            'Click to jump to error line and column in CLDR editor', true);
        syncXmlHighlight();
        renderLineGutter();
      }
    } else if (state.editorView !== 'xml') {
      state.editorView = 'xml';
      syncTargetQueryParam('xml');
      syncEditorViewMode();
      renderCompileStatusAndCodegen();
      syncXmlHighlight();
    }
    const fresh = state.activeCompileError || errInfo;
    elXmlTextarea.focus();
    elXmlTextarea.setSelectionRange(fresh.caretOff, fresh.caretOff);
    const errRow = elLineGutter && elLineGutter.querySelector('.is-error-ln');
    const firstRow = elLineGutter && elLineGutter.querySelector('.gutter-ln');
    const errTop = (errRow && firstRow) ?
        errRow.offsetTop - firstRow.offsetTop :
        (fresh.visibleLine - 1) * 24;
    const targetTop =
        Math.max(0, errTop - Math.floor(elXmlTextarea.clientHeight / 2));
    elXmlTextarea.scrollTop = targetTop;
    elXmlHighlight.scrollTop = elXmlTextarea.scrollTop;
    if (elLineGutter) elLineGutter.scrollTop = elXmlTextarea.scrollTop;
    recordEditorJump(beforeLoc, 'compile-error');
  };

  if (elIssueMinimize) {
    elIssueMinimize.addEventListener('click', ev => {
      ev.stopPropagation();
      setIssueBoxMinimized(!issueBoxState.minimized);
    });
  }

  if (elIssueHead && elIssueBox) {
    elIssueHead.addEventListener('click', ev => {
      if (ev.target.closest('#issue-minimize') || ev.target.closest('a[href]')) {
        return;
      }
      if (window.getSelection && window.getSelection().toString().length > 0) {
        return;
      }
      if (openCharPopover(
              ev.target.closest('.char-name-hover[data-cp], .native-hover'))) {
        return;
      }
      // On a single compile error, clicking the 1-line bar jumps straight to
      // the offending line and column.
      if (state.activeCompileError && issueBoxState.minimized) {
        jumpToActiveCompileError();
        return;
      }
      setIssueBoxMinimized(!issueBoxState.minimized);
    });
  }

  elIssueBox.addEventListener('click', ev => {
    if (ev.target.closest('.issue-head')) return;
    // A selection means the reader is copying the message, not asking to jump.
    if (window.getSelection && window.getSelection().toString().length > 0) {
      return;
    }
    if (ev.target.closest('a[href]')) return;
    if (openCharPopover(
            ev.target.closest('.char-name-hover[data-cp], .native-hover'))) {
      return;
    }
    if (!state.activeCompileError) {
      const row = ev.target.closest('[data-issue-idx]');
      if (!row) return;
      const j = state.activeStaticIssues[Number(row.dataset.issueIdx)];
      if (j && (j.jumpId || typeof j.jumpOrd === 'number')) {
        const beforeLoc = captureEditorLocation();
        const originId = j.jumpOrigin || state.selectedId;
        jumpToElementInEditor(
            j.jumpId || '', originId, Boolean(j.jumpIsDecl), j.jumpOrd, beforeLoc);
      }
      return;
    }
    jumpToActiveCompileError();
  });

  elXmlTextarea.addEventListener('scroll', () => {
    elXmlHighlight.scrollTop = elXmlTextarea.scrollTop;
    elXmlHighlight.scrollLeft = elXmlTextarea.scrollLeft;
    if (elLineGutter && state.editorView === 'xml') {
      elLineGutter.scrollTop = elXmlTextarea.scrollTop;
    }
    if (Date.now() -
            Math.max(
                tooltipPinnedAt, fontPopoverOpenedAt, programmaticScrollAt) <
        160) {
      return;
    }
    cancelXmlHover();
    hideFontPopover();
    hideTooltip();
  }, {passive: true});

  elCodegenPre.addEventListener('scroll', () => {
    if (elLineGutter && state.editorView !== 'xml') {
      elLineGutter.scrollTop = elCodegenPre.scrollTop;
    }
    if (Date.now() -
            Math.max(
                tooltipPinnedAt, fontPopoverOpenedAt, programmaticScrollAt) <
        160) {
      return;
    }
    hideFontPopover();
    hideTooltip();
  }, {passive: true});

  // Live XML editor (indefinite Undo/Redo stack + instant syntax highlight +
  // 300ms compile debounce)
  let editTimer = null;

  const hasProseXmlComments = xmlStr => {
    const re = /<!--[\s\S]*?-->/g;
    let m;
    while ((m = re.exec(String(xmlStr || ''))) !== null) {
      if (isValidProseXmlComment(m[0])) return true;
    }
    return false;
  };

  const proseCommentsKey = xmlStr => {
    const s = String(xmlStr || '');
    const out = [];
    const re = /<!--[\s\S]*?-->/g;
    let elemIdx = 0;
    let lastEnd = 0;
    let m;
    while ((m = re.exec(s)) !== null) {
      const tags = s.slice(lastEnd, m.index).match(/<[A-Za-z/]/g);
      if (tags) elemIdx += tags.length;
      lastEnd = m.index + m[0].length;
      if (isValidProseXmlComment(m[0])) {
        out.push(`${elemIdx}:${m[0].replace(/\s+/g, ' ').trim()}`);
      }
    }
    return out.join('\n');
  };

  const updateXmlBufferEditState =
      (id, val, editedHiddenFlag, explicitBackingEdit) => {
        const meta = state.byId.get(id);
        const canonVal = state.showNativeChars ?
            canonicalizeNativeCharsInXml(val, scriptTagForRuleset(id), id) :
            val;
        let effectiveEdit = canonVal;
        if (explicitBackingEdit !== undefined) {
          effectiveEdit = explicitBackingEdit;
        } else if (state.hideComments) {
          const origXml = meta ? meta.originalXml : '';
          const backingSources = [origXml, state.edits[id]].filter(Boolean);
          const candidate = backingSources.length > 0 ?
              reattachBackingXmlComments(canonVal, backingSources) :
              canonVal;
          // Never allow hidden comment reattachment to manufacture an XML parse
          // error when the user's visible editor buffer parses cleanly.
          if (candidate !== canonVal && Orth.parseOrthography &&
              Orth.parseOrthography(canonVal).orth &&
              !Orth.parseOrthography(candidate).orth) {
            effectiveEdit = canonVal;
          } else {
            effectiveEdit = candidate;
          }
        }
        const unwrappedVal = Orth.unwrapXmlTags(effectiveEdit);
        const isDisplayClean = Boolean(
            meta &&
            Orth.unwrapXmlTags(val) ===
                Orth.unwrapXmlTags(cleanDisplayedXmlForEditor(id)) &&
            (!state.hideComments ||
             proseCommentsKey(effectiveEdit) ===
                 proseCommentsKey(meta.originalXml)));
        if (meta &&
            (unwrappedVal === Orth.unwrapXmlTags(meta.originalXml) ||
             isDisplayClean)) {
          delete state.edits[id];
          state.editedWhileHidden.delete(id);
        } else {
          if (hasProseXmlComments(effectiveEdit) ||
              hasProseXmlComments(canonVal)) {
            state.editedWhileHidden.delete(id);
          } else if (editedHiddenFlag !== undefined) {
            if (editedHiddenFlag)
              state.editedWhileHidden.add(id);
            else
              state.editedWhileHidden.delete(id);
          } else if (state.hideComments) {
            state.editedWhileHidden.add(id);
          }
          state.edits[id] = effectiveEdit;
        }
        savePersistedEdits();
      };

  const restoreEditorLocation = loc => {
    if (!loc) return;
    const targetId =
        state.byId.has(loc.selectedId) ? loc.selectedId : state.selectedId;
    const targetView = loc.editorView || 'xml';
    if (state.selectedId !== targetId || state.editorView !== targetView) {
      state.selectedId = targetId;
      state.editorView = targetView;
      syncTargetQueryParam(targetView);
      renderRulesetList();
      renderEditorPanel(true);
    }
    clearFiredRuleHighlights();
    if (state.editorView === 'xml') {
      const val = elXmlTextarea.value;
      const s0 = Math.max(0, Math.min(loc.selStart || 0, val.length));
      const s1 = Math.max(s0, Math.min(loc.selEnd || s0, val.length));
      elXmlTextarea.focus({preventScroll: true});
      elXmlTextarea.setSelectionRange(s0, s1);
      elXmlTextarea.scrollTop = loc.scrollTop || 0;
      elXmlTextarea.scrollLeft = loc.scrollLeft || 0;
      elXmlHighlight.scrollTop = elXmlTextarea.scrollTop;
      elXmlHighlight.scrollLeft = elXmlTextarea.scrollLeft;
      if (elLineGutter) elLineGutter.scrollTop = elXmlTextarea.scrollTop;
    } else {
      elCodegenPre.scrollTop = loc.scrollTop || 0;
      elCodegenPre.scrollLeft = loc.scrollLeft || 0;
      if (elLineGutter) elLineGutter.scrollTop = elCodegenPre.scrollTop;
    }
    if (loc.windowScrollY !== undefined &&
        Math.abs((window.scrollY || 0) - loc.windowScrollY) > 4) {
      window.scrollTo({top: loc.windowScrollY, behavior: 'auto'});
    }
  };

  const applyHistorySnapshot = (id, snap) => {
    if (!state.byId.has(id)) return;  // its ruleset has been replaced
    closeAutocompleteMenu();
    const switchingRuleset = state.selectedId !== id && state.byId.has(id);
    if (switchingRuleset) {
      state.selectedId = id;
    }
    if (state.editorView !== 'xml') {
      state.editorView = 'xml';
      syncTargetQueryParam('xml');
    }
    syncEditorViewMode();
    clearTimeout(editTimer);
    state.activeCompileError = null;
    if (snap.hideComments !== undefined &&
        Boolean(snap.hideComments) !== state.hideComments) {
      state.hideComments = Boolean(snap.hideComments);
      if (elShowComments) elShowComments.checked = !state.hideComments;
    }
    if (snap.showNativeChars !== undefined &&
        Boolean(snap.showNativeChars) !== state.showNativeChars) {
      state.showNativeChars = Boolean(snap.showNativeChars);
      if (elShowNativeChars) {
        elShowNativeChars.checked = Boolean(state.showNativeChars);
      }
    }
    elXmlTextarea.value = snap.value;
    updateXmlBufferEditState(
        id, snap.value, snap.editedWhileHidden, snap.backingEdit);
    state.currentSnap.set(id, {
      value: snap.value,
      selStart: snap.selStart,
      selEnd: snap.selEnd,
      scrollTop: snap.scrollTop || 0,
      hideComments: state.hideComments,
      showNativeChars: state.showNativeChars,
      editedWhileHidden: state.editedWhileHidden.has(id),
      backingEdit: Object.prototype.hasOwnProperty.call(state.edits, id) ?
          state.edits[id] :
          undefined,
      ts: 0,
      kind: 'hist',
    });
    recompileAll();
    refreshDerivedTestStrings();
    populateFilterDropdowns();
    renderRulesetList();
    renderCompileStatusAndCodegen();
    syncXmlHighlight();
    renderComparisonTable();
    refreshOpenTrace();
    syncUndoResetButtons();
    elXmlTextarea.focus({preventScroll: true});
    const s0 = Math.max(0, Math.min(snap.selStart || 0, snap.value.length));
    const s1 = Math.max(s0, Math.min(snap.selEnd || s0, snap.value.length));
    elXmlTextarea.setSelectionRange(s0, s1);
    if (snap.scrollTop !== undefined) {
      elXmlTextarea.scrollTop = snap.scrollTop;
      elXmlHighlight.scrollTop = elXmlTextarea.scrollTop;
      if (elLineGutter) elLineGutter.scrollTop = elXmlTextarea.scrollTop;
    }
  };

  const captureActiveXmlSnap = (rsId, fallback) =>
      (state.selectedId === rsId && state.editorView === 'xml') ?
      {
        value: elXmlTextarea.value,
        selStart: elXmlTextarea.selectionStart,
        selEnd: elXmlTextarea.selectionEnd,
        scrollTop: elXmlTextarea.scrollTop,
        hideComments: state.hideComments,
        showNativeChars: state.showNativeChars,
        editedWhileHidden: state.editedWhileHidden.has(rsId),
        backingEdit: Object.prototype.hasOwnProperty.call(state.edits, rsId) ?
            state.edits[rsId] :
            undefined,
      } :
      (fallback || state.currentSnap.get(rsId));

  const stepBackEditorJump = () => {
    if (state.navHistory.length === 0) return false;
    closeAutocompleteMenu();
    hideTooltip();
    const entry = state.navHistory.pop();
    restoreEditorLocation(entry.before);
    syncUndoResetButtons();
    return true;
  };

  const undoEditorAction = () => {
    if (state.undoHistory.length === 0) return false;
    closeAutocompleteMenu();
    hideTooltip();
    const entry = state.undoHistory.pop();
    const rsId = entry.rulesetId;
    const curSnap = captureActiveXmlSnap(rsId, entry.after);
    state.redoHistory.push({
      kind: 'edit',
      rulesetId: rsId,
      before: entry.before,
      after: curSnap,
    });
    applyHistorySnapshot(rsId, entry.before);
    return true;
  };

  const redoEditorAction = () => {
    if (state.redoHistory.length === 0) return false;
    closeAutocompleteMenu();
    hideTooltip();
    const entry = state.redoHistory.pop();
    const rsId = entry.rulesetId;
    const curSnap = captureActiveXmlSnap(rsId, entry.before);
    state.undoHistory.push({
      kind: 'edit',
      rulesetId: rsId,
      before: curSnap,
      after: entry.after,
    });
    applyHistorySnapshot(rsId, entry.after);
    return true;
  };

  for (const selEvt of ['keyup', 'mouseup', 'select']) {
    elXmlTextarea.addEventListener(selEvt, () => {
      const snap = state.currentSnap.get(state.selectedId);
      if (snap && snap.value === elXmlTextarea.value) {
        snap.selStart = elXmlTextarea.selectionStart;
        snap.selEnd = elXmlTextarea.selectionEnd;
        snap.scrollTop = elXmlTextarea.scrollTop;
      }
    });
  }

  // =========================================================================
  // Token-anchored Undo Coalescing, Cmd+/ Comment Toggle, & Live Autocomplete
  // =========================================================================
  const elAutocomplete = document.getElementById('autocomplete-popover');
  let acState =
      {items: [], index: 0, replaceStart: 0, replaceEnd: 0, open: false};

  /**
   * Identifies the single identifier/character-name/codepoint slot touched by
   * an edit from `prevText` -> `nextText`, returning
   * `${rulesetId}:${tokenStart}` when the edit stays inside a single
   * `[A-Za-z0-9_+.-]` token (typing, backspacing, deleting, or accepting
   * autocomplete), or `null` when the edit crosses whitespace, quotes, tags, or
   * newlines.
   * @param {string} rulesetId
   * @param {string} prevText
   * @param {string} nextText
   * @return {?string}
   */
  const computeTokenEditSiteKey = (rulesetId, prevText, nextText) => {
    if (prevText === nextText) return null;
    let p = 0;
    const minLen = Math.min(prevText.length, nextText.length);
    while (p < minLen && prevText.charCodeAt(p) === nextText.charCodeAt(p)) p++;
    let s = 0;
    while (s < (minLen - p) &&
           prevText.charCodeAt(prevText.length - 1 - s) ===
               nextText.charCodeAt(nextText.length - 1 - s)) {
      s++;
    }
    const removed = prevText.slice(p, prevText.length - s);
    const added = nextText.slice(p, nextText.length - s);
    const tokCharRe = /^[A-Za-z0-9_+.-]*$/;
    if (!tokCharRe.test(removed) || !tokCharRe.test(added)) return null;
    let tokStart = p;
    while (tokStart > 0 && /[A-Za-z0-9_+.-]/.test(nextText[tokStart - 1])) {
      tokStart--;
    }
    return `${rulesetId}:${tokStart}`;
  };

  const commitProgrammaticEditorValue =
      (nextVal, selStart, selEnd, coalesceSiteKey = null) => {
        const id = state.selectedId;
        if (!state.byId.has(id)) return;
        state.activeCompileError = null;
        ensureHistoryForRuleset(id, elXmlTextarea.value);
        const prev = state.currentSnap.get(id);
        const curScroll = elXmlTextarea.scrollTop;
        elXmlTextarea.value = nextVal;
        elXmlTextarea.setSelectionRange(selStart, selEnd);
        elXmlTextarea.scrollTop = curScroll;

        if (prev && prev.value !== nextVal) {
          const topEntry = state.undoHistory.length > 0 ?
              state.undoHistory[state.undoHistory.length - 1] :
              null;
          const shouldCoalesce = Boolean(
              coalesceSiteKey && prev.siteKey === coalesceSiteKey && topEntry &&
              topEntry.kind === 'edit' && topEntry.rulesetId === id);
          updateXmlBufferEditState(id, nextVal);
          const curBackingEdit =
              Object.prototype.hasOwnProperty.call(state.edits, id) ?
              state.edits[id] :
              undefined;
          const nextSnap = {
            value: nextVal,
            selStart,
            selEnd,
            scrollTop: curScroll,
            hideComments: state.hideComments,
            showNativeChars: state.showNativeChars,
            editedWhileHidden: state.editedWhileHidden.has(id),
            backingEdit: curBackingEdit,
          };
          if (shouldCoalesce) {
            if (nextSnap.value === topEntry.before.value) {
              state.undoHistory.pop();
            } else {
              topEntry.after = nextSnap;
            }
          } else {
            state.undoHistory.push({
              kind: 'edit',
              rulesetId: id,
              before: {
                value: prev.value,
                selStart: prev.selStart,
                selEnd: prev.selEnd,
                scrollTop: prev.scrollTop || 0,
                hideComments: prev.hideComments !== undefined ?
                    prev.hideComments :
                    state.hideComments,
                showNativeChars: prev.showNativeChars !== undefined ?
                    prev.showNativeChars :
                    state.showNativeChars,
                editedWhileHidden: prev.editedWhileHidden,
                backingEdit: prev.backingEdit,
              },
              after: nextSnap,
            });
          }
          state.redoHistory.length = 0;
          state.currentSnap.set(id, Object.assign({}, nextSnap, {
            ts: Date.now(),
            kind: coalesceSiteKey ? 'type' : 'cmd',
            siteKey: coalesceSiteKey,
          }));
        } else {
          updateXmlBufferEditState(id, nextVal);
        }

        clearTimeout(editTimer);
        recompileAll();
        refreshDerivedTestStrings();
        populateFilterDropdowns();
        renderRulesetList();
        renderCompileStatusAndCodegen();
        syncXmlHighlight();
        syncUndoResetButtons();
        renderComparisonTable();
        refreshOpenTrace();
      };

  /**
   * Toggles XML `<!-- ... -->` comments on the selected line(s) or enclosing
   * multi-line leaf `<tag .../>` element when pressing `Cmd+/` (`Ctrl+/`).
   */
  const toggleXmlCommentSelection = () => {
    if (state.editorView !== 'xml' || elXmlTextarea.readOnly) return;
    const text = elXmlTextarea.value;
    let selA = elXmlTextarea.selectionStart;
    let selB = elXmlTextarea.selectionEnd;
    if (selB > selA && text[selB - 1] === '\n') selB--;

    // Expand to full line boundaries
    let lineStart = text.lastIndexOf('\n', Math.max(0, selA - 1)) + 1;
    let lineEndIdx = text.indexOf('\n', selB);
    let lineEnd = lineEndIdx < 0 ? text.length : lineEndIdx;

    // If selection overlaps an existing multi-line `<!-- ... -->` comment,
    // expand to enclose that whole comment block (including when the caret sits
    // at column 1 before `<!--`) so Cmd+/ uncomments cleanly without splitting.
    const cmtRe = /<!--[\s\S]*?-->/g;
    let cm;
    while ((cm = cmtRe.exec(text)) !== null) {
      const c0 = cm.index;
      const c1 = c0 + cm[0].length;
      if (c0 < lineEnd && c1 > lineStart) {
        const cLineStart = text.lastIndexOf('\n', Math.max(0, c0 - 1)) + 1;
        const ce = text.indexOf('\n', c1);
        const cLineEnd = ce < 0 ? text.length : ce;
        lineStart = Math.min(lineStart, cLineStart);
        lineEnd = Math.max(lineEnd, cLineEnd);
      }
    }

    // If selection overlaps a multi-line leaf XML tag (such as wrapped
    // `<set id="matra"\n value="..."/>`), expand to the full tag (skipping
    // existing comments and respecting quoted `/>`) so Cmd+/ never leaves
    // broken half-commented attributes.
    const sliceCheck = text.slice(lineStart, lineEnd);
    if (!/^\s*<!--/.test(sliceCheck)) {
      const leafTagRe = new RegExp(XML_LEAF_TAG_SCAN_RE_SRC, 'g');
      let tm;
      while ((tm = leafTagRe.exec(text)) !== null) {
        if (tm[0].startsWith('<!--')) continue;
        const t0 = tm.index;
        const t1 = t0 + tm[0].length;
        if (t0 < lineEnd && t1 > lineStart &&
            (t0 < lineStart || t1 > lineEnd)) {
          const tLineStart = text.lastIndexOf('\n', Math.max(0, t0 - 1)) + 1;
          const te = text.indexOf('\n', t1);
          const tLineEnd = te < 0 ? text.length : te;
          lineStart = Math.min(lineStart, tLineStart);
          lineEnd = Math.max(lineEnd, tLineEnd);
        }
      }
    }

    const block = text.slice(lineStart, lineEnd);
    const lines = block.split('\n');
    const nonEmpty = lines.filter(l => l.trim().length > 0);
    if (nonEmpty.length === 0) return;

    const trimmedBlock = block.trim();
    const isSingleWrappedComment = trimmedBlock.startsWith('<!--') &&
        trimmedBlock.endsWith('-->') &&
        !trimmedBlock.slice(4, -3).includes('-->');
    const allLinesCommented = nonEmpty.every(l => {
      const t = l.trim();
      return t.startsWith('<!--') && t.endsWith('-->') &&
          !t.slice(4, -3).includes('-->');
    });

    let replacement;
    if (allLinesCommented) {
      replacement = lines
                        .map(l => {
                          if (!l.trim()) return l;
                          return l.replace(
                              /^([\s\S]*?)<!-- ?([\s\S]*?) ?-->([\s\S]*)$/,
                              (_, ind, body, tail) =>
                                  ind + unescapeCommentDashes(body) + tail);
                        })
                        .join('\n');
    } else if (isSingleWrappedComment) {
      replacement = block.replace(
          /^([\s\S]*?)<!-- ?([\s\S]*?) ?-->([\s\S]*)$/,
          (_, ind, body, tail) => ind + unescapeCommentDashes(body) + tail);
    } else {
      // Comment out the block cleanly, preserving common indentation and
      // escaping any inner `--` runs (`---` -> `- - -`) so XML comments stay
      // well-formed.
      let minIndent = Infinity;
      for (const l of nonEmpty) {
        const mInd = /^[ \t]*/.exec(l)[0].length;
        if (mInd < minIndent) minIndent = mInd;
      }
      if (!Number.isFinite(minIndent)) minIndent = 0;
      const indentStr = nonEmpty[0].slice(0, minIndent);
      if (lines.length === 1) {
        const inner = escapeCommentDashes(lines[0].slice(minIndent));
        replacement = `${indentStr}<!-- ${inner} -->`;
      } else {
        const innerBlock = escapeCommentDashes(
            lines.map((l, idx) => idx === 0 ? l.slice(minIndent) : l)
                .join('\n'));
        replacement = `${indentStr}<!-- ${innerBlock} -->`;
      }
    }

    const nextText =
        text.slice(0, lineStart) + replacement + text.slice(lineEnd);
    const wasCollapsed =
        elXmlTextarea.selectionStart === elXmlTextarea.selectionEnd;
    const nextSelA = wasCollapsed ?
        Math.min(
            lineStart + replacement.length,
            Math.max(lineStart, selA + (replacement.length - block.length))) :
        lineStart;
    const nextSelB = wasCollapsed ? nextSelA : lineStart + replacement.length;
    hideAutocomplete();
    commitProgrammaticEditorValue(nextText, nextSelA, nextSelB, null);
  };

  // --- Live Autocomplete Engine ---
  const hideAutocomplete = () => {
    acState.open = false;
    acState.items = [];
    if (elXmlTextarea) {
      elXmlTextarea.removeAttribute('aria-activedescendant');
    }
    if (elAutocomplete) {
      elAutocomplete.hidden = true;
      elAutocomplete.setAttribute('aria-hidden', 'true');
      elAutocomplete.innerHTML = '';
    }
  };
  closeAutocompleteMenu = hideAutocomplete;

  const TAG_TEMPLATES = Object.freeze(Object.assign(Object.create(null), {
    definitions: Object.freeze({
      insert: 'definitions>\n    \n  </definitions>',
      caretDelta: 'definitions>\n    '.length,
      meta: 'Declarations block (§6.1)'
    }),
    char: Object.freeze({
      insert: 'char id="" value="U+"/>',
      caretDelta: 'char id="'.length,
      meta: 'Character alias (§6.1)'
    }),
    set: Object.freeze({
      insert: 'set id="" value=""/>',
      caretDelta: 'set id="'.length,
      meta: 'Character set (§6.1)'
    }),
    pattern: Object.freeze({
      insert: 'pattern id="" match=""/>',
      caretDelta: 'pattern id="'.length,
      meta: 'Sequence pattern (§6.2)'
    }),
    validation: Object.freeze({
      insert: 'validation>\n    \n  </validation>',
      caretDelta: 'validation>\n    '.length,
      meta: 'Validation block (§3)'
    }),
    visual: Object.freeze({
      insert: 'visual>\n    \n  </visual>',
      caretDelta: 'visual>\n    '.length,
      meta: 'Visual block (§4.1)'
    }),
    reading: Object.freeze({
      insert: 'reading>\n    \n  </reading>',
      caretDelta: 'reading>\n    '.length,
      meta: 'Reading block (§4.2)'
    }),
    matching: Object.freeze({
      insert: 'matching>\n    \n  </matching>',
      caretDelta: 'matching>\n    '.length,
      meta: 'Matching block (§4.3)'
    }),
    skeleton: Object.freeze({
      insert: 'skeleton>\n    \n  </skeleton>',
      caretDelta: 'skeleton>\n    '.length,
      meta: 'Skeleton block (§4.4, §7.1)'
    }),
    reject: Object.freeze({
      insert: 'reject match=""/>',
      caretDelta: 'reject match="'.length,
      meta: 'Forbidden substring (§3)'
    }),
    accept: Object.freeze({
      insert: 'accept match=""/>',
      caretDelta: 'accept match="'.length,
      meta: 'Whole-string grammar (§3)'
    }),
    keep: Object.freeze({
      insert: 'keep match=""/>',
      caretDelta: 'keep match="'.length,
      meta: 'Contextual shield (§6.1.1)'
    }),
    replace: Object.freeze({
      insert: 'replace match=""/>',
      caretDelta: 'replace match="'.length,
      meta: 'Contextual replace (§6.1)'
    }),
  }));

  const ALLOWED_ATTRS_BY_TAG =
      Object.freeze(Object.assign(Object.create(null), {
        orthography: Object.freeze(['id', 'parent', 'unicodeVersion']),
        definitions: Object.freeze([]),
        char: Object.freeze(['id', 'value']),
        set: Object.freeze(['id', 'value']),
        pattern: Object.freeze(['id', 'match']),
        reject: Object.freeze(['lookbehind', 'match', 'lookahead']),
        accept: Object.freeze(['match']),
        keep: Object.freeze(['lookbehind', 'match', 'lookahead']),
        replace: Object.freeze(['lookbehind', 'match', 'lookahead', 'to']),
      }));

  const findEnclosingContainerTag = (xml, pos) => {
    const stack = [];
    const re =
        /<!--[\s\S]*?(?:-->|$)|<\/?([A-Za-z_][A-Za-z0-9_.-]*)\b(?:"[^"]*"|'[^']*'|[^>"'<])*?(\/?)>/g;
    let m;
    while ((m = re.exec(xml)) !== null) {
      if (m.index >= pos) break;
      const full = m[0];
      if (full.startsWith('<!--')) {
        if (m.index + full.length > pos) return '__comment__';
        continue;
      }
      if (m.index + full.length > pos) break;
      const tName = m[1];
      if (full.startsWith('</')) {
        for (let k = stack.length - 1; k >= 0; k--) {
          if (stack[k] === tName) {
            stack.splice(k, 1);
            break;
          }
        }
      } else if (!m[2]) {
        stack.push(tName);
      }
    }
    return stack.length ? stack[stack.length - 1] : '';
  };

  const scanTopLevelNameDecls = xmlSrc => {
    const out = [];
    const stripped = String(xmlSrc || '').replace(/<!--[\s\S]*?-->/g, '');
    const re = /<(char|set|pattern)\b((?:"[^"]*"|'[^']*'|[^>"'<])*?)\/?>/g;
    let m;
    while ((m = re.exec(stripped)) !== null) {
      const idM = /\bid\s*=\s*(?:"([^"]+)"|'([^']+)')/.exec(m[2]);
      const declId = idM ? (idM[1] || idM[2]) : '';
      const validId = m[1] === 'char' ?
          /^[A-Z][A-Z0-9_]*$/.test(declId) :
          /^[a-z][a-z0-9_]*$/.test(declId);
      if (validId) {
        const valM = /\bvalue\s*=\s*(?:"([^"]+)"|'([^']+)')/.exec(m[2]);
        out.push({
          tag: m[1],
          a: {id: declId, value: valM ? (valM[1] || valM[2]) : ''},
        });
      }
    }
    return out;
  };

  const collectDeclaredIdItems =
      (rulesetId, wantSets, wantPatterns, localPrefixXml = null,
       selfId = null, wantChars = false) => {
        const out = [];
        const seen = new Set();
        const chainIds = buildChainIds(rulesetId);
        const comp = state.compiled.get(rulesetId);
        const rs = (comp && comp.ok) ? comp.ruleset : null;
        for (let ci = chainIds.length - 1; ci >= 0; ci--) {
          const cid = chainIds[ci];
          let names = null;
          if (cid === rulesetId && localPrefixXml !== null) {
            names = scanTopLevelNameDecls(localPrefixXml);
          } else {
            const p = Orth.parseOrthography(activeXml(cid), {origin: cid});
            if (!p || !p.orth) continue;
            names = p.orth.names;
          }
          let stopAfterOverride = false;
          for (const rec of names) {
            const declId = rec.a && rec.a.id;
            if (cid !== rulesetId && selfId && declId === selfId) {
              stopAfterOverride = true;
            }
            if (!declId || seen.has(declId)) {
              if (stopAfterOverride) break;
              continue;
            }
            if (rec.tag === 'char' && !wantChars) {
              if (stopAfterOverride) break;
              continue;
            }
            if (rec.tag === 'set' && !wantSets) {
              if (stopAfterOverride) break;
              continue;
            }
            if (rec.tag === 'pattern' && !wantPatterns) {
              if (stopAfterOverride) break;
              continue;
            }
            seen.add(declId);
            let meta = rec.tag;
            let glyph = '';
            if (rec.tag === 'char') {
              const cp = resolveCharDeclCp(declId, rec.a && rec.a.value, rs);
              if (typeof cp === 'number') {
                if (isDisplayableNativeCp(cp)) {
                  const ch = String.fromCodePoint(cp);
                  glyph = Orth.isMark(cp) ? `\u25CC${ch}` : ch;
                }
                meta = `char alias · U+${Orth.hex4(cp)}`;
              } else {
                meta = 'char alias';
              }
            } else if (
                rec.tag === 'set' && rs && rs.classes &&
                rs.classes.has(declId)) {
              meta = `set · ${Orth.setSize(rs.classes.get(declId))} chars`;
            } else if (
                rec.tag === 'pattern' && rs && rs.edgePatterns &&
                rs.edgePatterns.has(declId)) {
              meta = 'pattern · uses EDGE';
            }
            if (cid !== rulesetId) meta += ` (${displayOrthId(cid)})`;
            out.push({
              label: declId,
              insert: declId,
              caretDelta: declId.length,
              glyph,
              meta,
              kind: rec.tag === 'char' ? 'char' : 'id',
              isScript: rec.tag === 'char',
            });
            if (stopAfterOverride) break;
          }
        }
        return out;
      };

  const computeAutocompleteSuggestions = (xml, caret, forceOpen) => {
    if (state.editorView !== 'xml' || elXmlTextarea.readOnly) return null;
    const container = findEnclosingContainerTag(xml, caret);
    if (container === '__comment__') return null;
    // Also reject if inside an unclosed `<!--` before caret
    const lastOpenCmt = xml.lastIndexOf('<!--', caret - 1);
    if (lastOpenCmt >= 0 && xml.indexOf('-->', lastOpenCmt) < 0) return null;

    // Locate the open `<...` before caret (if caret is inside a tag)
    const lastLt = xml.lastIndexOf('<', caret - 1);
    const lastGt = xml.lastIndexOf('>', caret - 1);
    if (lastLt < 0 || lastGt > lastLt) return null;
    const tagPrefix = xml.slice(lastLt, caret);
    if (tagPrefix.startsWith('</') || tagPrefix.startsWith('<!')) return null;

    // 1. Typing element tag name: `<se`
    const tagNameOnly = /^<([A-Za-z]*)$/.exec(tagPrefix);
    if (tagNameOnly) {
      const typed = tagNameOnly[1].toLowerCase();
      if (!typed && !forceOpen) return null;
      let allowedTags = [];
      if (!container || container === 'ldml') {
        allowedTags = ['orthography'];
      } else if (container === 'orthography') {
        allowedTags = [
          'definitions', 'validation', 'visual', 'reading', 'matching',
          'skeleton'
        ];
      } else if (container === 'definitions') {
        allowedTags = ['char', 'set', 'pattern'];
      } else if (container === 'validation' || container === 'wellFormedness') {
        allowedTags = ['keep', 'reject', 'accept'];
      } else if ([
                   'visual', 'reading', 'matching', 'skeleton',
                   'visualNormalization', 'readingNormalization',
                   'indexNormalization'
                 ].includes(container)) {
        allowedTags = ['keep', 'replace'];
      }
      let tokEnd = caret;
      while (tokEnd < xml.length && /[A-Za-z]/.test(xml[tokEnd])) tokEnd++;
      const nextGt = xml.indexOf('>', tokEnd);
      const nextLt = xml.indexOf('<', tokEnd);
      const hasClosingBracketOnTag =
          nextGt >= 0 && (nextLt < 0 || nextGt < nextLt);
      const hasAttrsOnTag =
          hasClosingBracketOnTag && /\S/.test(xml.slice(tokEnd, nextGt));
      const items = allowedTags.filter(t => t.startsWith(typed)).map(t => {
        const tpl = TAG_TEMPLATES[t] ||
            {insert: `${t}/>`, caretDelta: t.length, meta: 'XML tag'};
        const usePlainName = hasClosingBracketOnTag || hasAttrsOnTag;
        const ins = usePlainName ? t : tpl.insert;
        const cDelta = usePlainName ? t.length : tpl.caretDelta;
        return {
          label: `<${t}>`,
          insert: ins,
          caretDelta: cDelta,
          glyph: '',
          meta: tpl.meta,
          kind: 'tag'
        };
      });
      return items.length ?
          {items, replaceStart: lastLt + 1, replaceEnd: tokEnd} :
          null;
    }

    // Parse open tag name and check whether caret is inside an attribute value
    // `"..."`
    const openHeadM = /^<([A-Za-z_][A-Za-z0-9_.-]*)([\s\S]*)$/.exec(tagPrefix);
    if (!openHeadM) return null;
    const tagName = openHeadM[1];
    const afterName = openHeadM[2];

    // Scan attributes in `afterName` to see if caret is inside an unclosed
    // quote
    const attrScanRe =
        /([A-Za-z_:][-A-Za-z0-9._:]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|(")([^"]*)|(')([^']*))/g;
    let inAttrName = null;
    let inAttrValBeforeCaret = '';
    const presentAttrs = new Set();
    let am;
    while ((am = attrScanRe.exec(afterName)) !== null) {
      presentAttrs.add(am[1]);
      if (am[4] !== undefined || am[6] !== undefined) {
        inAttrName = am[1];
        inAttrValBeforeCaret = am[5] !== undefined ? am[5] : am[7];
      }
    }

    // 2. Typing an attribute name inside `<replace m`
    if (!inAttrName) {
      const attrPrefM = /\s([A-Za-z]*)$/.exec(afterName);
      if (!attrPrefM) return null;
      const typedAttr = attrPrefM[1];
      if (!typedAttr && !forceOpen) return null;
      const tokStart = caret - typedAttr.length;
      let tokEnd = caret;
      while (tokEnd < xml.length && /[A-Za-z0-9_.:-]/.test(xml[tokEnd])) {
        tokEnd++;
      }
      // Scan the entire open tag (up to the next unquoted `>` or `<`) so
      // attributes to the right of the caret are excluded from suggestions too.
      let tagCloseIdx = xml.length;
      let openQuote = '';
      for (let ti = lastLt + 1; ti < xml.length; ti++) {
        const ch = xml[ti];
        if (openQuote) {
          if (ch === openQuote) openQuote = '';
        } else if (ch === '"' || ch === '\'') {
          openQuote = ch;
        } else if (ch === '>' || ch === '<') {
          tagCloseIdx = ti;
          break;
        }
      }
      const fullTagBase = lastLt + 1 + tagName.length;
      const fullTagBody = xml.slice(fullTagBase, tagCloseIdx);
      const allPresentAttrs = new Set();
      const fullAttrRe =
          /([A-Za-z_:][-A-Za-z0-9._:]*)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']*)/g;
      let fam;
      while ((fam = fullAttrRe.exec(fullTagBody)) !== null) {
        const aStart = fullTagBase + fam.index;
        const aEnd = aStart + fam[1].length;
        if (aEnd >= tokStart && aStart <= tokEnd) continue;
        allPresentAttrs.add(fam[1]);
      }
      const hasFollowingEq = /^\s*=/.test(xml.slice(tokEnd));
      const allowed = ALLOWED_ATTRS_BY_TAG[tagName] || [];
      const items =
          allowed
              .filter(
                  a => !allPresentAttrs.has(a) &&
                      a.toLowerCase().startsWith(typedAttr.toLowerCase()))
              .map(a => ({
                     label: `${a}=""`,
                     insert: hasFollowingEq ? a : `${a}=""`,
                     caretDelta: hasFollowingEq ? a.length : a.length + 2,
                     glyph: '',
                     meta: 'attribute',
                     kind: 'attr',
                   }));
      if (!items.length) return null;
      return {
        items,
        replaceStart: tokStart,
        replaceEnd: tokEnd,
      };
    }

    // 3. Inside `id="..."` on a child locale: suggest inherited parent ids of
    // same tag
    if (inAttrName === 'id') {
      const meta = state.byId.get(state.selectedId);
      if (!meta || !meta.parent) return null;
      const tokM = /([A-Za-z0-9_]*)$/.exec(inAttrValBeforeCaret);
      const pref = tokM ? tokM[1] : '';
      if (!pref && !forceOpen) return null;
      const pParsed =
          Orth.parseOrthography(activeXml(meta.parent), {origin: meta.parent});
      if (!pParsed || !pParsed.orth) return null;
      const pool = [];
      if (tagName === 'char' || tagName === 'set' || tagName === 'pattern') {
        for (const r of pParsed.orth.names) {
          if (r.tag === tagName && r.a && r.a.id) pool.push(r.a.id);
        }
      }
      const items =
          pool.filter(
                  x => x.toLowerCase().startsWith(pref.toLowerCase()) &&
                      x !== pref)
              .slice(0, 10)
              .map(x => ({
                     label: x,
                     insert: x,
                     caretDelta: x.length,
                     glyph: '',
                     meta: `override ${displayOrthParent(meta)}`,
                     kind: 'id',
                   }));
      if (!items.length) return null;
      let tokEnd = caret;
      while (tokEnd < xml.length && /[A-Za-z0-9_]/.test(xml[tokEnd])) tokEnd++;
      return {items, replaceStart: caret - pref.length, replaceEnd: tokEnd};
    }

    // 4. Inside expression attributes (`value`, `lookbehind`, `match`,
    // `lookahead`, `to`)
    if (!REF_LOOKUP_ATTRS.has(inAttrName)) return null;

    // Inside `<set value="...[sc=Cyrl, gc=...]">`: autocomplete UCD property
    // keys and values cleanly (`sc`, `gc`, `jt`), while keeping uppercase char
    // name / `U+XXXX` autocomplete working for `[KA ...]` brackets.
    if (tagName === 'set' && inAttrName === 'value') {
      const lastOpenBr = inAttrValBeforeCaret.lastIndexOf('[');
      const lastCloseBr = inAttrValBeforeCaret.lastIndexOf(']');
      if (lastOpenBr > lastCloseBr) {
        const inside = inAttrValBeforeCaret.slice(lastOpenBr + 1);
        const lastComma = inside.lastIndexOf(',');
        const seg = inside.slice(lastComma + 1);
        const trimLead = seg.length - seg.trimStart().length;
        const clause = seg.trimStart();
        const eqIdx = clause.indexOf('=');
        const looksLikeProp = inside.includes('=') || inside.includes(',') ||
            /^[a-z]+$/.test(clause);
        if (looksLikeProp) {
          const propItems = [];
          let repStart = caret;
          let tokEnd = caret;
          if (eqIdx < 0) {
            const typedKey = clause.toLowerCase();
            repStart = caret - clause.length;
            while (tokEnd < xml.length && /[A-Za-z0-9_=]/.test(xml[tokEnd])) {
              tokEnd++;
            }
            for (const [k, desc] of [
              ['sc', 'Script (ISO 15924, e.g. Cyrl, Deva, Arab)'],
              ['gc', 'General Category (e.g. Lu, Ll, Mn, Cf)'],
              ['jt', 'Joining Type (Arabic: T, D, R, L, C, U)'],
            ]) {
              if (!typedKey || k.startsWith(typedKey)) {
                propItems.push({
                  label: `${k}=`,
                  insert: `${k}=`,
                  caretDelta: k.length + 1,
                  glyph: '',
                  meta: desc,
                  kind: 'kw',
                  isScript: true,
                });
              }
            }
          } else {
            const pKey = clause.slice(0, eqIdx).trim();
            const pValPref = clause.slice(eqIdx + 1).trimStart();
            repStart = caret - pValPref.length;
            while (tokEnd < xml.length && /[A-Za-z0-9_]/.test(xml[tokEnd])) {
              tokEnd++;
            }
            const dict = pKey === 'sc' ? Orth.UCD_SCRIPT_LONG_NAMES :
                (pKey === 'gc' ? Orth.UCD_GC_LONG_NAMES :
                                 (pKey === 'jt' ? Orth.UCD_JT_LONG_NAMES : null));
            if (dict) {
              const loVal = pValPref.toLowerCase();
              for (const [code, longName] of Object.entries(dict)) {
                if (!loVal || code.toLowerCase().startsWith(loVal) ||
                    longName.toLowerCase().includes(loVal)) {
                  propItems.push({
                    label: code,
                    insert: code,
                    caretDelta: code.length,
                    glyph: '',
                    meta: longName,
                    kind: 'kw',
                    isScript: code.toLowerCase() === scriptTagForRuleset(state.selectedId)?.toLowerCase(),
                  });
                }
              }
              propItems.sort((a, b) => {
                const aExact = a.label.toLowerCase().startsWith(loVal) ? 0 : 1;
                const bExact = b.label.toLowerCase().startsWith(loVal) ? 0 : 1;
                if (aExact !== bExact) return aExact - bExact;
                if (a.isScript !== b.isScript) return a.isScript ? -1 : 1;
                return a.label.localeCompare(b.label);
              });
            }
          }
          if (propItems.length > 0 && trimLead >= 0) {
            return {
              items: propItems.slice(0, 12),
              replaceStart: repStart,
              replaceEnd: tokEnd,
            };
          }
          return null;
        }
      }
    }

    const tokM = /([A-Za-z0-9_+]*)$/.exec(inAttrValBeforeCaret);
    let pref = tokM ? tokM[1] : '';
    // Only keep `+` inside `pref` when typing `U+...`; otherwise `+` is a
    // quantifier
    if (pref.includes('+') && !/^U\+[0-9A-Fa-f]*$/i.test(pref)) {
      pref = pref.slice(pref.lastIndexOf('+') + 1);
    }
    if (!pref && !forceOpen) return null;

    let inBracket = false;
    if (inAttrName !== 'to') {
      let depth = 0;
      for (let i = 0; i < inAttrValBeforeCaret.length; i++) {
        if (inAttrValBeforeCaret[i] === '[')
          depth++;
        else if (inAttrValBeforeCaret[i] === ']' && depth > 0)
          depth--;
      }
      inBracket = depth > 0;
    }

    const candidates = [];
    const selfIdM =
        /\bid\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(xml.slice(lastLt, caret));
    const curSelfId = selfIdM ? (selfIdM[1] || selfIdM[2] || null) : null;
    const declSelfId =
        (container === 'definitions' || container === 'orthography') ?
        curSelfId :
        null;
    // Declared <char> aliases (allowed anywhere a Character is accepted) and
    // <set> / <pattern> ids (outside `[...]` and not in `to=` or `<char>`).
    const wantSets = !inBracket && inAttrName !== 'to' && tagName !== 'char';
    const wantPatterns = wantSets && inAttrName !== 'value';
    candidates.push(...collectDeclaredIdItems(
        state.selectedId, wantSets, wantPatterns, xml.slice(0, lastLt),
        declSelfId, true));

    // Single string-boundary anchor EDGE (§6.2) in lookbehind, lookahead,
    // <reject match=>, and <pattern match=>.
    if (!inBracket &&
        allowsEdgeAnchor(
            tagName, inAttrName, presentAttrs.has('lookbehind'),
            presentAttrs.has('lookahead'))) {
      candidates.push({
        label: 'EDGE',
        insert: 'EDGE',
        caretDelta: 4,
        glyph: '⇤⇥',
        meta: 'string start/end boundary (§6.2)',
        kind: 'char',
        isScript: true,
      });
    }

    // UPPER_SNAKE_CASE Unicode character names
    if (Orth.listScriptCharTokens) {
      const sc = scriptTagForRuleset(state.selectedId);
      const charList = Orth.listScriptCharTokens(sc);
      for (const chItem of charList) {
        let glyph = '';
        if (isDisplayableNativeCp(chItem.cp)) {
          const ch = String.fromCodePoint(chItem.cp);
          glyph = Orth.isMark(chItem.cp) ? `\u25CC${ch}` : ch;
        } else if (chItem.cp > 0x20 && chItem.cp <= 0x7E) {
          glyph = String.fromCodePoint(chItem.cp);
        }
        const insVal = (state.showNativeChars && glyph &&
                        isDisplayableNativeCp(chItem.cp)) ?
            glyph :
            chItem.token;
        candidates.push({
          label: chItem.token,
          insert: insVal,
          caretDelta: insVal.length,
          glyph,
          meta: `U+${Orth.hex4(chItem.cp)}`,
          kind: 'char',
          isScript: chItem.isScript,
        });
      }
    }

    const upPref = pref.toUpperCase();
    const loPref = pref.toLowerCase();
    const isUPlusPref = /^U\+[0-9A-F]*$/.test(upPref);
    const isTypingUpper =
        pref.length > 0 && pref === upPref && /[A-Z]/.test(pref);
    const matched = [];
    for (const c of candidates) {
      if (c.label === pref || c.insert === pref) continue;
      const labelUp = c.label.toUpperCase();
      const metaUp = (c.meta || '').toUpperCase();
      let rank = -1;
      if (isUPlusPref && c.kind === 'char' && metaUp.startsWith(upPref)) {
        rank = metaUp.split(' ')[0] === upPref ? 0 : 1;
      } else if (c.label.startsWith(pref)) {
        rank = 0;
      } else if (
          isTypingUpper && c.kind === 'char' && labelUp.startsWith(upPref)) {
        rank = 1;
      } else if (
          !isTypingUpper && c.kind === 'id' &&
          c.label.toLowerCase().startsWith(loPref)) {
        rank = 1;
      } else if (labelUp.startsWith(upPref)) {
        rank = 2;
      } else if (pref.length >= 2 && labelUp.includes('_' + upPref)) {
        rank = 3;
      } else if (pref.length >= 3 && labelUp.includes(upPref)) {
        rank = 4;
      }
      if (rank >= 0) matched.push({c, rank});
    }
    matched.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (Boolean(a.c.isScript) !== Boolean(b.c.isScript))
        return a.c.isScript ? -1 : 1;
      return a.c.insert.length - b.c.insert.length;
    });
    const topItems = matched.slice(0, 10).map(m => m.c);
    if (!topItems.length) return null;

    let tokEnd = caret;
    const rightRe = (isUPlusPref || /^U$/i.test(pref) && xml[caret] === '+') ?
        /[A-Za-z0-9_+]/ :
        /[A-Za-z0-9_]/;
    while (tokEnd < xml.length && rightRe.test(xml[tokEnd])) tokEnd++;
    return {
      items: topItems,
      replaceStart: caret - pref.length,
      replaceEnd: tokEnd
    };
  };

  const measureCaretViewportRect = offset => {
    const wrapRect = elEditorWrap.getBoundingClientRect();
    if (!elLineWrapProbe) {
      return {
        left: wrapRect.left + 24,
        top: wrapRect.top + 24,
        bottom: wrapRect.top + 48
      };
    }
    const before = elXmlTextarea.value.slice(0, offset);
    elLineWrapProbe.innerHTML = '';
    elLineWrapProbe.appendChild(document.createTextNode(before));
    const marker = document.createElement('span');
    marker.textContent = '\u200B';
    elLineWrapProbe.appendChild(marker);
    const probeRect = elLineWrapProbe.getBoundingClientRect();
    const mRect = marker.getBoundingClientRect();
    const relX = (mRect.left - probeRect.left);
    const relY = (mRect.top - probeRect.top) + 10 - elXmlTextarea.scrollTop;
    elLineWrapProbe.textContent = '';
    const top = wrapRect.top +
        Math.max(4, Math.min(elXmlTextarea.clientHeight - 20, relY));
    const left = wrapRect.left +
        Math.max(8, Math.min(elXmlTextarea.clientWidth - 24, relX));
    return {left, top, bottom: top + 24};
  };

  const renderAutocompleteMenu = () => {
    if (!elAutocomplete || !acState.open || !acState.items.length) {
      hideAutocomplete();
      return;
    }
    elAutocomplete.innerHTML =
        acState.items
            .map(
                (it, idx) => `<div id="ac-opt-${idx}" class="ac-item${
                                 idx === acState.index ?
                                     ' is-active' :
                                     ''}" role="option" aria-selected="${
                                 idx === acState.index}" data-ac-idx="${
                                 idx}" data-kind="${escapeHtml(it.kind)}">` +
                    `<span class="ac-left">${
                                 it.glyph ? `<span class="ac-glyph">${
                                                escapeHtml(it.glyph)}</span>` :
                                            ''}<span class="ac-tok">${
                                 escapeHtml(it.label)}</span></span>` +
                    `<span class="ac-meta">${
                                 escapeHtml(it.meta || '')}</span></div>`)
            .join('') +
        '<div class="ac-footer" aria-hidden="true">' +
        '<span>↑↓ Navigate</span><span>Tab / Enter Accept</span><span>Esc Close</span>' +
        '</div>';
    elAutocomplete.hidden = false;
    elAutocomplete.setAttribute('aria-hidden', 'false');
    if (elXmlTextarea) {
      elXmlTextarea.setAttribute(
          'aria-activedescendant', `ac-opt-${acState.index}`);
    }
    const activeEl = elAutocomplete.querySelector('.ac-item.is-active');
    if (activeEl) activeEl.scrollIntoView({block: 'nearest'});

    const caretRect = measureCaretViewportRect(acState.replaceStart);
    const popRect = elAutocomplete.getBoundingClientRect();
    const popW = popRect.width || 260;
    const popH = popRect.height || 180;
    let left = Math.min(caretRect.left, window.innerWidth - popW - 10);
    left = Math.max(10, left);
    let top = caretRect.bottom + 2;
    if (top + popH + 10 > window.innerHeight && caretRect.top - popH - 4 > 10) {
      top = caretRect.top - popH - 4;
    }
    elAutocomplete.style.transform =
        `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  };

  const refreshAutocomplete = (forceOpen = false) => {
    if (!elAutocomplete ||
        elXmlTextarea.selectionStart !== elXmlTextarea.selectionEnd) {
      hideAutocomplete();
      return;
    }
    const res = computeAutocompleteSuggestions(
        elXmlTextarea.value, elXmlTextarea.selectionStart, forceOpen);
    if (!res || !res.items.length) {
      hideAutocomplete();
      return;
    }
    acState = {
      items: res.items,
      index: 0,
      replaceStart: res.replaceStart,
      replaceEnd: res.replaceEnd,
      open: true,
    };
    renderAutocompleteMenu();
  };

  const acceptAutocompleteIndex = idx => {
    if (!acState.open || idx < 0 || idx >= acState.items.length) return false;
    const item = acState.items[idx];
    const curVal = elXmlTextarea.value;
    const nextVal = curVal.slice(0, acState.replaceStart) + item.insert +
        curVal.slice(acState.replaceEnd);
    const nextCaret = acState.replaceStart +
        (item.caretDelta !== undefined ? item.caretDelta : item.insert.length);
    const siteKey = (item.kind === 'id' || item.kind === 'char') ?
        computeTokenEditSiteKey(state.selectedId, curVal, nextVal) :
        null;
    hideAutocomplete();
    elXmlTextarea.focus({preventScroll: true});
    commitProgrammaticEditorValue(nextVal, nextCaret, nextCaret, siteKey);
    return true;
  };

  if (elAutocomplete) {
    elAutocomplete.addEventListener('mousedown', ev => {
      const row = ev.target && ev.target.closest ?
          ev.target.closest('[data-ac-idx]') :
          null;
      if (!row) return;
      ev.preventDefault();
      ev.stopPropagation();
      acceptAutocompleteIndex(Number(row.dataset.acIdx));
    });
  }

  elXmlTextarea.addEventListener('blur', () => {
    setTimeout(() => {
      if (document.activeElement !== elXmlTextarea) hideAutocomplete();
    }, 120);
  });
  elXmlTextarea.addEventListener('mousedown', () => {
    if (acState.open) hideAutocomplete();
  });
  elXmlTextarea.addEventListener('scroll', () => {
    if (acState.open) hideAutocomplete();
  }, {passive: true});

  elXmlTextarea.addEventListener('keydown', ev => {
    if (ev.isComposing || ev.keyCode === 229) return;
    if (acState.open) {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        ev.stopPropagation();
        const dir = ev.key === 'ArrowDown' ? 1 : -1;
        acState.index =
            (acState.index + dir + acState.items.length) % acState.items.length;
        renderAutocompleteMenu();
        return;
      }
      if ((ev.key === 'Tab' || ev.key === 'Enter') && !ev.metaKey &&
          !ev.ctrlKey && !ev.altKey) {
        ev.preventDefault();
        ev.stopPropagation();
        acceptAutocompleteIndex(acState.index);
        return;
      }
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        hideAutocomplete();
        return;
      }
    }
    if (ev.key === 'Escape') return;
    cancelXmlHover();
    hideFontPopover();
    hideTooltip();
    const isMod = ev.metaKey || ev.ctrlKey;
    if (isMod && !ev.altKey && (ev.key === '/' || ev.code === 'Slash')) {
      ev.preventDefault();
      ev.stopPropagation();
      toggleXmlCommentSelection();
      return;
    }
    if (ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.key === ' ') {
      ev.preventDefault();
      ev.stopPropagation();
      refreshAutocomplete(true);
      return;
    }
    if (isMod && !ev.altKey && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      ev.stopPropagation();
      hideAutocomplete();
      if (ev.shiftKey)
        redoEditorAction();
      else
        undoEditorAction();
      return;
    }
    if (ev.ctrlKey && !ev.metaKey && !ev.altKey &&
        ev.key.toLowerCase() === 'y') {
      ev.preventDefault();
      ev.stopPropagation();
      hideAutocomplete();
      redoEditorAction();
      return;
    }
    if ([
          'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'
        ].includes(ev.key)) {
      hideAutocomplete();
    }
  });

  const handleXmlEditorInput = ev => {
    if (ev && ev.isComposing) return;
    cancelXmlHover();
    hideFontPopover();
    hideTooltip();
    const id = state.selectedId;
    if (!state.byId.has(id)) return;
    state.activeCompileError = null;
    const val = elXmlTextarea.value;
    ensureHistoryForRuleset(id, val);
    const prev = state.currentSnap.get(id);
    const now = Date.now();
    const caret = elXmlTextarea.selectionStart;
    const curScroll = elXmlTextarea.scrollTop;

    if (prev && prev.value !== val) {
      const siteKey = computeTokenEditSiteKey(id, prev.value, val);
      const topEntry = state.undoHistory.length > 0 ?
          state.undoHistory[state.undoHistory.length - 1] :
          null;
      const coalesceTokenEdit = Boolean(
          siteKey && prev.siteKey === siteKey && topEntry &&
          topEntry.kind === 'edit' && topEntry.rulesetId === id);
      updateXmlBufferEditState(id, val);
      const curBackingEdit =
          Object.prototype.hasOwnProperty.call(state.edits, id) ?
          state.edits[id] :
          undefined;
      const nextSnap = {
        value: val,
        selStart: caret,
        selEnd: elXmlTextarea.selectionEnd,
        scrollTop: curScroll,
        hideComments: state.hideComments,
        showNativeChars: state.showNativeChars,
        editedWhileHidden: state.editedWhileHidden.has(id),
        backingEdit: curBackingEdit,
      };
      if (coalesceTokenEdit) {
        if (nextSnap.value === topEntry.before.value) {
          state.undoHistory.pop();
        } else {
          topEntry.after = nextSnap;
        }
      } else {
        state.undoHistory.push({
          kind: 'edit',
          rulesetId: id,
          before: {
            value: prev.value,
            selStart: prev.selStart,
            selEnd: prev.selEnd,
            scrollTop: prev.scrollTop || 0,
            hideComments: prev.hideComments !== undefined ? prev.hideComments :
                                                            state.hideComments,
            showNativeChars: prev.showNativeChars !== undefined ?
                prev.showNativeChars :
                state.showNativeChars,
            editedWhileHidden: prev.editedWhileHidden,
            backingEdit: prev.backingEdit,
          },
          after: nextSnap,
        });
      }
      state.redoHistory.length = 0;
      state.currentSnap.set(id, Object.assign({}, nextSnap, {
        ts: now,
        kind: siteKey ? 'type' : 'edit',
        siteKey,
      }));
    } else {
      updateXmlBufferEditState(id, val);
    }

    syncXmlHighlight();
    syncUndoResetButtons();
    refreshAutocomplete(false);

    clearTimeout(editTimer);
    editTimer = setTimeout(() => {
      recompileAll();
      refreshDerivedTestStrings();
      populateFilterDropdowns();
      renderRulesetList();
      renderCompileStatusAndCodegen({isTyping: true});
      syncXmlHighlight();
      renderComparisonTable();
      refreshOpenTrace();
    }, 300);
  };
  elXmlTextarea.addEventListener('input', handleXmlEditorInput);
  elXmlTextarea.addEventListener(
      'compositionend', () => handleXmlEditorInput(null));

  if (elBtnUndoXml) {
    elBtnUndoXml.addEventListener('click', () => {
      undoEditorAction();
    });
  }
  if (elBtnBackJump) {
    elBtnBackJump.addEventListener('click', () => {
      stepBackEditorJump();
    });
  }

  // Tabbed sub-views inside Load Rules and Import Strings drawers (URL / Doc
  // vs Paste) so each drawer stays half as tall.
  for (const tabBtn of document.querySelectorAll('.drawer-tab[data-drawer-tab]')) {
    tabBtn.addEventListener('click', () => {
      const targetKey = tabBtn.dataset.drawerTab;
      const drawer = tabBtn.closest('.rules-drawer, .strings-drawer');
      if (!drawer) return;
      for (const b of drawer.querySelectorAll('.drawer-tab[data-drawer-tab]')) {
        const active = b === tabBtn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      }
      for (const p of drawer.querySelectorAll('[data-drawer-panel]')) {
        p.hidden = p.dataset.drawerPanel !== targetKey;
      }
    });
  }

  elBtnResetXml.addEventListener('click', () => {
    clearTimeout(editTimer);
    const id = state.selectedId;
    ensureHistoryForRuleset(id, elXmlTextarea.value);
    const prevCur = isDirty(id) ? state.currentSnap.get(id) : null;
    const prevSelStart = elXmlTextarea.selectionStart;
    const prevSelEnd = elXmlTextarea.selectionEnd;
    const prevScroll = elXmlTextarea.scrollTop;
    delete state.edits[id];
    state.editedWhileHidden.delete(id);
    savePersistedEdits();
    recompileAll();
    refreshDerivedTestStrings();
    populateFilterDropdowns();
    renderRulesetList();
    renderEditorPanel(true);
    const cleanVal = elXmlTextarea.value;
    if (prevCur) {
      state.undoHistory.push({
        kind: 'edit',
        rulesetId: id,
        before: {
          value: prevCur.value,
          selStart: prevSelStart,
          selEnd: prevSelEnd,
          scrollTop: prevScroll,
          hideComments: prevCur.hideComments !== undefined ?
              prevCur.hideComments :
              state.hideComments,
          showNativeChars: prevCur.showNativeChars !== undefined ?
              prevCur.showNativeChars :
              state.showNativeChars,
          editedWhileHidden: prevCur.editedWhileHidden,
          backingEdit: prevCur.backingEdit,
        },
        after: {
          value: cleanVal,
          selStart: 0,
          selEnd: 0,
          scrollTop: 0,
          hideComments: state.hideComments,
          showNativeChars: state.showNativeChars,
          editedWhileHidden: false,
          backingEdit: undefined,
        },
      });
      state.redoHistory.length = 0;
    }
    state.currentSnap.set(id, {
      value: cleanVal,
      selStart: 0,
      selEnd: 0,
      scrollTop: 0,
      hideComments: state.hideComments,
      showNativeChars: state.showNativeChars,
      editedWhileHidden: false,
      backingEdit: undefined,
      ts: 0,
      kind: 'reset',
    });
    syncUndoResetButtons();
    renderComparisonTable();
    refreshOpenTrace();
  });

  // DoNotEmit | CLDR | ICU | Pynini | LGR view tabs & Copy button
  for (const tabBtn of document.querySelectorAll('.seg-tab[data-view]')) {
    tabBtn.addEventListener('click', () => {
      state.editorView = tabBtn.dataset.view;
      syncTargetQueryParam(state.editorView);
      syncEditorViewMode();
      renderCompileStatusAndCodegen();
    });
  }

  let copyTimer = null;
  elBtnCopy.addEventListener('click', async () => {
    const raw = state.editorView === 'xml' ?
        elXmlTextarea.value :
        (elCodegenPre.dataset.rawCode || elCodegenPre.textContent || '');
    const copied = await copyTextToClipboard(raw);
    // "Failed ✗" is as wide as "Copied ✓", so neither outcome moves the
    // neighbouring buttons.
    elBtnCopy.textContent = copied ? 'Copied ✓' : 'Failed ✗';
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      elBtnCopy.textContent = 'Copy';
    }, 1400);
  });

  // Operational profile cards
  for (const card of document.querySelectorAll('.profile-card')) {
    card.addEventListener('click', () => {
      state.profile = card.dataset.profile;
      syncProfileCards();
      // An open trace belongs to the previous profile, and which rulesets apply
      // may change.
      hideTracePopover();
      clearFiredRuleHighlights();
      renderRulesetList();
      renderComparisonTable();
    });
  }

  // Custom string input (single, drawer toggle, URL/Google Doc, multi-line
  // batch, clear)
  document.getElementById('add-string-form').addEventListener('submit', ev => {
    ev.preventDefault();
    const inputEl = document.getElementById('custom-string-input');
    const parsed = parseUserInputString(inputEl.value);
    if (parsed === null) return;
    if (upsertCustomStrings([{text: parsed, note: '', source: 'Custom'}]) > 0) {
      inputEl.value = '';
    }
  });

  elBtnToggleStrings.addEventListener('click', () => {
    const willOpen = elStringsDrawer.hidden;
    elStringsDrawer.hidden = !willOpen;
    elBtnToggleStrings.setAttribute('aria-expanded', String(willOpen));
    elBtnToggleStrings.textContent = willOpen ? 'Import ▴' : 'Import ▾';
  });

  document.getElementById('btn-clear-custom').addEventListener('click', () => {
    clearAllCustomStrings();
    syncTestsQueryParam('');
  });

  elStringsUrlForm.addEventListener('submit', ev => {
    ev.preventDefault();
    loadStringsFromUrl(elStringsUrlInput.value, {persisted: true});
  });

  elStringsPasteForm.addEventListener('submit', ev => {
    ev.preventDefault();
    const entries =
        parseBatchStringsText(elStringsPasteInput.value, 'Pasted batch');
    if (entries.length === 0) return;
    upsertCustomStrings(entries);
    elStringsPasteInput.value = '';
  });

  document.getElementById('search-filter').addEventListener('input', ev => {
    state.searchQuery = ev.target.value;
    renderComparisonTable();
  });
  elCatFilter.addEventListener('change', () => {
    state.categoryFilter = elCatFilter.value;
    renderComparisonTable();
  });
  elSrcFilter.addEventListener('change', () => {
    state.sourceFilter = elSrcFilter.value;
    renderComparisonTable();
  });
  const elBtnDiffsOnly = document.getElementById('btn-diffs-only');
  if (elBtnDiffsOnly) {
    elBtnDiffsOnly.addEventListener('click', () => {
      state.diffsOnly = !state.diffsOnly;
      renderComparisonTable();
    });
  }
  const elWipBanner = document.getElementById('wip-banner');
  const elWipPillBtn = document.getElementById('wip-pill-btn');
  const elWipNoticePopover = document.getElementById('wip-notice-popover');
  const elWipClose = document.getElementById('wip-banner-close');
  if (elWipPillBtn && elWipNoticePopover) {
    elWipPillBtn.addEventListener('click', ev => {
      ev.stopPropagation();
      const willOpen = elWipNoticePopover.hidden;
      elWipNoticePopover.hidden = !willOpen;
      elWipPillBtn.setAttribute('aria-expanded', String(willOpen));
    });
  }
  if (elWipClose && elWipBanner) {
    elWipClose.addEventListener('click', () => {
      elWipBanner.hidden = true;
      if (elWipNoticePopover) elWipNoticePopover.hidden = true;
      document.documentElement.setAttribute('data-wip-dismissed', '1');
      try {
        sessionStorage.setItem('cldr_orthography_wip_dismissed', '1');
      } catch (_) {}
    });
  }

  // Keyboard shortcuts & click-gestures popover (?)
  const elBtnShortcuts = document.getElementById('btn-shortcuts');
  const elShortcutsPopover = document.getElementById('shortcuts-popover');
  const elShortcutsClose = document.getElementById('shortcuts-close');
  const setShortcutsOpen = open => {
    if (!elShortcutsPopover) return;
    elShortcutsPopover.hidden = !open;
    elShortcutsPopover.setAttribute('aria-hidden', String(!open));
    if (elBtnShortcuts) {
      elBtnShortcuts.setAttribute('aria-expanded', String(open));
    }
  };
  if (elBtnShortcuts && elShortcutsPopover) {
    elBtnShortcuts.addEventListener('click', ev => {
      ev.stopPropagation();
      setShortcutsOpen(elShortcutsPopover.hidden);
    });
  }
  if (elShortcutsClose) {
    elShortcutsClose.addEventListener('click', () => setShortcutsOpen(false));
  }
  document.addEventListener('mousedown', ev => {
    if (elShortcutsPopover && !elShortcutsPopover.hidden &&
        !elShortcutsPopover.contains(ev.target) &&
        (!elBtnShortcuts || !elBtnShortcuts.contains(ev.target))) {
      setShortcutsOpen(false);
    }
    if (elWipNoticePopover && !elWipNoticePopover.hidden &&
        !elWipNoticePopover.contains(ev.target) &&
        (!elWipPillBtn || !elWipPillBtn.contains(ev.target))) {
      elWipNoticePopover.hidden = true;
      if (elWipPillBtn) elWipPillBtn.setAttribute('aria-expanded', 'false');
    }
  });

  // Clickable column sorting on Test String, Context & Notes, and Ruleset /
  // Reference headers
  const toggleSortColumn = colKey => {
    if (state.sortCol !== colKey) {
      state.sortCol = colKey;
      state.sortDir = 'asc';
    } else if (state.sortDir === 'asc') {
      state.sortDir = 'desc';
    } else {
      state.sortCol = null;
      state.sortDir = 'asc';
    }
    renderComparisonTable();
  };
  elCompThead.addEventListener('click', ev => {
    if (ev.target.closest('a')) return;
    const th = ev.target.closest('[data-sort-col]');
    if (!th) return;
    toggleSortColumn(th.dataset.sortCol);
  });
  elCompThead.addEventListener('keydown', ev => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    if (ev.target.closest('a')) return;
    const th = ev.target.closest('[data-sort-col]');
    if (!th) return;
    ev.preventDefault();
    const colKey = th.dataset.sortCol;
    toggleSortColumn(colKey);
    const nextTh =
        elCompThead.querySelector(`[data-sort-col="${CSS.escape(colKey)}"]`);
    if (nextTh) nextTh.focus();
  });

  elCompTbody.addEventListener('click', ev => {
    if (ev.target.closest('a')) return;
    const loadBtn = ev.target.closest('[data-table-load]');
    if (loadBtn) {
      ev.stopPropagation();
      const mode = loadBtn.dataset.tableLoad;
      appendMoreTableRows(
          mode === 'all' ? tableWindowRows.length : TABLE_PAGE_ROWS);
      return;
    }
    const rmBtn = ev.target.closest('[data-remove-custom]');
    if (rmBtn) {
      ev.stopPropagation();
      removeCustomStringById(rmBtn.dataset.removeCustom);
      return;
    }
    const tr = ev.target.closest('[data-row-id]');
    if (!tr) return;

    // Clicking the output string or character short names inside a result cell
    // inspects rendering & code points ("Displayed as:" popover), matching the
    // Test String column; clicking the rest of the cell opens the step-by-step
    // trace popover and highlights the responsible rules in the CLDR view.
    const traceTd = ev.target.closest('td[data-col-id]');
    if (traceTd && tr.contains(traceTd)) {
      const charTarget = ev.target.closest(
          '.deva-glyph, .cp-name-tok[data-cp], .cp-unit');
      const namesStrip = !charTarget ?
          ev.target.closest('.cp-grid.cp-names-only') :
          null;
      const inspectEl = (charTarget && traceTd.contains(charTarget)) ?
          charTarget :
          (namesStrip && traceTd.contains(namesStrip) ?
               traceTd.querySelector('.deva-glyph') :
               null);
      if (inspectEl) {
        if (window.getSelection && window.getSelection().toString().length > 0)
          return;
        if (!traceDocked) hideTracePopover();
        if (openCharPopover(inspectEl)) {
          ev.stopPropagation();
          return;
        }
      }
      const colId = traceTd.dataset.colId;
      const rowItem = state.testStrings.find(s => s.id === tr.dataset.rowId);
      if (colId && rowItem) {
        ev.stopPropagation();
        const beforeLoc = captureEditorLocation();
        highlightFiredRules(colId, rowItem.text, state.profile);
        recordEditorJump(beforeLoc, colId);
        traceTd.classList.add('is-traced-cell');
        showTracePopover(colId, rowItem.text, state.profile, traceTd);
        return;
      }
    }

    hideTracePopover();
    clearFiredRuleHighlights();
  });

  // URL / Google Doc & Paste XML Ruleset Loaders
  elUrlForm.addEventListener('submit', ev => {
    ev.preventDefault();
    loadFromUrl(elUrlInput.value);
  });
  document.getElementById('btn-load-wg-doc').addEventListener('click', () => {
    elUrlInput.value = WG_PROPOSAL_DOC_URL;
    loadFromUrl(WG_PROPOSAL_DOC_URL);
  });
  elRulesPasteForm.addEventListener('submit', ev => {
    ev.preventDefault();
    const raw = elRulesPasteInput.value.trim();
    if (!raw) return;
    rulesLoadSeq++;
    if (rulesAbortCtrl) {
      rulesAbortCtrl.abort();
      rulesAbortCtrl = null;
    }
    const {converted, extracted} = extractAndNormalizeOrthographies(raw);
    if (extracted.length === 0) {
      setUrlStatus('No <orthography> block found in pasted text', 'is-error');
      return;
    }
    state.editorView = 'xml';
    syncTargetQueryParam('xml');
    syncLoadQueryParam('');
    const count = registerExtractedOrthographies(
        extracted, converted ? 'Imported (auto-detected)' : 'Pasted XML',
        {standalone: Boolean(converted)});
    elRulesPasteInput.value = '';
    const plural = count === 1 ? '' : 's';
    setUrlStatus(
        converted ? `Imported & converted ${count} ruleset${plural}` :
                    `Added ${count} pasted ruleset${plural}`,
        'is-ok');
  });

  // Movable trace popover drag handle + step jump, close button, outside
  // click, Escape
  if (elTraceHead && elTracePopover) {
    let dragStart = null;
    elTraceHead.addEventListener('pointerdown', ev => {
      if (ev.button !== 0 || traceDocked ||
          ev.target.closest('.trace-close, a'))
        return;
      ev.preventDefault();
      dragStart =
          {px: ev.clientX, py: ev.clientY, x: tracePos.x, y: tracePos.y};
      elTracePopover.classList.add('is-dragging');
      if (elTraceHead.setPointerCapture)
        elTraceHead.setPointerCapture(ev.pointerId);
    });
    elTraceHead.addEventListener('pointermove', ev => {
      if (!dragStart) return;
      const popRect = elTracePopover.getBoundingClientRect();
      const maxX =
          Math.max(8, window.innerWidth - Math.min(popRect.width || 200, 120));
      const maxY = Math.max(8, window.innerHeight - 40);
      tracePos = {
        x: Math.round(Math.max(
            8 - Math.max(0, (popRect.width || 300) - 120),
            Math.min(maxX, dragStart.x + (ev.clientX - dragStart.px)))),
        y: Math.round(Math.max(
            6, Math.min(maxY, dragStart.y + (ev.clientY - dragStart.py)))),
      };
      traceUserMoved = true;
      elTracePopover.style.transform =
          `translate(${tracePos.x}px, ${tracePos.y}px)`;
    });
    const endTraceDrag = ev => {
      if (!dragStart) return;
      dragStart = null;
      elTracePopover.classList.remove('is-dragging');
      if (ev && ev.pointerId !== undefined && elTraceHead.hasPointerCapture &&
          elTraceHead.hasPointerCapture(ev.pointerId)) {
        elTraceHead.releasePointerCapture(ev.pointerId);
      }
    };
    elTraceHead.addEventListener('pointerup', endTraceDrag);
    elTraceHead.addEventListener('pointercancel', endTraceDrag);
  }

  // Clicking a trace step docks the trace beside the code and jumps to the rule
  // or DoNotEmit table.
  elTraceSteps.addEventListener('click', ev => {
    if (ev.target.closest('a')) return;
    const stepEl =
        ev.target.closest('[data-jump-rule], [data-jump-ord], [data-jump-dne]');
    const hasJumpOrd = stepEl && stepEl.dataset.jumpOrd !== undefined &&
        stepEl.dataset.jumpOrd !== '';
    if (stepEl &&
        (stepEl.dataset.jumpRule || hasJumpOrd || stepEl.dataset.jumpDne)) {
      openTraceStepInEditor(stepEl);
    }
  });

  // Keep a docked trace in the right slot when the layout flips between
  // side-by-side and stacked.
  if (narrowWorkbenchQuery && narrowWorkbenchQuery.addEventListener) {
    narrowWorkbenchQuery.addEventListener('change', () => {
      if (traceDocked) dockTracePopover();
    });
  }

  elTraceClose.addEventListener('click', () => {
    hideTracePopover();
    clearFiredRuleHighlights();
  });

  if (elTraceBackRulesets) {
    elTraceBackRulesets.addEventListener('click', ev => {
      ev.stopPropagation();
      hideTracePopover();
      clearFiredRuleHighlights();
    });
  }

  if (elTraceBackRow) {
    let rowPulseTimer = null;
    elTraceBackRow.addEventListener('click', ev => {
      ev.stopPropagation();
      if (!traceCtx || !traceCtx.rowId || !elCompTbody) return;
      const tr = elCompTbody.querySelector(
          `tr[data-row-id="${CSS.escape(traceCtx.rowId)}"]`);
      if (!tr) return;
      tr.scrollIntoView({block: 'center', behavior: 'auto'});
      tr.classList.add('is-row-pulse');
      clearTimeout(rowPulseTimer);
      rowPulseTimer = setTimeout(() => {
        tr.classList.remove('is-row-pulse');
      }, 1200);
    });
  }

  document.addEventListener('mousedown', ev => {
    if (!elTracePopover || !elTracePopover.classList.contains('is-visible'))
      return;
    // A docked trace stays until it is closed, so the code beside it can be
    // read and edited freely.
    if (traceDocked) return;
    if (elTracePopover.contains(ev.target)) return;
    if (ev.target.closest && ev.target.closest('td[data-col-id]') &&
        !ev.target.closest(
            '.deva-glyph, .cp-name-tok[data-cp], .cp-unit, .cp-grid.cp-names-only')) {
      return;
    }
    hideTracePopover();
  });

  // Full Unicode name on hover for each code-point or character-name column
  // (set lazily to keep the table markup small).
  document.addEventListener('mouseover', ev => {
    if (!ev.target || !ev.target.closest) return;
    const unit = ev.target.closest('.cp-unit');
    if (unit && !unit.title) {
      unit.title = cpTooltipText(parseInt(unit.textContent, 16));
      return;
    }
    const nameTok = ev.target.closest('.cp-name-tok[data-cp]');
    if (nameTok && !nameTok.title) {
      const cp = parseInt(nameTok.dataset.cp, 16);
      if (!Number.isNaN(cp) && isInvisibleFormatOrSpaceCp(cp)) {
        nameTok.title = cpTooltipText(cp);
      }
    }
  });

  // Maximize the code panel over the whole page, and restore it (also on Esc).
  const elBtnMaximize = document.getElementById('btn-maximize-editor');
  const setEditorMaximized = on => {
    elEditorPanel.classList.toggle('is-maximized', on);
    document.body.classList.toggle('has-maximized-editor', on);
    elBtnMaximize.textContent = on ? 'Restore' : 'Maximize';
    elBtnMaximize.setAttribute('aria-pressed', String(on));
    elBtnMaximize.title = on ? 'Restore the code panel to its place (Esc)' :
                               'Maximize the code panel (Esc restores it)';
    hideFontPopover();
    hideTooltip();
    if (traceDocked && elTracePopover &&
        elTracePopover.classList.contains('is-visible')) {
      dockTracePopover();
    }
  };
  elBtnMaximize.addEventListener(
      'click',
      () => setEditorMaximized(
          !elEditorPanel.classList.contains('is-maximized')));

  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape') {
      closeAllCustomSelects(null);
      if (elShortcutsPopover && !elShortcutsPopover.hidden) {
        setShortcutsOpen(false);
        return;
      }
      if (elWipNoticePopover && !elWipNoticePopover.hidden) {
        elWipNoticePopover.hidden = true;
        if (elWipPillBtn) elWipPillBtn.setAttribute('aria-expanded', 'false');
        return;
      }
      if (elFontPopover && elFontPopover.classList.contains('is-visible')) {
        hideFontPopover();
        return;
      }
      if (elTooltip && elTooltip.classList.contains('is-visible')) {
        hideTooltip();
        return;
      }
      if (elTracePopover && elTracePopover.classList.contains('is-visible') &&
          !traceDocked) {
        hideTracePopover();
        clearFiredRuleHighlights();
      } else if (elEditorPanel.classList.contains('is-maximized')) {
        setEditorMaximized(false);
      } else if (elTracePopover &&
                 elTracePopover.classList.contains('is-visible')) {
        hideTracePopover();
        clearFiredRuleHighlights();
      }
      return;
    }
    const tgt = ev.target;
    const inField = tgt &&
        (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' ||
         tgt.isContentEditable);
    if (ev.altKey && !ev.metaKey && !ev.ctrlKey && ev.key === 'ArrowLeft') {
      if (state.navHistory.length > 0) {
        ev.preventDefault();
        stepBackEditorJump();
      }
      return;
    }
    if (!inField && !ev.metaKey && !ev.ctrlKey && !ev.altKey &&
        ev.key === '?') {
      ev.preventDefault();
      if (elShortcutsPopover) setShortcutsOpen(elShortcutsPopover.hidden);
      return;
    }
    // Global Cmd+Z / Ctrl+Z & Cmd+Shift+Z / Ctrl+Y for XML edit undo/redo
    // (skipping other text inputs/textareas so native input editing works
    // inside filter/custom fields).
    if (tgt && tgt !== elXmlTextarea && inField) {
      return;
    }
    const isMod = ev.metaKey || ev.ctrlKey;
    if (isMod && !ev.altKey && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      if (ev.shiftKey)
        redoEditorAction();
      else
        undoEditorAction();
      return;
    }
    if (ev.ctrlKey && !ev.metaKey && !ev.altKey &&
        ev.key.toLowerCase() === 'y') {
      ev.preventDefault();
      redoEditorAction();
    }
  });

  const elFontPopoverCopy = document.getElementById('font-popover-copy');
  let fontCopyTimer = null;
  elFontPopoverCopy.addEventListener('click', async ev => {
    ev.preventDefault();
    ev.stopPropagation();
    const copied = await copyTextToClipboard(fontPopoverText);
    elFontPopoverCopy.textContent = copied ? 'Copied' : 'Failed';
    clearTimeout(fontCopyTimer);
    fontCopyTimer = setTimeout(() => {
      elFontPopoverCopy.textContent = 'Copy';
    }, 1400);
  });

  const elFontPopoverClose = document.getElementById('font-popover-close');
  if (elFontPopoverClose) {
    elFontPopoverClose.addEventListener('click', ev => {
      ev.preventDefault();
      ev.stopPropagation();
      hideFontPopover();
    });
  }

  // Click-to-inspect multi-font & native-text popover ("Displayed as:") across
  // non-editor UI surfaces (Test String & Context & Notes columns, prose, etc.)
  const NATIVE_AND_CHAR_CLICK_SEL =
      '.deva-glyph, .native-hover, .char-name-hover[data-cp], .cp-name-tok[data-cp], .cp-unit';

  document.addEventListener('click', ev => {
    if (!ev.target || !ev.target.closest) return;
    if (window.getSelection && window.getSelection().toString().length > 0)
      return;
    if (elFontPopover && elFontPopover.contains(ev.target)) return;
    if (elTooltip && elTooltip.contains(ev.target)) return;
    if (elEditorWrap && elEditorWrap.contains(ev.target)) return;
    if (ev.target.closest(
            'a[href], button, input, select, textarea, td[data-col-id], [data-jump-rule], [data-jump-ord], [data-jump-dne]')) {
      return;
    }
    openCharPopover(ev.target.closest(NATIVE_AND_CHAR_CLICK_SEL));
  });

  // Theme toggle (Light / Dark)
  const elThemeBtn = document.getElementById('btn-theme-toggle');
  const elThemeIcon = document.getElementById('theme-icon');
  const elThemeLabel = document.getElementById('theme-label');
  const syncThemeBtn = () => {
    if (!elThemeBtn) return;
    const isDark =
        document.documentElement.getAttribute('data-theme') === 'dark';
    elThemeBtn.setAttribute('aria-pressed', String(isDark));
    if (elThemeIcon) elThemeIcon.textContent = isDark ? '☀' : '☾';
    if (elThemeLabel) elThemeLabel.textContent = isDark ? 'Light' : 'Dark';
  };
  syncThemeBtn();
  if (elThemeBtn) {
    elThemeBtn.addEventListener('click', () => {
      const currentlyDark =
          document.documentElement.getAttribute('data-theme') === 'dark';
      const next = currentlyDark ? 'light' : 'dark';
      if (next === 'dark')
        document.documentElement.setAttribute('data-theme', 'dark');
      else
        document.documentElement.removeAttribute('data-theme');
      try {
        window.localStorage.setItem('cldr_orthography_theme', next);
      } catch (_) { /* ignore storage errors */
      }
      syncThemeBtn();
    });
  }

  // Permalink button
  document.getElementById('btn-permalink')
      .addEventListener('click', async () => {
        const url = generatePermalink();
        if (await copyTextToClipboard(url)) {
          const btn = document.getElementById('btn-permalink');
          btn.textContent = 'Copied ✓';
          setTimeout(() => {
            btn.textContent = 'Permalink';
          }, 1400);
        } else {
          // Last resort when the browser refuses both clipboard routes: show
          // the link to copy by hand.
          prompt('Copy this permalink:', url);
        }
      });
}

async function init() {
  // Isolate #state= permalink sessions from viewer localStorage drafts so
  // dirty localStorage parent edits neither contaminate permalink compilation
  // nor get overwritten by interactions inside the permalink tab.
  let hadPermalink = false;
  if (window.location.hash.startsWith('#state=')) {
    state.isPermalinkSession = true;
    hadPermalink = restoreFromPermalink();
    if (!hadPermalink) {
      state.isPermalinkSession = false;
      loadPersistedEdits();
    }
  } else {
    loadPersistedEdits();
  }
  // Loaded / pasted rulesets are not persisted in localStorage, so after a
  // reload a draft keyed by a `url:` id has no document to belong to unless
  // restored alongside a permalink.
  if (!hadPermalink) {
    for (const id of Object.keys(state.edits)) {
      if (id.startsWith('url:')) delete state.edits[id];
    }
  }
  if (elWorkbenchGrid) {
    try {
      const savedW = Number(window.localStorage.getItem(STORAGE_SPLIT_W_KEY));
      if (Number.isFinite(savedW) && savedW >= 220 && savedW <= 640) {
        elWorkbenchGrid.style.setProperty(
            '--selector-width', `${Math.round(savedW)}px`);
        if (elWorkbenchResizer) {
          const gridRect = elWorkbenchGrid.getBoundingClientRect();
          const rawPct = Math.round((savedW / (gridRect.width || 1100)) * 100);
          const pct = Math.max(20, Math.min(80, rawPct));
          elWorkbenchResizer.setAttribute('aria-valuenow', String(pct));
        }
      }
    } catch (_) { /* ignore storage errors */
    }
  }
  bindEvents();

  const permalinkSel = {
    id: state.selectedId,
    view: state.editorView,
    checked: new Set(state.checkedIds),
    sortCol: state.sortCol,
    sortDir: state.sortDir,
  };
  window.addEventListener('hashchange', () => {
    if (window.location.hash.startsWith('#state=')) window.location.reload();
  });

  // 1. Load bundled rulesets from rulesets/index.json
  try {
    const fetchOk = async url => {
      const resp = await fetch(url, {cache: 'no-store'});
      if (!resp.ok) throw new Error(`${url}: HTTP ${resp.status}`);
      return resp;
    };
    const idxData = await (await fetchOk('rulesets/index.json')).json();
    const rawEntries =
        Array.isArray(idxData) ? idxData : (idxData.rulesets || []);
    const entries = rawEntries.map(
        e => Object.assign({}, e, {resolvedFile: e.file || `${e.id}.xml`}));
    // One unreachable file must not take every other ruleset down with it.
    const loaded = await Promise.allSettled(entries.map(
        e => fetchOk(`rulesets/${e.resolvedFile}`).then(r => r.text())));
    const failedFiles = [];
    state.rulesets = [];
    entries.forEach((e, i) => {
      if (loaded[i].status !== 'fulfilled') {
        failedFiles.push(e.resolvedFile);
        return;
      }
      state.rulesets.push({
        id: e.id,
        file: e.resolvedFile,
        label: e.label || e.id,
        system: e.system || '',
        lang: e.lang || '',
        group: e.group || 'Proposal',
        parent: e.parent || null,
        description: e.description || '',
        originalXml: loaded[i].value,
      });
    });
    state.byId.clear();
    let staleDraftPurged = false;
    for (const r of state.rulesets) {
      state.byId.set(r.id, r);
      if (state.pendingLegacyEditMeta && state.pendingLegacyEditMeta.has(r.id) &&
          Object.prototype.hasOwnProperty.call(state.edits, r.id)) {
        const origAttrs = extractOrthTagAttrs(r.originalXml);
        state.edits[r.id] = migrateLegacyOrthographyXml(state.edits[r.id], {
          injectMissingMeta: true,
          defaultId: origAttrs.orthId,
          defaultParent: origAttrs.parent,
        });
        state.pendingLegacyEditMeta.delete(r.id);
      }
      if (!state.isPermalinkSession &&
          Object.prototype.hasOwnProperty.call(state.edits, r.id) &&
          state.editBases[r.id] !== hashXmlBase(r.originalXml)) {
        // Discard persisted localStorage drafts whose underlying bundled XML
        // changed on the server so updated rulesets are never shadowed.
        delete state.edits[r.id];
        delete state.editBases[r.id];
        staleDraftPurged = true;
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(state.edits, r.id) &&
          !state.edits[r.id].includes('<!--') &&
          r.originalXml.includes('<!--')) {
        state.edits[r.id] =
            reattachBackingXmlComments(state.edits[r.id], r.originalXml);
        if (!state.edits[r.id].includes('<!--')) {
          state.editedWhileHidden.add(r.id);
        }
      }
    }
    if (state.pendingLegacyEditMeta && state.pendingLegacyEditMeta.size > 0) {
      for (const ek of Array.from(state.pendingLegacyEditMeta)) {
        if (Object.prototype.hasOwnProperty.call(state.edits, ek)) {
          state.edits[ek] = migrateLegacyOrthographyXml(
              state.edits[ek], {injectMissingMeta: true});
        }
      }
      state.pendingLegacyEditMeta.clear();
    }
    if (staleDraftPurged) savePersistedEdits();
    if (hadPermalink && Array.isArray(state.permalinkUrlRulesets) &&
        state.permalinkUrlRulesets.length > 0) {
      let hasLoadParam = false;
      try {
        const qp = new URLSearchParams(window.location.search);
        hasLoadParam = Boolean(qp.get('load') || qp.get('url'));
      } catch (_) { /* ignore */
      }
      if (!hasLoadParam) {
        const batchRoots = buildBatchRootMap(
            state.permalinkUrlRulesets.filter(it => it.sys !== 'Imported'));
        state.permalinkUrlRulesets.forEach((item, idx) => {
          let baseId = item.id || `url:${item.locale}`;
          if (state.byId.has(baseId)) baseId = `url:${item.locale}_${idx + 1}`;
          const standalone = item.sys === 'Imported';
          const parent =
              standalone ? null : resolveBatchParentId(item, batchRoots);
          const meta = {
            id: baseId,
            file: `${item.locale}.URL.xml`,
            label: `${item.locale} (${standalone ? 'Imported' : 'URL'})`,
            system: standalone ? 'Imported' : 'Loaded',
            lang: item.locale,
            group: 'Loaded from URL',
            parent,
            description: 'Restored from permalink',
            originalXml: item.xml,
          };
          state.rulesets.push(meta);
          state.byId.set(meta.id, meta);
        });
      }
    }
    if (failedFiles.length > 0) {
      throw new Error(`could not fetch ${failedFiles.join(', ')}`);
    }
  } catch (err) {
    const msg = `Failed to load rulesets: ${err.message}`;
    setUrlStatus(msg, 'is-error');
    // #url-status lives in the collapsed "Load Rules" drawer and the issue
    // box starts hidden: show the failure where it is seen.
    elRulesDrawer.hidden = false;
    elBtnToggleRules.setAttribute('aria-expanded', 'true');
    elBtnToggleRules.textContent = 'Load Rules ▴';
    if (state.rulesets.length === 0) {
      elEditorNote.textContent = '';
      showIssueBox(
          'error', [`${msg}. Serve this directory over HTTP (see README).`]);
    }
  }

  // A permalink is read before the rulesets exist, so its selected ruleset is
  // validated here; an unknown id falls back to the default (hi_Deva).
  if (!state.byId.has(state.selectedId)) {
    const firstId =
        state.rulesets.length > 0 ? state.rulesets[0].id : DEFAULT_SELECTED_ID;
    state.selectedId =
        state.byId.has(DEFAULT_SELECTED_ID) ? DEFAULT_SELECTED_ID : firstId;
  }
  for (const cid of Array.from(state.checkedIds)) {
    if (!state.byId.has(cid)) state.checkedIds.delete(cid);
  }
  if (state.checkedIds.size === 0) {
    for (const defId of DEFAULT_CHECKED_IDS) {
      if (state.byId.has(defId)) state.checkedIds.add(defId);
    }
    if (state.checkedIds.size === 0 && state.byId.has(state.selectedId)) {
      state.checkedIds.add(state.selectedId);
    }
  }

  // 1b. Scan JS source comments across the ES modules & app.js so all source
  // comments are included
  try {
    const jsFiles = [
      'src/core.js',
      'src/unicode.js',
      'src/xml.js',
      'src/ast.js',
      'src/nfa.js',
      'src/ir_analysis.js',
      'src/compiler.js',
      'src/provers.js',
      'src/backends/icu.js',
      'src/backends/pynini.js',
      'src/backends/lgr.js',
      'src/index.js',
      'app.js',
    ];
    const jsTexts = await Promise.all(
        jsFiles.map(fn => fetch(fn, {
                            cache: 'force-cache'
                          }).then(r => (r.ok ? r.text() : ''))));
    const jsBlocks = [];
    const jsCmtRe = /\/\*([\s\S]*?)\*\/|(?:^|[\s;,(])\/\/([^\n]*)/gm;
    jsFiles.forEach((fn, idx) => {
      const src = jsTexts[idx] || '';
      jsCmtRe.lastIndex = 0;
      let m;
      while ((m = jsCmtRe.exec(src)) !== null) {
        const txt = m[1] !== undefined ? m[1] : m[2];
        if (txt && /[\u0900-\u097F]/.test(txt)) {
          jsBlocks.push({fileLabel: fn, text: txt});
        }
      }
    });
    state.jsSourceComments = jsBlocks;
  } catch (_) { /* ignore optional JS source scan errors */
  }

  // 2. Load test strings from testdata/test_strings.json (supporting both array
  // and {strings:[...]})
  let loadedStrings = [];
  try {
    const tsResp =
        await fetch('testdata/test_strings.json', {cache: 'no-store'});
    if (tsResp.ok) {
      const tsJson = await tsResp.json();
      const rawArr = Array.isArray(tsJson) ?
          tsJson :
          (Array.isArray(tsJson && tsJson.strings) ? tsJson.strings : []);
      loadedStrings = rawArr.map(normalizeTestItem).filter(Boolean);
    }
  } catch (_) { /* fallback below */
  }

  if (loadedStrings.length === 0) {
    loadedStrings = FALLBACK_STRINGS.map(normalizeTestItem).filter(Boolean);
  }
  state.baseCorpusStrings = dedupeTestItems(loadedStrings);
  const permalinkCustoms = state.testStrings.filter(s => s.custom);
  const customSaved =
      loadPersistedCustomStrings().map(normalizeTestItem).filter(Boolean);
  const mergedCustoms = [];
  const seenCust = new Set();
  const seenRowIds = new Set();
  for (const c of permalinkCustoms.concat(customSaved)) {
    if (seenCust.has(c.text)) continue;
    seenCust.add(c.text);
    // Heals rows persisted by earlier builds with clashing `custom_pl_N` ids.
    if (seenRowIds.has(c.id)) c.id = derivedRowId('custom', c.text);
    seenRowIds.add(c.id);
    mergedCustoms.push(c);
  }
  state.testStrings = mergedCustoms.concat(state.baseCorpusStrings);

  // 3. Honor deep-link query parameters (?profile=, ?ruleset=, ?target=,
  // ?sort=, ?load=/url=, ?tests=)
  const parseSortQueryParam = raw => {
    const s = String(raw || '');
    const idx = s.lastIndexOf(':');
    if (idx > 0) {
      const tail = s.slice(idx + 1);
      if (tail === 'asc' || tail === 'desc') {
        return [s.slice(0, idx), tail];
      }
    }
    return [s, 'asc'];
  };
  let params = null;
  try {
    params = new URLSearchParams(window.location.search);
    const profParam = params.get('profile');
    const canonProf = profParam && Orth.canonicalProfile ?
        Orth.canonicalProfile(profParam) :
        profParam;
    if (canonProf && PROFILE_IDS.includes(canonProf)) {
      state.profile = canonProf;
    }
    const rsParam = params.get('ruleset');
    if (rsParam && state.byId.has(rsParam)) {
      state.selectedId = rsParam;
    }
    const normTgt = normalizeEditorView(params.get('target'));
    if (normTgt) {
      state.editorView = normTgt;
    }
    const sortParam = params.get('sort');
    if (sortParam) {
      const [sCol, sDir] = parseSortQueryParam(sortParam);
      if (sCol === 'string' || sCol === 'context' || state.byId.has(sCol)) {
        state.sortCol = sCol;
        state.sortDir = sDir === 'desc' ? 'desc' : 'asc';
        if (state.byId.has(sCol)) state.checkedIds.add(sCol);
      }
    }
  } catch (_) { /* ignore */
  }

  enhanceCustomSelect(elCatFilter, 'filter');
  enhanceCustomSelect(elSrcFilter, 'filter');

  syncProfileCards();
  recompileAll();
  for (const r of state.rulesets) {
    if (isDirty(r.id)) {
      ensureHistoryForRuleset(r.id, displayedXmlForEditor(r.id));
    }
  }
  refreshDerivedTestStrings();
  populateFilterDropdowns();
  renderRulesetList();
  renderEditorPanel(true);
  renderComparisonTable();

  // Dynamically reflow 4-space continuation wrapping across XML / ICU / Pynini
  // when editor width or fonts change.
  let lastObservedCols = measureEditorMaxCols();
  const handleWidthChange = () => {
    const nextCols = measureEditorMaxCols();
    if (nextCols === lastObservedCols) return;
    lastObservedCols = nextCols;
    if (document.activeElement !== elXmlTextarea) {
      const nextVal = displayedXmlForEditor(state.selectedId);
      elXmlTextarea.value = nextVal;
      syncSnapshotToDisplayed(state.selectedId, nextVal);
    }
    renderCompileStatusAndCodegen();
    syncXmlHighlight();
  };
  if (typeof ResizeObserver !== 'undefined' && elEditorWrap) {
    new ResizeObserver(() => handleWidthChange()).observe(elEditorWrap);
  }
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      cachedCharAdvPx = 0;
      handleWidthChange();
    });
  }

  if (params) {
    const loadParam = params.get('load') || params.get('url');
    if (loadParam) {
      const savedUrlEdits = Object.create(null);
      if (hadPermalink) {
        for (const [ek, ev] of Object.entries(state.edits)) {
          if (ek.startsWith('url:')) savedUrlEdits[ek] = ev;
        }
      }
      elUrlInput.value = loadParam;
      await loadFromUrl(loadParam);
      if (hadPermalink) {
        // Restore URL-ruleset drafts, selection, view, checked columns, and
        // sort state that existed only after loadFromUrl completed.
        for (const r of state.rulesets) {
          if (r.group !== 'Loaded from URL') continue;
          if (Object.prototype.hasOwnProperty.call(savedUrlEdits, r.id)) {
            let draft = savedUrlEdits[r.id];
            if (!draft.includes('<!--') && r.originalXml.includes('<!--')) {
              draft = reattachBackingXmlComments(draft, r.originalXml);
            }
            state.edits[r.id] = draft;
          }
          if (permalinkSel.checked.has(r.id))
            state.checkedIds.add(r.id);
          else
            state.checkedIds.delete(r.id);
        }
        if (permalinkSel.checked && permalinkSel.checked.size > 0) {
          const validChecked =
              Array.from(permalinkSel.checked).filter(id => state.byId.has(id));
          if (validChecked.length > 0) {
            state.checkedIds = new Set(validChecked);
          }
        }
        if (state.byId.has(permalinkSel.id)) state.selectedId = permalinkSel.id;
        if (permalinkSel.view) state.editorView = permalinkSel.view;
        if (permalinkSel.sortCol &&
            (permalinkSel.sortCol === 'string' ||
             permalinkSel.sortCol === 'context' ||
             state.byId.has(permalinkSel.sortCol))) {
          state.sortCol = permalinkSel.sortCol;
          state.sortDir = permalinkSel.sortDir === 'desc' ? 'desc' : 'asc';
          if (state.byId.has(permalinkSel.sortCol)) {
            state.checkedIds.add(permalinkSel.sortCol);
          }
        }
        recompileAll();
        for (const r of state.rulesets) {
          if (r.group === 'Loaded from URL' && isDirty(r.id)) {
            ensureHistoryForRuleset(r.id, displayedXmlForEditor(r.id));
          }
        }
        refreshDerivedTestStrings();
        populateFilterDropdowns();
        renderRulesetList();
        renderEditorPanel(true);
        renderComparisonTable();
      } else {
        const rsParam = params.get('ruleset');
        if (rsParam && state.byId.has(rsParam)) state.selectedId = rsParam;
        const normTgt = normalizeEditorView(params.get('target'));
        if (normTgt) state.editorView = normTgt;
        const sortParam = params.get('sort');
        if (sortParam) {
          const [sCol, sDir] = parseSortQueryParam(sortParam);
          if (sCol === 'string' || sCol === 'context' || state.byId.has(sCol)) {
            state.sortCol = sCol;
            state.sortDir = sDir === 'desc' ? 'desc' : 'asc';
            if (state.byId.has(sCol)) state.checkedIds.add(sCol);
          }
        }
        renderRulesetList();
        renderEditorPanel(true);
        renderComparisonTable();
      }
      if (elUrlStatus.classList.contains('is-error')) {
        elRulesDrawer.hidden = false;
        elBtnToggleRules.setAttribute('aria-expanded', 'true');
        elBtnToggleRules.textContent = 'Load Rules ▴';
      }
    }
    const testsParam = params.get('tests');
    if (testsParam) {
      elStringsDrawer.hidden = false;
      elBtnToggleStrings.setAttribute('aria-expanded', 'true');
      elBtnToggleStrings.textContent = 'Import ▴';
      elStringsUrlInput.value = testsParam;
      loadStringsFromUrl(testsParam, {persisted: false});
    }
  }
}

init().catch(err => {
  const msg = (err && err.message) ? err.message : String(err);
  showIssueBox('error', [`Initialization error: ${msg}`]);
});

if (typeof window !== 'undefined') {
  window.__APP_EXPORTS__ = {
    buildBatchRootMap,
    dedupeTestItems,
    detectAndConvertImport,
    extractAndNormalizeOrthographies,
    formatBriefSetGlyphs,
    generatePermalink,
    isNativeOrthographyText,
    migrateLegacyOrthographyXml,
    matchesSearchFilter,
    normalizeTestItem,
    buildCpSearchPhrases,
    NATIVE_PROSE_RUN_RE,
    resolveBatchParentId,
    resolvePropSetInfoAtOffset,
    restoreFromPermalink,
    topFontForCps,
    preferNastaliq,
    reattachBackingXmlComments,
    showToast,
  };
}
})();
