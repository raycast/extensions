# Google Translate Changelog

## [Fix Text-To-Speech on Windows] - {PR_MERGE_DATE}

- Fixed Play Text-To-Speech crashing on Windows (`spawn afplay ENOENT`) by playing downloaded audio natively via Windows MCI instead of macOS-only `afplay`
- Used unique temporary files per playback, cancelled previous playback on rapid retriggers, forwarded the HTTP proxy preference to TTS requests, and surfaced playback errors in a toast

## [Faster translations] - 2026-11-05

- Each translation saves 3.02 MiB and 1,739 ms
- Pasted and selected text translates immediately

## [Refresh selected text on every Quick Translate invocation] - 2026-10-16

- Read the current selection in a no-view launcher and pass it to Quick Translate Results, so invoking the existing command again uses fresh text even when Raycast retained its previous view.

## [Fix translation with an HTTP proxy] - 2026-10-15

- Fixed translations failing with a constructor error when an HTTP proxy is configured

## [Added new screenshots] - 2026-10-13

## [Use the built-in fetch client] - 2026-09-16

- Switched translation and token requests to the platform's global `fetch`; `undici` (translation proxy) and `https-proxy-agent` (text-to-speech proxy) are now loaded lazily and only when an HTTP proxy is set

## [Fix translations failing with JSON parse error] - 2026-08-24

- Switched the Google Translate API client identifier from `gtx` to `dict-chrome-ex` to avoid Google's 429 HTML block page for non-browser clients

## [Update] - 2026-08-10

- Added a "Prioritize cross-language translations" preference to optionally move same-language results to the bottom

## [Feature] - 2026-06-18

- Added preferences for "Translate from" (source), "Primary Language" (target), and "Secondary Language" (fallback target)
- Added automatic swap to the secondary target language if the detected source language matches the primary target language
- Prioritized cross-language translations over same-language translations in both the Translate and Quick Translate screens

## [Security Maintenance] - 2026-05-21

- Updated the extension to address security advisories.

## [Add Keyboard Shortcuts] - 2026-05-13

- Added common Raycast keyboard shortcuts for language set management actions
- Added common Raycast keyboard shortcuts for copy actions
- Updated Raycast API and utils dependencies

## [Feature] - 2026-04-15

- Added pronunciation text to quick translate command

## [Cross Platform Shortcuts + Modernize] - 2025-12-24

- Make `Shortcut`s cross-platform
- Modernize to latest Raycast configuration with updated `React` (ref: [Issue #23410](https://github.com/raycast/extensions/issues/23410))
- Fix "Javanese" language code
- Add README.md

## [Feature] - 2025-10-02

- Added hotkey to switch between language sets quickly with `CMD+SHIFT+↑` and `CMD+SHIFT+↓`

## [Feature] - 2025-07-01

- Added instant translate commands for selected text translation
- Added "Instant Translate View" command to display translation in HUD
- Added "Instant Translate Copy" command to copy translation to clipboard
- Added "Instant Translate Paste" command to paste translation directly
- Implemented smart HUD duration that adjusts based on text length for better readability
- Added reusable base instant translate function for consistent translation logic

## [Feature] - 2025-06-25

- Show Auto-Detected language in Quick Translate

## [Feature] - 2025-06-24

- Auto-focus on Text input after changing source or target language
- Add shortcuts for quick focus on Source(`CMD + SHIFT + F`) and Target(`CMD + SHIFT + T`) language fields
- Use auto-detected language when switching languages
- Fix quick translate with Chinese auto detected language
- Fix translate compatibility with old Country Codes format for people who had Chinese saved for example and some more languages
- Fixed proxy for doubleWayTranslate
- Add proxy for TTS

## [Fix] - 2025-06-23

- Fix uppercase ISO language codes (fix Chinese and some other languages)

## [Maintenance] - 2025-06-19

- Remove country flags from languages
- Add all the languages from Google Translate website

## [Feature] - 2025-03-31

- Add ability to set proxy

## [Feature] - 2025-01-09

- Add ability to set multiple target languages to translate

## [Fix] - 2024-12-25

- Fixed a typo for Traditional Chinese

## [Fix] - 2024-07-05

- Keep language names consistent with `translate.google.com`

## [Feature] - 2024-05-09

- Added new shortcut for `Toggle Full Text` action - `CMD+F`

## [Default Action preference for translations] - 2024-04-29

- Add a preference to set the default action for the translations

## [Re-added previously removed contributor] - 2024-04-26

## [Fix] - 2024-03-08

- Return back `CMD+Enter` shortcut for `Toggle Full Text` action
- Moved text-to-speech action, to execute it only with `CMD+T` keyboard shortcut

## [Fix] - 2024-02-26

- Fixed issue when trying play text-to-speech continuously

## [Feature] - 2024-02-23

- Added new "Play Text-To-Speed" command

## [Enhancement] - 2024-01-26

- Added "Autofill Input" preference to allow users to disable the autofill selected text feature

## [Feature] - 2024-01-20

- Added new "Quick Translate" command

## [Enhancement] - 2023-11-15

- Added Copy Pronunciation keyboard shortcut

## [Enhancement] - 2023-08-31

- Added pronunciation for Translate and Translate Form

## [Fix] - 2023-08-16

- Fixed case when autodetect language name is not found in our supported languages list

## [Fix] - 2023-08-09

- Fixed auto language detect when detected language is not in the available list
- Added Latin

## [Fix] - 2023-06-21

- Supplementary change for zh-TW info to match Google Translate

## [Fix] - 2023-06-21

- Changed zh-TW info to match Google Translate

## [Fix] - 2023-06-15

- Fixed language code for Hebrew

## [Enhancement] - 2023-05-30

- Added ability to translate selected text

## [Enhancement] - 2023-05-22

- Added error handling
- Updated the Raycast libraries to the latest version.
- Translations are now identical to translate.google.com 🎉
- Ideally, there should be no more TooManyRequests errors now! 🚀

## [Enhancement] - 2023-02-10

- Add Languages Set manager to be able to configure multiple language presets and easy switch between them

## [Enhancements] - 2023-02-09

- Returned back LangTo -> LangFrom translation
- Improved auto-detect translation in Translate Form

## [Add auto-detect option] - 2023-02-07

Add auto-detect to the language option.

## [Add auto-detect language] - 2023-02-05

- Add auto-detect language to the `Translate` command.
- Update zh-TW title

## [Fix] - 2022-10-24

Fix query parameter encoding in `Action.OpenInBrowser` url

## [Fix] - 2022-09-01

🇹🇭 → 🇹🇷

## [Add action to open in browser] - 2022-07-15

Add a quick action to open the translation in Google Translate

## [Add details view] - 2022-07-07

Add details view so the full text of translations can be previewed

## [Fix] - 2022-06-15

Fix character encoding in `TextArea` on translate form

## [Fix] - 2022-03-25

Updated icon and name of zh-TW

## [Fix] - 2022-03-15

🇹🇭 → 🇹🇷

## [Fix] - 2021-12-30

zh-TW wrong flag

## [Fix] - 2021-12-22

Chinese Traditional flag → Mandarin with wrong flag

## [Fix] - 2021-11-02

Fixed wrong Turkish flag

## [Initial Version] - 2021-10-27

Add Google Translate extension
