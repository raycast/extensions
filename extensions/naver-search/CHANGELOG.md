# Naver Search Changelog

## [Windows Support & Dictionary UX Improvements] - {PR_MERGE_DATE}

* Added Windows support alongside macOS (`platforms: ["macOS", "Windows"]`) and updated keyboard shortcuts for both platforms.
* Improved Naver Korean, Korean-English, and Sino-Korean (Hanja) Dictionary commands:
  * Added request throttling, cancellation, and disabled client-side filtering so cross-language queries are not hidden.
  * Grouped autocomplete suggestions into **Words** and **Related Expressions** sections.
  * Changed the default Enter action on dictionary results to open the Naver Dictionary page directly in the browser, with a new **Dictionary Primary Action** preference to switch back to copying the word if preferred.
  * Added **Copy Meaning**, **Copy Word and Meaning**, **Copy URL**, and a toggleable detail panel (**Show Details** / **Hide Details**) to inspect long definitions.
  * Added direct web search fallback when no autocomplete results match, plus error state and retry support when a search fails.

## [Add Feature] - 2025-08-22

* Search Selected Word: Search for the selected word on the [Naver](https://naver.com).

## [Bugfix] - 2024-05-17

* Fix Search Korean-English Dictionary `Not Found` error: Update Naver dictionary API endpoint.

## [Add Features] - 2023-06-17

* Search Shopping Items: Search the shopping items in the [Naver Shopping](https://shopping.naver.com/)
* Search Korean-English Dictionary: Search the word in the [Naver Korean-English Dictionary](https://en.dict.naver.com/)
* Search Korean Dictionary: Search the word in the [Naver Korean Dictionary](https://dict.naver.com/kokodict/)
* Search Sino-Korean (Hanja) Dictionary: Search the word in the [Naver Sino-Korean (Hanja) Dictionary](https://dict.naver.com/cckodict/)

## [Initial Version] - 2023-03-09