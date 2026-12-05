# Naver Search Changelog

## [Windows Support & Dictionary UX Improvements] - {PR_MERGE_DATE}

- Added Windows support alongside macOS (`platforms: ["macOS", "Windows"]`) and migrated all keyboard shortcuts to cross-platform `Keyboard.Shortcut.Common` and explicit macOS/Windows bindings.
- Updated `@raycast/api`, `@raycast/eslint-config`, ESLint, Prettier, and TypeScript, and switched HTTP requests to Node's built-in `fetch` and `AbortController`.
- Improved Naver Korean, Korean-English, and Sino-Korean (Hanja) Dictionary commands:
  - Added `throttle` and `filtering={false}` with request cancellation so cross-language queries are not hidden by client-side filtering.
  - Grouped autocomplete suggestions into **Words** and **Related Expressions** sections (`st=11&r_lt=11`).
  - Changed the default Enter action on dictionary results to open the Naver Dictionary page directly in the browser, with a new **Dictionary Primary Action** preference to switch back to copying the word if preferred.
  - Added **Copy Meaning**, **Copy Word and Meaning**, **Copy URL**, and a toggleable detail panel (**Show Details** / **Hide Details**) to inspect long definitions without extra network calls.
  - Added direct web search fallback when no autocomplete results match, plus improved error toast and loading-state handling.

## [Add Feature] - 2025-08-22

- Search Selected Word: Search for the selected word on the [Naver](https://naver.com).

## [Bugfix] - 2024-05-17

- Fix Search Korean-English Dictionary `Not Found` error: Update Naver dictionary API endpoint.

## [Add Features] - 2023-06-17

- Search Shopping Items: Search the shopping items in the [Naver Shopping](https://shopping.naver.com/)
- Search Korean-English Dictionary: Search the word in the [Naver Korean-English Dictionary](https://en.dict.naver.com/)
- Search Korean Dictionary: Search the word in the [Naver Korean Dictionary](https://dict.naver.com/kokodict/)
- Search Sino-Korean (Hanja) Dictionary: Search the word in the [Naver Sino-Korean (Hanja) Dictionary](https://dict.naver.com/cckodict/)

## [Initial Version] - 2023-03-09
