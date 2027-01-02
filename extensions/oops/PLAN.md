# Oops: plan

Fix text typed in the wrong keyboard layout (`sghl ucdcl` → `سلام عزیزم`), copy it and switch the keyboard.
Personal Raycast extension for now: run with `npm run dev`, no store publishing.

Each phase works on its own and ends with one commit pushed to `main`.

## Phase 0: draft (done)

- Swift helper (`assets/layout-helper.swift`, compiled on first run) that lists, reads and switches keyboard layouts.
- Two-layout conversion, copy to clipboard, switch the input source.

## Phase 1: rename and run it for real (done)

- Rename the manifest to Oops (`name: oops`, title "Oops") and the command to "Fix It".
- Run in Raycast and fix what breaks: helper compile on first run, reading the selection in different apps, switching the input source.
- **Done when** `sghl ucdcl` → `سلام عزیزم` is copied and the keyboard switches to Persian, and the reverse works.

## Phase 2: any number of layouts, picked automatically (done)

- Detect the source among all enabled layouts: a layout scores first by how many of the text's characters it can
  type at all, then by characters only it can type (Persian ی/ک versus Arabic). Ties go to the active layout.
- Choosing the target with 3 or more layouts:
  - **Remember last target**: the target last used for each source layout is stored (LocalStorage) and tried first.
    With exactly 2 layouts this is simply "the other one".
  - **Press again to cycle**: running Fix It again within 10 seconds on the same text (still selected, or the
    previous result on the clipboard) moves on to the next layout, wrapping around.
  - **Picker the first time**: when a source has no remembered target yet, open "Fix It As…" (Phase 3). Until
    then, the first layout in system order is used and cycling corrects it.
- Remove the two layout-ID preferences; add an "Excluded layouts" preference (names or IDs, comma-separated).
- **Dynamic subtitle**: after each run, Fix It calls `updateCommandMetadata({ subtitle })` so the root search shows
  the last conversion and direction, e.g. `sghl → سلام · ABC → Persian`. No background interval for now.
- Digits stay as typed (decided): `123` is never turned into `۱۲۳`, and digits do not count towards detection.
- Keys that type several code points (Hebrew Shift+A types `שׁ`, Arabic lam-alef `لا`, Lao, Indic layouts) convert as one unit. Known limit: `gh` typed on Arabic PC reads back as `b`, because B types the same `لا`.
- Edge cases: Persian half-space (ZWNJ) maps back to Shift+B (a capital B), punctuation, mixed text, a remembered layout that has
  since been disabled.
- **Tests for every language** (`npm test`, `node --test`):
  - `npm run fixtures` dumps the real key map of every keyboard layout installed on macOS (262) into
    `test/fixtures/layouts/`; re-run it after a macOS update.
  - Real words per language, both directions plus detection: Persian, Arabic, Russian, Ukrainian, Bulgarian,
    Hebrew, Greek.
  - Every installed layout: each key whose character is unambiguous round-trips ABC → layout → ABC.
  - Every non-Latin layout: detection tells it apart from ABC.
  - Known limits, by design: layouts with the same character on two keys (Hebrew ו, Arabic PC ذ) cannot convert
    back unambiguously; mostly-Latin layouts (Dvorak, Cherokee QWERTY) cannot be told apart from ABC by text alone.
- **Done when** tests, typecheck and lint pass, the subtitle updates after a run, and it still works in Raycast
  with 2 layouts.

## Phase 3: "Fix It as" picker (done)

- List command "Fix It as" (Raycast title case): same input as Fix It (Text argument, selection, clipboard).
- One row per enabled layout: the converted text as the title, the layout name as the subtitle; rows that would not
  change the text are hidden. Order: last-used target for this source, then recent targets, then the rest.
  The search box filters by layout name.
- Enter: close Raycast first (so macOS applies the layout to your app, not Raycast), then copy, switch, remember as
  the target for this source. ⌘C: copy only. ⌘T "Typed in…": override the detected source layout when detection
  guessed wrong. The correction is remembered as a tie-breaker: when both layouts fit the text equally well, Fix It
  picks the corrected one. Text that only one layout can type is never redirected. Picking the detected layout again
  clears the correction.
- Fix It opens the picker, passing the text and the source it detected, when it does not know the target yet: no
  remembered target for the source, at least two layouts would change the text, and not cycling.
- Known limit: a conversion made in the picker does not update Fix It's subtitle (Raycast only lets a command update
  its own subtitle).
- **Done when** a target picked in the list is used by Fix It next time.

## Phase 4: polish (done)

- **Fix It Settings** command: Raycast does not let extensions assign hotkeys, so it opens the Oops page in Raycast
  Settings (`openExtensionPreferences`) and a HUD says which field to click.
- Clear error messages: the Swift helper writes messages meant for people (layout not enabled, macOS refused to
  switch, keys unreadable) and `src/helper.ts` shows them instead of Node's "Command failed" output.
- Remove the Excluded Layouts preference: Oops uses every keyboard layout enabled in macOS, so there is nothing to
  configure beyond the hotkey.
- README: setup, hotkey, commands, how it works, known limits, development.
- Logo: `media/logo.svg` in the README, rendered to the 512×512 `assets/extension-icon.png` for Raycast.
- **Done when** the README matches the extension, Fix It Settings opens the settings page, and tests, typecheck,
  lint and build pass.

## Phase 5: ready for the Raycast Store

- Move the keyboard code to Raycast's Swift support: `swift/` package with `@raycast func`s, compiled by
  `ray build` and imported as `swift:../swift`. Users no longer need Xcode Command Line Tools. The old CLI stays in
  `scripts/` only to dump test fixtures.
- Store files: `CHANGELOG.md`, categories and keywords, `ray build -e dist`, `npm run publish`.
- README written for Store users (install, hotkey, commands, limits); development notes at the end.
- Needed from the owner: Raycast username as `author`, a Raycast login (`npx ray login`), and screenshots in
  `metadata/` (2000×1250 PNG, taken with Raycast's Window Capture).
- **Done when** build, lint, typecheck and tests pass, Oops works in Raycast after the Swift move, and
  `npm run publish` opens the Store pull request.

## Later

- Conversion history.
- Subtitle with a background `interval` showing the current layout live.
- Menu-bar layout indicator.
