# Orthographic Sequences: Project Overview

> **Work-in-Progress Proposal & Prototype:** Everything in this repository is
> exploratory material from the Unicode CLDR Orthographic Sequences Working
> Group (`orthographic-sequences@unicode.org`). Nothing here is an approved or
> normative Unicode or CLDR specification unless and until reviewed and adopted
> by the Unicode Technical Committee (UTC) and CLDR Technical Committee
> (CLDR-TC).

## Executive Summary

Across writing systems worldwide, and most acutely in complex scripts such as
Indic, Southeast Asian, and Perso-Arabic used by billions of people,
identical-looking text can often be encoded in multiple ways that standard
Unicode normalization (NFC) does not unify. Those invisible variations and
inconsistent conventions degrade AI training data, reduce search recall, create
visual spoofing risks, and force engineering teams to maintain incompatible,
ad-hoc text cleaners.

The Unicode CLDR Orthographic Sequences Working Group (SEQ) is exploring a
shared, machine-readable standard that defines how valid character sequences
should be checked, repaired, and normalized for specific scripts and languages,
giving platforms one common specification across client, server, and registry
software:

- **AI and language models:** Reduces invisible encoding fragmentation and
  inconsistent spellings in training and evaluation data for complex scripts,
  supporting better vocabulary efficiency and more consistent model output
  (complementing tokenizer design and vocabulary allocation).
- **Search and retrieval:** Supports recall-oriented folding for optional marks
  and spelling variants during indexing without altering what users see on
  screen.
- **Security and identifiers:** Catches structurally invalid or visually
  misleading multi-character sequences that single-character filters miss,
  strengthening defenses against spoofing in usernames and domain identifiers.
- **Shared industry foundation:** Replaces duplicated, incompatible hand-rolled
  rules with a single open, declarative specification maintained through
  Unicode.

## Why This Project Exists

Standard Unicode normalization (NFC) and context-free tables such as UCD
`DoNotEmit.txt` and UTS #39 `confusables.txt` solve single-codepoint and
context-free equivalences, but they leave major gaps for complex scripts (such
as Brahmic/Indic and Perso-Arabic) and locale-specific orthographies:

- **AI, ML, and NLP training data:** Web corpora for Indic and Perso-Arabic
  scripts mix visually identical encodings, stray zero-width joiners, forged
  half-form sequences (such as Devanagari `ख्‍ा` `[KHA VIRAMA ZWJ SIGN_AA]`
  rendering identically to `ख` `[KHA]`), and inconsistent regional spellings
  (`गङ्गा` vs. `गंगा`). These invisible variations fragment subword
  vocabularies, waste model capacity, and degrade machine translation, ASR,
  and LLM outputs.
- **Search and information retrieval:** Users frequently omit optional marks
  or use alternate spellings in queries (such as Hindi `ज़रूरत` vs. `जरूरत`,
  or `जगत्` vs. `जगत`), while display text and generated text must remain
  faithful to user intent.
- **Security and identifiers:** Intra-script spoofs and structurally
  ill-formed syllable sequences (such as double vowel signs `काु`
  `[KA SIGN_AA SIGN_U]` or non-contrastive joiners `ख्‍क`
  `[KHA VIRAMA ZWJ KA]`) can bypass single-codepoint confusable checks and
  vary across font shapers.

Today, teams solve these problems repeatedly with incompatible, hand-rolled
regular expressions and ad-hoc text cleaners. This working group is exploring a
shared, declarative, locale-aware specification that compiles identically across
server FSTs (Pynini/OpenFST), client libraries (ICU), and registry validators
(RFC 7940 LGR).

## Five Operational Profiles

The current candidate proposal separates orthographic processing into five
clear operational profiles layered on top of Unicode NFC and UCD
`DoNotEmit.txt`:

| Profile | Purpose | Example | Output Shown to Users? |
| :--- | :--- | :--- | :--- |
| **`validation`** | Fail-closed grammar check for identifiers, handles, and strict input validation | Refuses `काु` `[KA SIGN_AA SIGN_U]` and stray `ZWJ` in `ख्‍क` `[KHA VIRAMA ZWJ KA]`; accepts contrastive `क्‍ष` `[KA VIRAMA ZWJ SSA]` | Pass / fail (never edits text) |
| **`visual`** | Context-aware codepoint repair that preserves exact visual appearance | `ख्‍ा` `[KHA VIRAMA ZWJ SIGN_AA]` → `ख` `[KHA]`; Urdu non-final `پاںچ` → `پانچ`; keeps contrastive `प्‍र` `[PA VIRAMA ZWJ RA]` and Nepali `गर्‍यो` | Yes (lossless display repair) |
| **`reading`** | Standardizes coexisting word spellings for synthetic output (LLMs, MT, ASR, IMEs) | Hindi `गङ्गा` → `गंगा`, `मैँ` → `मैं` (omitted in Nepali) | Yes (for generated text) |
| **`matching`** | Recall-oriented orthographic folds for search and corpus indexing | Hindi `ज़रूरत` → `जरूरत`, `जगत्` → `जगत` | No (internal matching key only) |
| **`skeleton`** | Cross-locale visual confusable folds layered on `visual` for UTS #39 identifier skeletons | Folds Nepali R5a `गर्‍यो` `[GA RA VIRAMA ZWJ YA SIGN_O]` → `गऱ्यो` `[GA RRA VIRAMA YA SIGN_O]` to match Marathi R5 without altering display text | No (security skeleton key only) |

## What Is in This Repository Today

- **Interactive Proposal Demo ([live demo](https://orthographic-sequences.unicode.workers.dev/), [demo/](demo/README.md)):** A zero-build
  browser and Node.js workbench for editing candidate `<orthography>` XML
  rulesets, comparing CLDR proposals side by side against reference systems
  (Google Nisaba, C-DAC BIS AKSHAR, ICANN Root Zone LGR-5), tracing rule
  executions step by step, and compiling rules to ICU Transliterator, Pynini
  FST, and RFC 7940 LGR.
- **Curated Diagnostic Test Corpus (`demo/testdata/test_strings.json`):** 218
  curated Devanagari diagnostic strings drawn from the WG proposal and slides,
  UCD `DoNotEmit.txt` 17.0, C-DAC `DoNotEmit` submissions, Google Nisaba, BIS
  AKSHAR Hindi Draft `LITD 20 (26504)`, and ICANN Root Zone LGR-5. Additional
  external wordlists (such as C-DAC's
  [Bhashaanvay Tools & Resources](https://bhashaanvay.in/tools_and_resources.html))
  can also be loaded locally in the browser workbench via `Load Strings ▾`.
- **Candidate Schema & Reference Engine (`demo/src/`):** A modular JavaScript
  implementation demonstrating mandatory dataset identity (`id` on every
  standalone `<orthography>`, unique by its full inheritance chain; 4-letter
  ISO 15924 script `id` and mandatory `unicodeVersion` on roots; `parent` on
  children), version-pinned UCD `sc`/`gc`/`jt` property intersections in
  `<set>` (`[sc=Cyrl, gc=Ll]`), optional character aliases (`<char>` for
  scripts such as Tibetan `འ` `[U+0F60]` and Sinhala `ක` `[U+0D9A]`),
  single `EDGE` boundary anchoring, linear-time finite-state evaluation, and
  offline invariant checking.

## How to Get Involved

We welcome linguists, NLP/ML engineers, font/shaper engineers, and
complex-script implementers to evaluate the prototypes, challenge design
assumptions, and contribute rules or test corpora for additional scripts and
languages:

1. **Try the live demo or run locally:** Open the
   [live demo](https://orthographic-sequences.unicode.workers.dev/) in your
   browser (or run it locally in one command; see [README.md](README.md)) and
   share modified rulesets using the built-in `Permalink` button.
2. **Propose changes or new scripts:** Open an issue or pull request on
   [unicode-org/orthographic-sequences](https://github.com/unicode-org/orthographic-sequences)
   to submit alternative ruleset files, engine prototypes, or benchmark test
   strings.
3. **Join the discussion:** Send feedback or proposal ideas to the Working
   Group mailing list at `orthographic-sequences@unicode.org`.
