# CLDR Orthographic Sequences Working Group

This repository hosts exploratory work for the [Unicode CLDR Orthographic Sequences Working Group](https://cldr.unicode.org/cldr-tc/orthographic-sequences-wg), including draft schema prototypes, sample rule sets, test suites, and interactive tooling.

> **Important Notice — Non-Normative Exploratory Repository:**
> Nothing in this repository is a normative Unicode specification or standard. All schemas, rule sets, and prototype tools here are work-in-progress exploratory materials for Working Group discussion and testing. Any resulting normative specifications or data are developed and published through the official Unicode Technical Committee (UTC) and CLDR Technical Committee (CLDR-TC) processes (for example, LDML / [UTS #35](https://unicode.org/reports/tr35/) in [unicode-org/cldr](https://github.com/unicode-org/cldr)).

New to the project? Start with the one-page [Project Overview](OVERVIEW.md) for background on why contextual orthographic validation and normalization matter for ML/NLP training corpora, search, input methods, and security.

## About the Working Group

- **Homepage & Charter:** https://cldr.unicode.org/cldr-tc/orthographic-sequences-wg
- **Mailing List:** `orthographic-sequences@unicode.org`
- **Scope:** Exploring declarative, machine-readable orthographic sequence specifications and contextual normalization rules (validation, visual normalization, reading normalization, matching, and identifier skeletons), starting with Indic scripts and expanding to other complex scripts.

## Interactive Proposal Demo

The [demo/](demo/README.md) directory contains a zero-build browser and Node.js workbench for authoring, validating, proving, and compiling candidate `<orthography>` XML rulesets (to ICU Transliterator, Pynini FST, and RFC 7940 LGR) and comparing CLDR proposals side by side against reference systems.

### Run Locally

No build step or third-party packages are required. Serve `demo/` over any local static HTTP server so browser `fetch()` can load `rulesets/` and `testdata/`:

```bash
cd demo && python3 -m http.server 8792
```

Then open `http://localhost:8792/` in a browser.

### Live Demo & Previews

- **GitHub Pages (`main`):** https://unicode-org.github.io/orthographic-sequences/ (deployed automatically from `demo/` via [.github/workflows/pages.yml](.github/workflows/pages.yml)).
- **Cloudflare Workers (per-PR & `main` previews):** [wrangler.jsonc](wrangler.jsonc) configures Cloudflare Workers static assets to serve `demo/` directly for automatic `main` and per-PR preview deployments once connected to Unicode's Cloudflare Workers account.

### Run Tests

Requires Node.js 24+ (ICU 78+ / Unicode 17.0):

```bash
node demo/orthography_test.js
for f in demo/src/*_test.js demo/src/backends/*_test.js; do node "$f"; done
```

## Repository Layout

```text
orthographic-sequences/
├── OVERVIEW.md                  # One-page project overview (ML/NLP, search, security)
├── README.md                    # Repository guide, demo quickstart, and contribution workflow
├── LICENSE                      # Unicode License v3
├── wrangler.jsonc               # Cloudflare Workers static assets config serving demo/
├── .github/workflows/ci.yml     # Automated Node.js 24 test suite on push and pull requests
├── .github/workflows/pages.yml  # GitHub Pages deployment of demo/ from main
└── demo/                        # Zero-build browser & Node.js proposal demo
    ├── README.md                # Demo architecture, bundled rulesets, and Node.js API guide
    ├── index.html               # Interactive workbench UI
    ├── app.js, style.css        # Editor, click-to-inspect popups, traces, diff table, permalinks
    ├── orthography.js           # CommonJS facade re-exporting src/index.js
    ├── orthography_test.js      # End-to-end integration test suite
    ├── src/                     # Layered ES module engine (ast, compiler, nfa, provers, backends/)
    ├── rulesets/                # 11 bundled <locale>.<source>.xml rulesets + index.json manifest
    └── testdata/
        └── test_strings.json    # 218 curated Devanagari diagnostic test strings
```

## Contributing & Proposing Rules

We welcome alternative schema proposals, parallel ruleset files for new scripts or languages, engine prototypes, and curated test suites:

- **GitHub Pull Requests:** Open an issue or pull request on [unicode-org/orthographic-sequences](https://github.com/unicode-org/orthographic-sequences) (a Unicode CLA is required; see [CONTRIBUTING.md](https://github.com/unicode-org/.github/blob/main/.github/CONTRIBUTING.md)).
- **Proposing parallel rulesets:** Add `demo/rulesets/<locale>.<source>.xml` (for example, `hi_Deva.MyProposal.xml` or `und_Tibt.CLDR.xml`) and register it in `demo/rulesets/index.json`. You can also test custom rules or string sets locally in the browser via `Load Rules ▾` or `Load Strings ▾` and share snapshots via `Permalink`.
- **Mailing List:** Discussion and proposals sent to `orthographic-sequences@unicode.org` are equally welcome and will be reviewed in biweekly Working Group meetings.

## AI-Assisted Contributions

Parts of the prototype code, tooling, and test harnesses in this repository may be developed with AI assistance. Contributors using AI coding tools must clearly disclose AI-assisted or AI-generated changes in their pull requests and validate all generated output before submission.

## Copyright & Licenses

Copyright © 2026 Unicode, Inc. Unicode and the Unicode Logo are registered trademarks of Unicode, Inc. in the United States and other countries.

The project is released under [LICENSE](LICENSE).

To contribute to a Unicode Consortium repository, a Contributor License Agreement (CLA) is required. See [CONTRIBUTING.md](https://github.com/unicode-org/.github/blob/main/.github/CONTRIBUTING.md) for more information.
