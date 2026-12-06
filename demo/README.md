# CLDR `<orthography>` Proposal Demo

> **Work-in-Progress Proposal & Prototype:** This browser and Node.js demo hosts
> exploratory code, candidate `<orthography>` XML rulesets, and curated diagnostic
> test strings for the Unicode CLDR Orthographic Sequences Working Group
> (`orthographic-sequences@unicode.org`). It is not an approved or normative
> Unicode or CLDR specification. For high-level project motivation and background,
> see [OVERVIEW.md](../OVERVIEW.md) and the root [README.md](../README.md).

Serverless browser prototype demo for authoring, validating, proving, and
compiling proposed Unicode LDML `<orthography>` sequence rulesets across
operational profiles and target runtimes, with zero third-party code
dependencies (bundling Unicode-3.0 UCD data tables in `src/data/` and loading
optional web fonts from `fonts.googleapis.com` in the browser UI).

## Resources and Preview

| Resource | Link | Purpose |
| :--- | :--- | :--- |
| **Live Demo (GitHub Pages)** | https://unicode-org.github.io/orthographic-sequences/ | Interactive browser workbench deployed from `main` |
| **Live Previews (Cloudflare Workers)** | Configured via root [wrangler.jsonc](../wrangler.jsonc) | Static preview deployment serving `demo/` on `main` and per-PR branches once connected to Unicode's Cloudflare Workers |
| **Local Preview** | `http://localhost:8792/` | Local workbench preview when serving this `demo/` directory |
| **CLDR Proposal Document** | [WG Proposal Document](https://docs.google.com/document/d/1H6EpG6Ry6oCcZQ9ZGOFdYBraUjAubYFFXGZx7rY-9PE/edit) | Proposed `<orthography>` schema, inheritance, and compiler design |
| **Companion Slide Deck** | [WG Presentation Slides](https://docs.google.com/presentation/d/1oh79h0PdfQegJxHvcFPnKSTU9e6zd6Mn1KoTVJFvID0/edit?resourcekey=0-giATI9TwQyRpgOgnKNs_sQ) | Visual walkthrough of primitives, reference comparisons, and lowering |

## Architecture

### Derivation and Evaluation Pipeline

```mermaid
flowchart TD
    DNE["UCD DoNotEmit.txt"]:::unchanged
    Parent["und_Deva.CLDR.xml"]:::added
    Child["hi_Deva.CLDR.xml"]:::added
    Compile["Orthography.compile()"]:::added
    Provers["Subset + Visual-Stability DFA Provers"]:::added
    Eval["Profiles: validation, visual, reading, matching, skeleton"]:::added
    Codegen["Targets: ICU 78, Pynini FST, RFC 7940 LGR"]:::added

    DNE --> Compile
    Parent --> Compile
    Child --> Compile
    Compile --> Provers
    Compile --> Eval
    Compile --> Codegen

    classDef added fill:#CEEAD6,stroke:#137333,stroke-width:2px,color:#000000
    classDef unchanged fill:#E8EAED,stroke:#5F6368,stroke-width:1px,color:#000000
    class DNE unchanged
    class Parent,Child,Compile,Provers,Eval,Codegen added
```

### Demo Component Layout

```mermaid
flowchart TD
    Demo["demo/"]
    UI["index.html + app.js + style.css + favicon.svg"]
    Engine["src/ ES Modules + orthography.js CJS Facade"]
    Rules["rulesets/*.xml (11 bundled rulesets)"]
    Corpus["testdata/test_strings.json"]

    Demo --> UI
    Demo --> Engine
    Demo --> Rules
    Demo --> Corpus
    UI --> Engine
    UI --> Rules
    UI --> Corpus
    Rules --> Engine
```

## Components

| File | Responsibility | Key Capabilities |
| :--- | :--- | :--- |
| [src/index.js](src/index.js) + [orthography.js](orthography.js) | Layered ES module engine (`src/core.js`, `unicode.js`, `xml.js`, `ast.js`, `nfa.js`, `ir_analysis.js`, `compiler.js`, `provers.js`, `backends/{icu,pynini,lgr}.js`, `index.js`) & CommonJS facade | `<!ENTITY>`-hardened XML parser, static validator, in-place `id` inheritance compiler, linear-time Thompson NFA evaluator, exact DFA provers (`checkSubset`, `checkVisualStability`), and `toDoNotEmit` / `toICU` / `toPynini` / `toLGR` compilers |
| [index.html](index.html), [style.css](style.css), [app.js](app.js), [favicon.svg](favicon.svg) | Interactive browser workbench (Light & Dark themes) | Resizable, maximizable `[DoNotEmit] + [CLDR] → [ICU \| Pynini \| LGR]` code panel, separate edit `Undo` and navigation `← Back`, collapsible bottom diagnostics bar, multi-ruleset comparison table, full-height sidebar trace mode, `?` keyboard-shortcuts popover, and click-to-inspect XML / `<set>` / Google Fonts specimen modals |
| [rulesets/index.json](rulesets/index.json) | Ruleset manifest | Registers all 11 `<locale>.<source>.xml` rulesets, parent links, and display labels |
| [testdata/test_strings.json](testdata/test_strings.json) | Curated diagnostic test corpus | 218 unique Devanagari diagnostic strings drawn from the WG proposal and slides, UCD `DoNotEmit.txt` 17.0, C-DAC `DoNotEmit` submissions, Google Nisaba, BIS AKSHAR Hindi draft `LITD 20 (26504)`, and ICANN Root Zone LGR-5, supplemented at runtime by comment examples, NFA-synthesized edge cases, and optional user-loaded wordlists via `Load Strings ▾` |

## Bundled Rulesets (`<locale>.<source>.xml`)

| File | Group & Inheritance | Scope |
| :--- | :--- | :--- |
| [und_Deva.CLDR.xml](rulesets/und_Deva.CLDR.xml) | CLDR Proposal (root) | Pan-Devanagari akshara grammar (including Nepali R5a `गर्‍यो`), visual repairs for joiners and split right stems, and `<skeleton>` eyelash RA fold (`र्‍य → ऱ्य`) |
| [hi_Deva.CLDR.xml](rulesets/hi_Deva.CLDR.xml) | CLDR Proposal (`inherits und_Deva`) | Modern Standard Hindi repertoire, `3`-virama cluster bound, R5 eyelash RA (`ऱ्`), homorganic nasal reading folds, and search-key folds |
| [mr_Deva.CLDR.xml](rulesets/mr_Deva.CLDR.xml) | CLDR Proposal (`inherits und_Deva`) | Marathi repertoire narrowing and R5 eyelash RA (`ऱ्`) over the pan-Devanagari baseline |
| [sat_Deva.CLDR.xml](rulesets/sat_Deva.CLDR.xml) | CLDR Proposal (`inherits und_Deva`) | Santali in Devanagari repertoire narrowing |
| [sd_Deva.CLDR.xml](rulesets/sd_Deva.CLDR.xml) | CLDR Proposal (`inherits und_Deva`) | Sindhi in Devanagari implosive composition (`ग + ◌॒ → ॻ` [GA ANUDATTA → GGA]) |
| [und_Deva.Nisaba.xml](rulesets/und_Deva.Nisaba.xml) | Reference (Nisaba) | Rule-by-rule translation of Google Nisaba's Devanagari acceptor and visual pipeline |
| [hi_Deva.Akshar.xml](rulesets/hi_Deva.Akshar.xml) | Reference (BIS AKSHAR) | Composition grammar and search-only joiner stripping from BIS AKSHAR Hindi draft `LITD 20 (26504)` |
| [und_Deva.LGR.xml](rulesets/und_Deva.LGR.xml) | Reference (ICANN LGR-5) | Repertoire and whole-label evaluation rules from ICANN Root Zone LGR-5 for Devanagari |
| [und_Deva.Snippet_keep_with.xml](rulesets/und_Deva.Snippet_keep_with.xml) | Proposal Snippet (Slide 24) | Single `<keep>` protecting contrastive `ZWJ` in `प्‍र` while stripping stray joiners |
| [und_Deva.Snippet_keep_without.xml](rulesets/und_Deva.Snippet_keep_without.xml) | Proposal Snippet (Slide 24) | Equivalent attempt without `<keep>` requiring four `<replace>` rules and four complement sets |
| [und_Deva.Snippet_compile_example.xml](rulesets/und_Deva.Snippet_compile_example.xml) | Proposal Snippet (§6.9.B) | Worked example lowered step by step to ICU `Transliterator` and Pynini FSTs |

## Key Workbench Capabilities

- **Live Derivation, Autocomplete & Formal Provers:** Edit `CLDR` XML (enforcing mandatory `id` on every standalone `<orthography>`, unique across its full inheritance chain back to root, and mandatory `unicodeVersion` on root rulesets without `parent`, where roots use a 4-letter ISO 15924 script `id` such as `Deva` or `Sinh` to derive short character names and children inherit `unicodeVersion` via `parent=`; UCD 17.0 property intersections `[sc=..., gc=..., jt=...]` inside `<set value="..."/>`; optional `<char id="UPPER_SNAKE_CASE" value="…"/>` aliases accepting `U+XXXX` or a stability-guaranteed `UPPER_SNAKE_CASE` Unicode name or normative alias from `UnicodeData.txt` / `NameAliases.txt` with deterministic `<SCRIPT>` prefix stripping for scripts such as Tibetan `འ` `[U+0F60]` and Sinhala `ඣ` `[U+0DA3]`; `<set>` and `<pattern>` grouped inside `<definitions>` as the sole home of `id` and in-place overriding in strict parent-slot textual order across inheritance; anonymous append-only operational profile blocks `<validation>`, `<visual>`, `<reading>`, `<matching>`, `<skeleton>` with file-order `<keep>` shielding that clears across locale inheritance stages; the `Character ⊂ Set ⊂ Pattern` type hierarchy with inline `[...]` character-list/range sets in sequence attributes; concise `UPPER_SNAKE_CASE` Unicode character names and `U+XXXX` codepoints, banning bare character literals and parentheses in rule attributes; and a single `EDGE` boundary token resolved unambiguously from context in `lookbehind=`, `lookahead=`, `<reject match=>`, and `<pattern>`). Includes live autocomplete, `⌘/` comment toggling, optional `Native chars` and `Comments` editor toggles, inline column-level diagnostics, unused-declaration dimming, static dead-rule / vacuous-set-difference / idempotence checks, exact DFA `child ⊆ parent` and `Visual(S) == S` provers, UCD `DoNotEmit.txt`, and generated `ICU`, `Pynini`, and `LGR` code. Diagnostics appear in a non-obscuring collapsible bottom bar below the editor; idempotence and `Visual(S) == S` are CLDR publication invariants, so the reference conversions (Nisaba, BIS AKSHAR, ICANN LGR-5) show them as neutral notes rather than errors.
- **Click-to-Jump, Navigation Back & Edit Undo:** Click any XML element, `id=` declaration (listing all referencing `<set>`s, `<pattern>`s, and rules with full-line `Line N ↵` links), range dash, or referenced `<char>` / `<set>` / `<pattern>` `id` (showing explicit subtracted characters on child `<set>` overrides and highlighting in-viewport definitions directly in the gutter; while editing inside focused XML, use `Alt`/`⌘`+Click to inspect without disturbing caret placement) to inspect declarations and resolved character sets. Use `← Back` (`Alt+←`) to return from jumps and `Undo` (`⌘Z` / `Ctrl+Z`) to undo XML edits, or press `?` for all shortcuts.
- **Operational Profile Comparison & Diff Filtering:** Compare rulesets side by side across `validation`, `visual`, `reading`, `matching`, and `skeleton`, with diverging rows clearly highlighted (`Diff` badge), bubbled to the top, filterable via the `Diffs only (N)` toggle, and searchable by glyph, hex (`क` `[0915]`), or Unicode character names (`KA ZWJ`).
- **Interactive Rule Traces & Two-Level Click Inspector:** Click any result cell for a step-by-step trace that opens full-height in the `Rulesets` sidebar on rule click (with `← Rulesets` and `↓ Row #N` return controls), and click any `<set>` character chip, native-script text, or named character (`BBA`, `INVERTED_CANDRABINDU`) to open the `Displayed as:` modal with hex code points, character names, and Google Fonts specimens (top 8 fonts plus expandable full list) deep-linked with `?specimen.preview.text=...&preview.script=...`. A name or code point written as part of a sequence in a comment or `DoNotEmit` entry (`[KA VIRAMA ZWJ SSA]`) highlights and opens the whole sequence, which `Copy` in the modal puts on the clipboard.

## Running Locally

Serve this directory over any static HTTP server so `fetch()` can load `rulesets/` and `testdata/`:

```bash
python3 -m http.server 8792
```

Then open `http://localhost:8792/` in a browser.

## Running Tests

Requires Node.js 24+ (ICU 78+ / Unicode 17.0):

```bash
node orthography_test.js
for f in src/*_test.js src/backends/*_test.js; do node "$f"; done
```

## Node.js API Example

```javascript
const fs = require('fs');
const Orthography = require('./orthography.js');

const und = Orthography.parseOrthography(
    fs.readFileSync('rulesets/und_Deva.CLDR.xml', 'utf8'));
const hi = Orthography.parseOrthography(
    fs.readFileSync('rulesets/hi_Deva.CLDR.xml', 'utf8'));
const {ruleset} = Orthography.compile([und, hi], {
  includeDoNotEmit: true,
  locale: 'hi_Deva',
});

console.log(Orthography.checkWellFormed(ruleset, 'कार्त्स्न्य').valid);
// -> false (rejected by <reject match="excess_cluster_viramas"/> in hi_Deva)

console.log(Orthography.normalize(ruleset, 'प्‍रख्‍ा', 'visual').output);
// -> 'प्‍रख'
```

### Runtime Requirements and Licensing

- **Host Unicode runtime:** `src/data/` embeds Unicode 17.0 character names (`UCD_NAME_BLOB`), Unicode 17.0 `sc`/`gc`/`jt` property tables (`UCD_SCRIPT_BLOBS`, `UCD_GC_BLOBS`, `UCD_JT_BLOBS` in `src/data/ucd_props.js`), UCD `DoNotEmit.txt` tables (`DNE_RAW`), and CLDR `likelySubtags.xml` language/script mappings (`LIKELY_SCRIPT_BY_LANG` and `LIKELY_SCRIPT_BY_LANG_REGION` in `src/data/ucd_names.js` and `src/data/donotemit_data.js`), while deriving canonical decomposition/CCC/composition tables for Pynini lowering at runtime via `String.prototype.normalize` and delegating canonical `String.prototype.normalize('NFC')` to the host JavaScript engine (for example, Node 24.13.1+ or Chromium 142+ with ICU 78+ / Unicode 17.0 tables). Interactive test strings in `app.js` are capped at `4,096` code points so adversarial combining-mark runs stay responsive under platform `NFC`.
- **License attribution:** All demo source files, rulesets, and embedded Unicode Character Database / CLDR tables are licensed under the Unicode License v3 (`Unicode-3.0`, see [LICENSE](../LICENSE) and https://www.unicode.org/license.txt). Specimen fonts in the browser UI are loaded on demand from `https://fonts.googleapis.com`.
- **AI-assisted development:** The `demo/` source code, unit tests, and documentation were developed with generative AI coding assistance (Gemini), reviewed, tested, and verified by Google contributors.

### Pipeline Composition and Idempotence

- **Post-block `DoNotEmit.txt` closure (§5):** When composed with UCD `DoNotEmit.txt`, normalization profiles run `DoNotEmit.txt` upstream before `<visual>` and re-apply `DoNotEmit.txt` immediately after each non-empty normalization block (always followed by `NFC`). Any `<replace>` rule that deletes an intervening invisible character inside a `DoNotEmit.txt` sequence (for example, Marathi `अ + ZWJ + ◌ॅ → अॅ → ॲ` `[U+0905 U+200D U+0945 → U+0972]` or `अ + ZWJ + ◌ा → अा → आ` `[U+0905 U+200D U+093E → U+0906]`) folds in one run so applying the pipeline again changes nothing (`T(T(S)) == T(S)`), preserving compositional equivalence (`reading(S) = Reading(visual(S))`, `matching(S) = Matching(reading(S))`, `skeleton(S) = Skeleton(visual(S))`) across JavaScript, ICU 78, and Pynini FSTs.
