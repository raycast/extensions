# Text Power Tools Changelog

## [Unreleased]

### Delivery safety & recovery

- **Empty-paste guard & Slugify Unicode fallback (`X24`)**: Direct `no-view` `Slugify` reads input once and, when Latin output is empty for meaningful input, computes a single Unicode suggestion (`alphabet: "unicode"`, preserving line endings, not recorded as a second run) and prompts via `confirmAlert` (`چسباندن نسخهٔ یونیکد` / `لغو`). `deliverResult` now gates paste operations (including cut's delayed clipboard copy and `RecentOutputsView` paste, excluding `copy`, `copyOnly`, and `sideEffectOnly`) with `confirmPasteIfEmpty`, separating `delivered` and `cancelled` results across `DirectCommand` and `RegexTesterView`.
- **Delivery recovery status (`B40`)**: `evaluateOutputHistoryEntry` and `recordOutputHistoryEntrySafe` report real persistence outcomes in the delivery toast/HUD (`Saved input & output`, `Saved output only`, `Saved output only (input too large)`, `Not saved (private)`, `Not saved (history disabled)`, `Not saved (output too large)`, `Not saved (storage error)`, `Not saved (privacy check failed)`), enforcing the 51,200 UTF-8 byte (50 KiB) per-field cap without re-delivering on post-delivery errors. Re-displayed results without `history` never promise saving.
- **Pre-count filter & extract history clearing (`A31`)**: `clearHistory` validates `scope` (`both` / `filter` / `extract`) and `olderThanDays` (`>= 0`), snapshots 1 filter + 2 extract keys at a single timestamp, shows per-category counts, total, and time scope (without history text) before confirmation, recounts and re-confirms on concurrent edits (up to 3 attempts), leaves storage untouched on cancel or zero count, and reports partial failures as warnings. Output history and unrelated keys remain untouched.

### Data fidelity, pipelines & diff

- **Lossless JSON formatting & duplicate-key confirmation (`B43`)**: Unified manual `json` and auto-detected JSON under a strict RFC 8259 tokenizer/formatter (no `JSON.stringify` on full objects; rejects JSONC comments and trailing commas). Preserves raw tokens (`9007199254740993`, `3.00`, `1e400`, `-0`), numeric key order, escapes, and whitespace. Tracks duplicate decoded keys per object (including escaped forms such as `st\u0061tus`) with 1-based line/column warnings, sets `requiresManualConfirmation`, halts auto-delivery, repeat-last, direct-run, and pipeline continuation, and requires manual confirmation in `OptionListView` and `ResultView`.
- **Single-step undo for transferred pipelines (`B46`)**: Transferring a pipeline from `PipelineWorkbench` to the home browser creates one `{ previousText, previousStepCount }` undo entry preserving empty initial text and disabled steps until undone, clears `originInput`/diff on full undo, updates the undo title (`Undo Transferred Pipeline (N steps)`), never mutates saved definitions, and never re-runs random steps.
- **Zero-length regex advance near emoji (`B45`)**: Shared `advanceZeroLengthIndex` helper across `evaluateRegex` and `applyRegexReplacement`, added `v` flag support in `sanitizeFlags`, and added `gu (global, unicode)` to `RegexTesterView`. Advances by full code point under `u`/`v` and UTF-16 code unit otherwise, counting end-of-string zero-length matches at most once.
- **Accurate middle-section unified diff (`B44`)**: `formatUnifiedDiff` strips common prefix/suffix, handles pure inserts/deletes without DP allocation, and applies the `MAX_LCS_CELLS = 2_000_000` cap only to the middle section. Surfaces `approximate` / `approximateDiff` metadata and displays `(approximate)` beside change counts in `ResultView`, `CommandBrowser`, and `RecentOutputsView` without polluting copyable diff output.

### New tool options (`inline: false`, backward-compatible defaults)

- **Spread Paste (`A81`)**: Added `strictLineMatch` (default `"no"`). Compares target lines vs clipboard lines after CRLF→LF normalization, single trailing newline strip, and source-only `skipEmpty`. Adds a mismatch preview report showing matched pairs and `(unmatched)` lines; when `"yes"`, throws on mismatch in either direction (even in `repeat` mode) to block delivery and pipeline continuation.
- **Lines to Code List / SQL IN (`A52`)**: Replaced hardcoded flags with independent `trimItems` and `skipEmpty` options (both default `"yes"`; missing legacy params default to `true`), preserving trim → filter empty → chunk order.
- **Sort Lines (`A05`)**: Added `headerLines` (default `"0"`) with strict non-negative integer validation (rejects negative/decimal values). Splits header lines once from document start before `all` vs `paragraphs` branching and leaves input unchanged when `headerLines >= lines.length`.
- **Unicode Normalize (`A21`)**: Added `normalizePersian` (default `"no"`). Applies the selected Unicode form first, then maps only `ي` (`U+064A`) → `ی` (`U+06CC`) and `ك` (`U+0643`) → `ک` (`U+06A9`) using one shared rule for output and `changedOnly` reports while preserving ZWNJ, emoji, newlines, and other Arabic letters.

### Expanded tool capabilities (Waves A & A2 — all new secondary params `inline: false`)

- **Count, Sort & Reverse**:
  - `Count & Stats`: added `readingWpm` (default `"200"`, `A01`) and `sequenceGaps` mode (`B16`, BigInt compact missing ranges + separate duplicates).
  - `Deduplicate Lines`: added `keyColumns` and `delimiter` (`A02`, composite keys honoring `retain: "first" | "last"`).
  - `Sort Lines at Column`: added multi-level `sortKeys` and `delimiter` (`A06`).
  - `Sort Words in Lines`: added `lastChar` (grapheme-safe) and `shuffle` modes (`SORT-WORDS-EXTRA`).
  - `Reverse Lines`: added `fixedHeaderLines` and `fixedFooterLines` (defaults `"0"`, `A09`).
- **Case & Sanitize**:
  - `Change Case`: added `kebabUpperCase` (`KEBAB-UPPER-CASE`), `preserveAcronyms` (default `"no"`), and `acronyms` dictionary (`A11`).
  - `Slugify`: added `maxLength` (default `"0"`, boundary-safe cut) and sticky `alphabet="unicode"` support in direct `no-view` execution (`A13`).
  - `Separate Words`: added `compoundWords` dictionary keeping tokens like `OAuth2`/`GraphQL` intact (`A14`).
  - `Repeat Text`: added `repeatEachLine` (default `"no"`, `A16`).
  - `Trim Lines`: added `maxStart` and `maxEnd` (defaults `"0"`, `A18`).
  - `Clean Whitespace & Newlines`: added `preserveMarkdown` (default `"no"`, preserving fenced code blocks and 2-space hard line breaks, `A19`).
  - `Sanitize Text`: added `invisible` mode with `removeZwsp` (`"no"`), `removeBom` (`"no"`), `preserveZwnj` (`"yes"`), and `preserveEmojiZwj` (`"yes"`) (`A20`).
  - `Truncate Lines`: added `lengthUnit` (`"chars" | "bytes"`, default `"chars"`, grapheme/emoji-safe UTF-8 byte truncation, `A22`).
  - `Redact / Obfuscate`: added `redactFields` mode and `redactFieldNames` for lossless JSON, YAML, and inline KV redaction (`A23`).
  - `Find & Replace`: added Unicode & Persian/ZWNJ-aware `wholeWord` (default `"no"`, `A24`) and spec-compliant regex replacement stats.
  - `Multi-Step Find & Replace`: added per-rule `result.report` showing match count, changed count, and `(no-op)` flags (`A83`).
- **Extract & Filter**:
  - `Extract Info (Regex)`: added `namedGroupsFormat` (`"off" | "csv" | "tsv" | "markdown"`, default `"off"`, `A25`).
  - `Extract Patterns`: added `colors` pattern (hex3/4/6/8 + `rgb`/`rgba`/`hsl`/`hsla`, `A26`).
  - `Parse Logs`: added `stackTrace` mode (JS/Node, Python, Go, Java/Kotlin, Dart) with `excludeLibraries` (default `"no"`, `B10`).
  - `Filter Lines Include`: added multiline `extraPatterns` and `matchLogic` (`"all" | "any"`, default `"all"`, `A29`).
- **Format, CSV & Split**:
  - `Format as Table`: added `transpose` (default `"no"`) and `raggedPolicy` (`"pad" | "error"`, default `"pad"`, `A47`).
  - `Toggle Quotes / Brackets`: added `customPair` mode with `customOpen` / `customClose` (`A48`).
  - `Affix / Wrap Lines`: added `skipEmptyLines` (default `"no"`, `A50`).
  - `Split Lines`: added `byRegex` mode with `keepDelimiter` (default `"no"`, Unicode zero-length advance, `A54`) and `boundedChunks` mode with `chunkUnit` (`"chars" | "bytes"`, default `"chars"`, keeping fenced code blocks atomic, `B24`).
  - `CSV Column Tools`: added `fillDown` with `groupColumn` (`B15`), `fillEmpty` with `fillText` (`CSV-FILL-CUSTOM`), and `audit` table validation mode (`N04`).
- **Convert, JSON, Markdown, Encode & Hash**:
  - `JSON Power Tools`: added lossless `arrayToJsonl`/`jsonlToArray` with `onError` (`"stop" | "skip"`, `A43`), `renameKeys` with `targetCase`/`maxDepth`/wildcard `renameRules` & collision detection (`B09`, `B09-PATTERN`), `extractKeys` with `keySeparator` (`JSON-FLAT-KEYS`), and `explodeArray` with `emptyArrayPolicy`/`outputFormat` (`B14`).
  - `Markdown Tools`: added `codeLanguage` and `stripFences` (default `"no"`, `A44`).
  - `Convert Data Types`: added global/per-column `customNullValues` preserving numeric `0` (`A45`).
  - `Convert Number Base`: added `minWidth` (default `"0"`, `A32`).
  - `Adjust Numbers`: added `minValue`/`maxValue` bounds (`A33`) and safe recursive-descent `calculate` mode (no `eval`/`Function`) with `calcScope` (`"whole" | "eachLine"`) and `appendResult` (`"no" | "yes"`, `CALC-ARITH`).
  - `Convert Color Format`: added `cssUnits` mode (`px`/`em`/`rem`/`pt`) with `cssTargetUnit` (default `"rem"`), `rootFontSize` (`"16"`), and `parentFontSize` (`"16"`, `CSS-UNITS`).
  - `Convert Line Endings`: added pre-conversion `LF`/`CRLF`/`CR` count report (`A39`).
  - `Convert Character Encoding`: added `bomMode` (`"keep" | "add" | "strip"`, default `"keep"`, `A40`).
  - `Humanize`: added `fixedByteUnit` (default `"auto"`, `A41`), `convertBytes` with `fromByteUnit`/`toByteUnit` (`BYTE-CONV`), and `cronNextRuns` with `referenceDate`/`timezone`/`runCount` (default `"5"`, preview-only, `B17`).
  - `Base64`: added `alphabet` (`"standard" | "base64url"`), `padding` (`"yes" | "no"`, `A56`), and `imageToDataUri` mode for local images (`IMG-URI`).
  - `URL Encode / Decode`: added `preserveEncoded` (default `"no"`, `A57`).
  - `Escape / Unescape Quotes`: added `preserveExistingEscapes` (default `"no"`, `A61`).
  - `Hash Text`: added streaming `file` mode (`FILE-HASH`) and ephemeral `expectedHash` (`persist: false`, `A63`; also added to `NON_PERSISTABLE_PARAM_NAMES` in `stickyParams.ts`).
- **Generators & Faker**:
  - `Insert Line Numbers`: added `formatTemplate` (`{n}`, `A66`) and `remove` style (`RM-LINENUM`).
  - `Insert Number Sequence`: added `endValue` (`A67`).
  - `Random Number`: added `decimals` with exact `BigInt` scaling (`A71`).
  - `Random String`: added `customAlphabet` (`A72`) and `password` preset guaranteeing lower/upper/digit/symbol (`G-EXTRA-PASSWORD`).
  - `Generate Random from List`: added `uniqueMode` (`"none" | "uniqueRow" | "uniqueValue"`, `A73`).
  - `Generate Fake Internet Data`: added `macAddress`, `mimeType`, `fileExtension`, `semver` (`G-EXTRA`).
  - `Generate Fake Things & Text`: added `exactWordCount` (`A78`), `colorCmyk`, `isbn` (ISBN-13 check digit), `imei` (15-digit Luhn), and `company` (`G-EXTRA`).

### UX, history, previews, shortcuts & benchmark (Waves B1 & B2)

- **Unified Home search & organization (`X01`, `X03`, `X04`, `X05`, `X08`, `X09`, `X10`, `X13`, `X18`)**: Deduplicated search results with unique item IDs and preserved selection/query; Home search includes **Saved Presets** and **Saved Pipelines**; pin reordering (`Move Pin Up` / `Move Pin Down`) with 1-based badges and `⌘⌥1..5` / `Ctrl+Alt+1..5`; saved-only filter (`⌘⇧B` / `Ctrl+Shift+B`); Grid/List layout toggle (`⌘⇧V` / `Ctrl+Shift+V`); static Grid samples (zero live execution); detection reasons on suggestions; cached `getInputStats` in navigation title.
- **Contextual help, status badges & setting comparison (`X12`, `X17`, `B32`)**: Added `ShortcutHelpView` (`⌘⇧/` / `Ctrl+Shift+/`) in Home, Result View, Option List, and Pipeline Workbench; non-color-only `STATUS_INDICATORS` text + icon badges; side-by-side **Compare Two Settings** view in `OptionListView` (never mutates defaults, sticky params, usage, or history).
- **Preview coverage, inline diff, BiDi safety & output estimates (`X14`, `X15`, `X16`, `B48`, `X19`)**: Line/char coverage labels, `Inline Change` highlights for short transforms, clean prose/code separation with zero BiDi controls in copyable output, large-output size estimates/warnings (`outputEstimate.ts`), and single- vs dual-input clipboard read policy (`inputSource.ts`).
- **History & Text Slots (`B37`, `B38`, `B39`, `B41`, `B42`)**: Full-text history search (`All` / `Output Only` / `Input Only`) with snippets; `Repeat on Current Input`; `Select for Comparison` (`HistoryCompareView` with `Swap Sides`); configurable retention policy up to 1,000 items with delete-count preview; in-session **Undo Last Slot Change**.
- **Deterministic benchmark (`X23`)**: Updated `scripts/benchmark.cjs` covering `short`, `persian-emoji`, `long-10k`, `structured-json`, and `structured-csv` with median ms, p95 ms, and heap Δ KB.

## [Initial Version] - {PR_MERGE_DATE}

- 84 orthogonal text manipulation commands across 13 category browsers plus `index`, `pipelines`, and `recent-outputs` (100 total entry points: 96 `view` entries — 80 flat view commands, 13 category browsers, `index`, `pipelines`, and `recent-outputs` — plus 4 instant `no-view` commands: Reverse Lines, Shuffle Lines, Slugify, Reverse Text).

### Phase 1 — Delivery correctness & privacy

- Separated computation from delivery: output history records only after a successful copy/paste; previews, diffs, sample inputs, failed deliveries, and intermediate pipeline steps never commit history.
- Generator previews stay stable until the input, option, or regenerate action changes; the exact displayed full result is delivered.
- Sensitive tools (`JWT`, `Random String`, `Redact/Obfuscate`) and user-private commands are excluded from history; any chain containing a sensitive step is private even if that step is disabled.
- `persist: false` parameters (JWT secret, slot content, compare second input, case occurrences, prettify auto-detect) are stripped from sticky params, presets, last-operation records, and saved pipelines; old saved values are sanitized on read.
- Storage reads now refuse to overwrite corrupt JSON with empty defaults (corrupt data is preserved and reported).

### Phase 2 — Speed & memory

- Selected option/pipeline previews compute lazily; intermediate pipeline outputs are retained only for detail views.
- Preview labels distinguish sample input, partial input/output previews, and full results; large JSON previews report the truncation limit instead of an invalid-JSON error.
- Added `npm run benchmark` and [docs/benchmark-report.md](docs/benchmark-report.md) covering short text, 10,000 lines, valid/invalid JSON >2,000 chars, emoji/RTL text, 5- vs 50-step chains, 30 iterations (cold, median, p95, peak memory), and 20 rapid switches.

### Phase 3 — Layout & appearance

- Shared command ordering for grid/list, actual input-source labels in Browser, Option List, Result View, Pipeline Workbench, Case Converter, and Regex Tester, local suggestions for JSON/URL/hex/rgb/hsl colors/ISO dates/Unix timestamps/multiline text, and duplicate-free search results.
- Search results show pin (`★`) and recent-use (`🕘`) badges; List/Grid track selection by command ID so refreshes keep the selected tool in place.
- Fixed truncated preview labels, added explicit suspicious-position context and homoglyph labels, and kept inspect-suspicious actions available in Result View.

### Phase 4 — Shortcuts & keyboard behavior

- Centralized macOS/Windows shortcut definitions and action availability in `src/components/shortcuts.ts` (preview `⌘↩` / `Ctrl+Enter`, paste `⌘⇧↩` / `Ctrl+Shift+Enter`, copy, diff, pin, history, repeat, use-as-input, reset, regenerate/replace, undo chain, syntax highlight, pipeline edit/duplicate).
- Quick paste stays unavailable when signing keys or required parameters are missing and for copy-only/copy-target operations; the Pipelines workbench hides paste when a signing key is required.

### Phase 5 — 78 existing tool upgrades

- Added/upgraded all 78 tools with new options, including count/dedupe/sampling, sort/JSON priority/depth, case exceptions/selective occurrences/unicode slugify, whitespace max blank lines, sanitize allowed controls, Unicode normalization reports, redact consistent labels, filter context/block exclusion, number/date/color/indentation/line-ending/encoding modes, format/join/content templates, encode/hash/JWT/URL options, generator ID prefixes/exclusions/coercion, and text slots.
- Bug fixes: max blank lines counts blank lines correctly; Adjust Numbers occurrence resets per line; Clear Filter History and Filter Lines (Exclude) open the parameter form instead of running destructively without an explicit choice; manual Prettify language no longer gets overridden by persisted auto-detect; Compare Texts & Lists blocks accidental clipboard self-comparison (including direct invocation and clipboard input source); URL & Query Dissector handles query-only inputs; multiline params render as `Form.TextArea`; Convert Color renders light/dark swatches; Convert Case TagPicker preselects all matches; Unicode Normalize `changedOnly` keeps normalized output and shows a pre-apply report.

### Phase 6–8 — Compare, data & automation

- Added **Compare Texts & Lists**, **Multi-Step Find & Replace**, **Apply Variable Template**, **CSV Column Tools**, **Parse Logs (JSONL / KV)**, and **Convert Data Types**.
- Upgraded tools: JSON Path extraction (`jsonTransform`), RFC-4180 CSV column tools, SQL IN chunking, timezone & Persian/Jalali dates, color alpha & light/dark contrast preview, suspicious character context/position jumper, multi-sample regex test cases, scoped/age-based history clearing, and slot append mode with separator.
- Workflow & privacy: Named tool presets with duplicate-name overwrite confirmation (save, load, rename, duplicate, delete), **Repeat Last Operation** exposed from both the main browser and the separate Recent Outputs view (without inheriting browser chain state; Raycast's hard 100-command manifest cap prevents a 101st top-level command), slot names and relative timestamps, pipeline step enable/disable toggles (including temporary overrides on built-in presets), **Run Up to This Step** on built-in and custom pipelines using the workbench's active input source, partial history recording only steps 1..N, explicit `Full Result` / `Sample` / `Source` / `Truncated Matches` labels, and consistent preview/paste shortcuts.

### Tests, limitations & open items

- Automated: `npm run typecheck`, `npm test` (369 tests, 75 suites), `npx eslint src`, `npm run sync-manifest`, `npm run lint` (one existing advisory title-case warning for `Lines to Code List / SQL IN`), and `npm run build` pass. New coverage includes all 16 Count/Sort/Change Case tools' Phase 5 options, instant `no-view` parameter isolation, Generate IDs/prefix/separator, Random String exclusions, JSON >2,000-char preview limits, Repeat Last Operation, corrupt storage preservation, compare source safety, and grouped `CommandBrowser` sections.
- Manual real-Raycast verification on macOS and Windows (shortcut interactions, light/dark theme, Persian/RTL alongside numbers, file paths, multi-line code, sample images) is tracked in [docs/manual-verification.md](docs/manual-verification.md); items requiring an interactive Raycast host remain open until run there.
- `ray lint` / `ray build` require the Raycast CLI configuration in `~/.config/raycast`; if unavailable in a sandbox, run them in an authorized environment.
