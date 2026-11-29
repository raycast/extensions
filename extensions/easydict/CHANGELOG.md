# `Easydict` Changelog

## [v3.7.0] - {PR_MERGE_DATE}

### ✨ New Features

- Added **Search Selected Text**, which reads the selection before Raycast opens and then starts a fresh search. Pressing its hotkey on a new selection replaces a search that is still open, where re-invoking **Search Word** only brings the previous search back. With nothing selected, it reopens the last search and restores any manually chosen target language (kept for 30 minutes; cleared when you clear the search bar, or with **Clear Query Cache** when caching is enabled).
  - Thanks to [@d3faulter](https://github.com/d3faulter)!
- In **Manage Providers**, built-in dictionary and translation providers can be enabled or disabled. Changes made there override the Extension Settings checkbox for queries (marked with `*`); toggling back to match Extension Settings or choosing **Follow Extension Settings** clears the override, while API keys and other options stay in Extension Settings.
  - Thanks to [@RUSRUSHB](https://github.com/RUSRUSHB)!

### 🐞 Bug Fixes

- Updated `@deeplx/core` to fix DeepLX Translate failures.
- Fixed Baidu Translate language codes for Slovak, Malay, Slovenian, Hindi, Khmer, and Lao, and stopped sending unsupported Mongolian queries to Baidu.

## [v3.6.0] - 2026-11-24

### ⚠️ Behavioral Changes

- Removed Tencent Cloud TMT translation and language detection. To translate with Tencent, add the **Tencent TokenHub** preset in **Manage Providers** and enter a separate TokenHub API key. The preset defaults to `hy-mt2-lite`. Previously saved Tencent translations remain available in **Favorite Words**.

### ✨ New Features

- Added **Wiktionary Dictionary**, a free dictionary that fills gaps such as English ↔ Danish. It shows available target-language translations for English words and labels English definitions when they serve as a fallback. Results can include IPA pronunciation, recorded audio, word forms, and usage examples. The setup screen now shows all three built-in dictionary switches. Wiktionary is off by default and can be enabled in the extension settings.
  - Thanks to [@d3faulter](https://github.com/d3faulter)!

## [v3.5.0] - 2026-10-02

### ✨ New Features

#### Windows OCR Screenshot Translation

- **OCR Translate** now works on Windows: drag-select a screen area, recognize the text locally with the built-in Windows OCR engine, and query it in Easydict. Install an OCR language pack in Windows Settings to recognize languages other than your Windows display language.
- Added the **Select OCR Language** command to pin an installed Windows OCR language; the default **Automatic (Windows profile)** uses the OCR languages from your Windows language settings.

Thanks to [@duckieeeduck](https://github.com/duckieeeduck) for the original Windows implementation ([raycast/extensions#30884](https://github.com/raycast/extensions/pull/30884))!

### 🐞 Bug Fixes

- Query Cache, AI Query Cache, AnkiConnect URL, and Anki Deck no longer appear in the first-run preferences form. These are optional settings, and leaving them empty falls back to their defaults.

## [v3.4.0] - 2026-10-01

### ✨ New Features

#### Add Favorite Words to Anki

- Added **Add to Anki** and **Add All to Anki** actions to Favorite Words, sending cards to Anki through the AnkiConnect add-on. Cards include the word, phonetic, pronunciation audio, translations, and dictionary explanations.
- Added the **Add Favorites to Anki Automatically** preference (off by default). Removing a favorite does not delete its Anki card.

Thanks to [@cassieliang6709](https://github.com/cassieliang6709) for contributing this feature!

### 💎 Improvements

- Improved content page rendering: headwords and pronunciations use a text layout that wraps naturally instead of a fixed-size image; saved favorites no longer repeat the language direction.
- **Clear Query Cache** is hidden while both Query Cache and AI Query Cache are Off, since there is nothing to clear.
- Favorites with unreadable saved data can be recovered or exported instead of being discarded.

### 🐞 Bug Fixes

- Fixed the Requery All Services shortcut conflict: read actions keep `Cmd+R` / `Cmd+Shift+R`, and Requery All Services uses `Cmd+Option+R` (`Ctrl+Alt+R` on Windows).
  - Thanks to [@qizidog](https://github.com/qizidog)
- Resolve the Serbian preference alias (`sr` → `sr-Latn`) when reading language preferences.
- Keep the active query running when an AI provider falls back from unsupported JSON output.
- Preserve AI model loading when a provider's catalog refreshes.

## [v3.3.0] - 2026-09-19

### ✨ New Features

#### Optional Query Caching

- Added local caching for completed dictionary lookups and translations, with separate **Query Cache** and **AI Query Cache** settings. Both default to **Off** and offer **Words Only** and **All Text** modes.
- Language detection can reuse confirmed results for inputs covered by either cache setting.
- Cached results show a clock indicator. Use **Requery All Services** to fetch fresh results, **Regenerate AI Result** to refresh one AI provider, or **Clear Query Cache** to remove cached results.

### 💎 Improvements

- Improved result previews, detailed views, and saved favorites with clearer headings, pronunciation and language direction, and compact tables for short word translations, word forms, and phrases.
- Google Translate now supports full translations of text longer than 1,830 characters, with paragraph breaks preserved.

### 🐞 Bug Fixes

- Fixed Google Translate failures caused by the previous web translation endpoint.
- Favorites now show language codes when **Flags are not languages** is enabled, keeping the source and target languages distinguishable.

## [v3.2.0] - 2026-09-09

### ⚠️ Behavioral Changes

#### 🆕 Custom AI Providers

- Connect LLMs through Raycast AI or any OpenAI-compatible endpoint for translation and word lookup.
- **Existing settings migrate automatically.** Open Search Word or Manage Providers to convert configured OpenAI and Gemini settings into ordinary AI providers, preserving connection settings, enablement, and ordering. Previously imported providers keep their edits; previously retired providers stay removed.
- **Manage AI providers in Manage Providers.** Old Extension Settings remain available as import sources, but no longer run separate providers. Editing, disabling, or deleting an AI provider does not restore an old service. Use **Add from Legacy OpenAI/Gemini Settings…** to create another copy, initially disabled.
- **Provider ordering is now managed in Manage Providers.** Built-in and AI providers share one order and can be moved together with the **Move Up**/**Move Down** actions or Cmd+Shift+Up/Down on macOS and Ctrl+Shift+Up/Down on Windows. The **Legacy Service List Order** preference only initializes this order until it is saved.

### ✨ New Features

#### AI-Generated Dictionary Entries

- For each provider, choose Plain Translation or AI-Generated Dictionary Entry in Word & Term Results.
- Dictionary mode applies to words and terms; other input remains plain translation. New or connection-related provider changes offer Test & Save by default, with Save Without Testing still available. JSON output defaults follow provider presets. Explicitly unsupported native JSON switches the provider to prompt-based output and shows a notice; malformed output is retried once without changing the setting. Dictionary generation may take longer.

#### Chinese Stroke Order

- Use **Show Stroke Order** from live or saved translation results to view stroke-order diagrams for Chinese characters.
  - Thanks to [@MagEk1511](https://github.com/MagEk1511)

## [v3.1.0] - 2026-08-12

### ✨ New Features

- Added favorite words: save translation results and browse/manage them in the favorites list.
  - Thanks to [@TTsWorld](https://github.com/TTsWorld)

### 🔧 Maintenance

- Updated dependencies.

## [v3.0.0] - 2026-08-11

### ⚠️ Behavioral Changes

- Removed the built-in system proxy detection and forwarding mechanism. If you rely on your operating system's proxy settings, please enable **Raycast → Settings → Advanced → Use System Proxy Settings**.
- Renamed **Play Text** to **Read Text**. The shortcut is now `Cmd+R`, and **Read Result Text** now has its own shortcut: `Cmd+Shift+R`.

### ✨ New Features

- Added Windows support, including native TTS voice synthesis and cross-platform audio playback.
- Added Traditional Chinese as a supported target language for DeepL.
- Added an option to hide country/region emojis in language selectors and titles.
- Added independent preference toggles for Tencent and Volcano language detection to improve API quota management.

### 💎 Improvements

#### Architecture & Performance

- Rebuilt the underlying architecture to improve maintainability, extensibility, and long-term stability.
- Refactored the audio system with unified management for downloading, playback, and speech synthesis.
- Reorganized the project structure and reduced the extension size by removing unnecessary dependencies and replacing them with native implementations where appropriate.

#### Translation Experience

- Optimized OpenAI translation prompts for better translation quality with lower token usage.
- Improved Youdao dictionary formatting.
- Optimized the Linguee HTML parsing logic.
- Improved language handling consistency across translation providers.

#### Developer Experience

- Improved project documentation and repository organization.
- Introduced automated documentation generation to keep language support tables synchronized with the implementation.
- Improved build tooling and development automation.

### 🐞 Bug Fixes

- Fixed a longstanding issue where the search text could briefly reappear after the extension resumed from the background.
- Fixed Bing translation failures caused by excessive recursion in edge cases and resolved race conditions during concurrent requests.
- Fixed playback conflicts and cache overwrite issues during consecutive audio playback for certain dictionaries.
- Fixed DeepLX translate is always failed.
- Fixed an issue where Georgian could be selected in preferences but failed to translate by properly implementing its internal language configuration.
- Fixed an issue where single quotes in text were incorrectly escaped before being sent to Apple Translate.

## [v2.11.3] - 2026-05-15

### 💎 Improvement

- Improve type safety.
- Update dependencies and improve stability

### 🐞 Fixed

- Remove default values for password fields to prevent runtime type mismatch.

## [v2.11.2] - 2026-04-13

### 💎 Improvement

- Remove `crypto-js` and `qs` dependencies, and simplify Volcano translation
- Replace `lint-staged` with `nano-staged`
- Update dependencies and improve stability

### 🐞 Fixed

- Support `max_completion_tokens` for OpenAI reasoning models

## [v2.11.1] - 2026-02-16

### 💎 Improvement

- Include Norwegian ("no") in language preference
- Update dependencies and improve stability

## [Bugfix] - 2025-07-09

- Remove the unused file Icon file

## [v2.11.0] - 2025-07-09

### ✨ New Features

- Add DeepLX support
- Add support for Gemini translation

### 💎 Improvement

- Update dependencies and improve stability

## [v2.10.2] - 2025-02-28

### ✨ New Features

- Replace api key control `textfield` with `password` type. https://github.com/raycast/extensions/pull/17214

## [v2.10.1] - 2025-01-12

### 🐞 Fixed

- Update Youdao translation API, fixed the problem that the translation failed.
- Limit Bing retry count to 3, avoid too many retries.

## [v2.9.3] - 2024-09-13

### 🐞 Fixed

- Fixed Bing language detection API failed, which caused the query process to hang. https://github.com/raycast/extensions/issues/14357

## [v2.9.2] - 2024-08-25

### 💎 Improvement

- Support HTTP OpenAI API endpoint, thanks to [rookiezn](https://github.com/rookiezn)'s PR.
- Support changing OpenAI model, default to use `gpt-4o-mini`.
- DeepL translation supports Arabic language.
- Removed the deprecated built-in DeepL API key.
- Removed support for the official Youdao translation API, now only use the web API by default.

### 🐞 Fixes

- Fixed the issue that the argument parameter may be lost. https://github.com/tisfeng/Raycast-Easydict/pull/63

## [v2.9.1] - 2024-01-08

### 💎 Improvement

- Support custom OpenAI API URL, thanks to [liyaodong](https://github.com/liyaodong)'s PR.
- Optimized the language detection function, added Baidu language detection as the default option.

## [v2.9.0] - 2023-05-17

### ✨ New Features

- Added OCR screenshot translation command, thanks to [aidevjoe](https://github.com/aidevjoe)'s PR.

![](https://github-production-user-asset-6210df.s3.amazonaws.com/25194972/238993145-9dbe2fbb-8407-49bc-8909-adb0515e850e.png)

## [v2.8.2] - 2023-04-25

### 🐞 Fixes

- Fixed the issue that OpenAI translation may lose the first character.
- Fixed the issue that OpenAI does not enable proxy by default.

## [v2.8.1] - 2023-03-28

### 🐞 Fixes

- Fixed the crash problem when requesting OpenAI translation.

## [v2.8.0] - 2023-03-17

### ✨ Features

- Support OpenAI translation.

![OpenAI](https://user-images.githubusercontent.com/25194972/225886686-b99e5a97-6269-489d-b0bb-40be6d7d1d32.png)

## [v2.7.3] - 2023-02-28

### 💎 Improvement

- When using Easydict as Fallback Command, use the user input text as the query word (not the selected text).

## [v2.7.2] - 2023-01-17

### 🐞 Fixes

- Fixed Bing translation failed.

## [v2.7.1] - 2023-01-08

### 💎 Improvement

- Improved the way to get the system proxy.

### 🐞 Fixes

- Fixed some known issues.

## [v2.7.0] - 2022-12-16

### 💎 Improvement

- Improved the display of word exam collection level, use tag label display.

### 🐞 Fixes

- Fixed the problem that the input text was not displayed when querying from arguments.

## [v2.6.2] - 2022-11-02

### 🐞 Fixes

- Fixed unexpected error when DeepL translation quota is exceeded.

## [v2.6.1] - 2022-10-26

### 💎 Improvement

- Optimized code.
- Updated README.

### 🐞 Fixes

- Fixed the problem that the latest Raycast 1.42.0 version will cause the extension to crash when arguments is empty.

## [v2.6.0] - 2022-10-18

### ✨ New

- Added support for [Arguments](https://developers.raycast.com/information/arguments).
- Added support for 25 languages, including Ukrainian, total 48 languages.

![arguments-1666060638](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/arguments-1666060638.png)

![hello-1666060655](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/hello-1666060655.png)

![Ukrainian-1666061433](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/Ukrainian-1666061433.png)

### 💎 Improvement

- Improved the display effect of the details page when translating multiple lines of text.
- Added `Copy Text` and open the web page query action to the details page.

### 🐞 Fixes

- Fixed some known issues.

## [v2.5.0] - 2022-10-12

✨ New

- Added support for Youdao Modern Chinese Dictionary.

![yi-1665582552](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/yi-1665582552.png)

![ai-1665582591](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/ai-1665582591.png)

![ai-1665582690](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/ai-1665582690.png)

💎 Improvement

- Improved the action list, changed the default return action to `Copy Text`.
- Changed Linguee to support system proxy by default.
- Changed all lists to support 'Show More Details'.

🐞 Fix

- Fixed many known issues.

## [v2.4.1] - 2022-10-02

### 💎 Improvements

- Improved language detection.
- Improved DeepL translation experience, default to use system proxy (if have).

### 🐞 Fixes

- Fixed Google Translate error, default to use system proxy.

> Note ⚠️: Due to the fact that the current Google Translate China version cannot be used, only the international version can be used, so you need to use a proxy to continue to use Google Translate.

## [v2.4.0] - 2022-09-29

### ✨ New

- Added support for [Volcano Translate](https://translate.volcengine.com/translate) of ByteDance.
- Added support for Volcano language detection.
- Supported viewing more details in the subpage (shortcut key 'Cmd + M').

![volcano-1664442567](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/volcano-1664442567.png)

![detail-1664443083](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/detail-1664443083.png)

![showMore-1664440735](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/showMore-1664440735.png)

![easydict-2-1664439977](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/easydict-2-1664439977.png)

### 💎 Improvements

- Improved the speed and accuracy of language detection.
- Privacy improvement: Except for Google and Bing language detection (no key required, no personal information will be recorded!), other language detection will only be enabled when the corresponding translation engine is turned on by the user.

### 🐞 Fixes

- Fixed the problem that the web Youdao word pronunciation may fail to play.
- Fixed some compatibility issues with macOS 13.0 Ventura Beta.

## [v2.3.1] - 2022-09-25

### 💎 Improvements

- Improved icon display.

### 🐞 Fixes

- Fixed a bug that caused extension to crash when getting the Youdao web cookie failed.
- Fixed a bug that caused web Youdao dictionary to not display the definition.
-

## [v2.3.0] - 2022-09-20

### ✨ New

- Added support for [Bing Translator](https://www.bing.com/translator).
- Added Bing language detection.

![Bing-1663603058](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/Bing-1663603058.png)

### 💎 Improvements

- Improved startup speed, flying feeling~
- Improved the speed and accuracy of language detection.

### 🐞 Fixes

- Fixed some known issues.

## [v2.2.0] - 2022-09-12

### ✨ New

- Added Youdao Dictionary Wikipedia definition.
- Added Linguee word phonetic and exam type.

### 🐞 Fixes

- Fixed the problem that the Web Youdao translation may show an error toast.

![Swift-1662903813](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/Swift-1662903813.png)

## [v2.1.0] - 2022-09-03

### ✨ New

- Added experimental feature: new Youdao Dictionary and Youdao Translation APIs that can be used without AppKey.
- New Chinese-English Youdao Dictionary, supporting displaying richer explanation.
- Supported free sorting, you can adjust the dictionary or translation results display order arbitrarily.

![优雅 -1662172376](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/优雅-1662172376.png)

## [v2.0.0] - 2022-08-20

### ✨ New

- Added support for Linguee dictionary, supporting 19 languages.
- Added support for Google language detection and Baidu language detection.
- Added support system proxy.
- Added top show open current query web dictionary and translation action.
- Added query word and show dictionary and translation at the same time.
- Added show query language from-to, like English🇺🇸 --> Chinese-Simplified🇨🇳.

![easydict-2](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/easydict-2-1661158964.png)

### 💎 Improvements

- Refactored the project code structure.
- Improved the accuracy of automatic language detection.
- Used the new Youdao dictionary web page.

### 🐞 Fixes

- Fixed many known issues.

## [v1.4.1] - 2022-08-01

### 💎 Improvements

- Added show open in eudic preference switch option, default is true.
- Improved the handling of DeepL request errors, and added a toast for exceeding the translation quota limit.

### 🐞 Fixes

- Fixed a bug that Eudic downloaded from the web was not recognized correctly.

## [v1.4.0] - 2022-07-27

### ✨ New

- Added support for Google translation.

![Google](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/easydict-6-1658584161.png)

### 🐞 Fixes

- Fixed a bug where web translation could cause a crash.

## [v1.3.1] - 2022-07-21

### 🐞 Fixes

- Fixed new release prompt being shown multiple times.
- Handled the exceptional error of request to Youdao translation.

## [v1.3.0] - 2022-07-20

### ✨ New

- Added support for DeepL translation.
- Supported sorting translation results manually.

![easydict-5](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/easydict-5-1658309785.png)

### 💎 Improvements

- Used some new icons to adapt to the new `raycast` API.

### 🐞 Fixes

- Fixed deleting input box text will cause repeated query selected text problems.
- Fixed the bug of "✨ New Version Released" flashing when rendering the action button.

## [v1.2.0] - 2022-07-04

### ✨ New

- Added Apple 🍎 system translation. (Please see [How to use macOS 🍎 system translation in Easydict?](https://github.com/tisfeng/Raycast-Easydict/blob/main/docs/How-to-use-macOS%F0%9F%8D%8Esystem-translation-in-Easydict.md))
- Added Apple 🍎 system language detection.
- Added view recent version changelog feature.

![Apple](https://camo.githubusercontent.com/276cfc7149fe09b1e67357f970e1aeb72cb5a73e4458f5b0c4b820297ca50ff0/68747470733a2f2f692e696d6775722e636f6d2f686e57656c644b2e6a7067)

### 💎 Improvements

- Used the logo of Youdao, Baidu, Tencent, and other translation services to increase icon recognition.
- Improved the response speed of querying selected text.
- Improved the response speed and accuracy of automatic language detection.

## [v1.1.0] - 2022-06-20

### ✨ New

- Added support for Tencent text translation service.
- Added support for getting the selected text of the frontmost application, and used crossing word query to replace clipboard query.
- Added a switch option in the preference settings to allow you to manually turn on or off some translation services.
- Added the automatic pronunciation option in the preference settings. When enabled, it will automatically pronounce the `word` after it is found.

### 💎 Improvements

- Improved request response speed.
- Improved the accuracy of input text language detect, used Tencent language detect API first.
- Improved the display of long text translation results.
- Improved the text pronunciation.
- Improved word phonetic symbol display.
- Improved the handling of translation interface exceptions.

### 🐞 Fixes

- Fixed online dictionary links have always been a Chinese and English query problem, and now it has been automatically switched according to different languages.

## [v1.0.0] - 2022-06-16

### ✨ New

- Supported Youdao Dictionary, and Youdao, Baidu, and Caiyun translation API.
- Make full use of the Youdao dictionary API: provided word-rich query information, including basic translation, pronunciation, types of exams that include the word, multiple parts of speech and explanations, forms and tenses, web translations, and web phrases.

- Supported automatic query clipboard text, enabled by default.
- Supported to open the [Eudic Dictionary](https://apps.apple.com/us/app/eudic-%E6%AC%A7%E8%B7%AF%E8%AF%8D%E5%85%B8/id434350458?l=zh&mt=12) and quickly look up words, if installed on your Mac.

![](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/AhuT70-1658411805.jpg)
