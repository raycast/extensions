# WordReference Dictionary Translation Changelog

## [Preview Pane and Raycast AI] - {PR_MERGE_DATE}

- Show a translation preview beside the results and recent searches, toggled with ⌘Y
- Add a Translate Word AI tool, so you can ask Raycast AI for a translation with `@wordreference`
- Mention a word with `@wordreference` in the AI Chat composer to attach its full translation
- Upgrade to Raycast API 2.x

## [Fix Search State] - 2026-12-03

- Pressing Enter while a search is loading no longer opens the extension settings
- Starting a new search no longer shows the previous word's results for a moment, even when the new word starts with the same letters
- Show a "Searching" message instead of a "No Results" page while waiting for WordReference

## [Fix Translation Unavailable Error] - 2026-11-30

- Send the cookie WordReference's bot check expects, so translations load again instead of showing "Translation unavailable"
- Request WordReference over HTTP/1.1, so the command no longer crashes with "SocketError: other side closed" a few seconds after a translation loads

## [Fix Translations Not Loading] - 2026-10-09

- Send an extension user agent instead of a browser one, because WordReference's bot check now blocks requests that claim to be a browser
- Search after a short pause in typing instead of on every keystroke, so fast typing does not trigger the bot check
- Encode the search text, so words with `&`, `#` or `+` return results

## [Windows support and storage migration] - 2026-06-16

- Add Windows support
- Migrate preferences and recent searches from legacy LocalStorage

## [Faster startup and better ranking] - 2026-06-11

- Rank translation results based on word match
- Lazy-load translation parsing to speed up command startup
- Reduce duplicate storage reads on launch

## [Better error handling] - 2026-06-02

- Prevent crashes when WordReference rejects translation detail requests
- Show a clear translation error page with probable causes and recovery suggestions
- Classify common WordReference HTTP errors such as bot protection, rate limits, missing pages, and server issues

## [Selected text and command arguments] - 2023-09-19

- Add preference to automatically use the selected text in the search bar
- Add command arguments "Word" and "Language" for a faster search

## [Initial release] - 2023-08-11

- Initial version
- Quick and easy translation feature
- Multilanguage translation support for French, Spanish, Portuguese, Italian, German, Dutch, Swedish, Icelandic, Russian, Polish, Romanian, Czech, Greek, Turkish, Chinese, Japanese, Korean, and Arabic
- Recent searches
- Preferences to select translation language
