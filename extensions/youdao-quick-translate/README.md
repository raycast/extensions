# Youdao Quick Translate

Translate between English and Simplified Chinese as you type. Choose the translation, an individual dictionary definition, or a web meaning and press Return to copy it and close Raycast. No clipboard or selection is read.

## Setup

**A Youdao account and paid Text Translation API access are required.** Youdao currently offers new accounts a CNY 50 trial credit. After the credit is exhausted, standard Chinese–English translation costs CNY 48 per million characters at the pay-as-you-go rate. Prepaid plans and other rates may apply. Check [Youdao’s official pricing](https://ai.youdao.com/DOCSIRMA/html/trans/price/wbfy/index.html) before use. Pauses while typing can trigger billable requests for partial queries.

1. Create an application in the [Youdao AI console](https://ai.youdao.com/console/) and enable the [Text Translation API](https://ai.youdao.com/DOCSIRMA/html/trans/api/wbfy/index.html).
2. Open **Youdao Translate** and enter your application ID (应用 ID) as **AppKey** and application secret (应用密钥) as **AppSecret**.
3. In Raycast Settings → Shortcuts, assign the [alias](https://manual.raycast.com/command-aliases-and-hotkeys) `yd` to **Youdao Translate**. An alias is optional and is not a global hotkey.

## Usage

From Root Search, type `yd`, press Space, and type `hello` or `今天天气怎么样`. No Return is needed to start translating. Input containing Han characters is translated into English; other input is translated into Simplified Chinese. Phonetics, dictionary entries, and web meanings appear when available.

| Shortcut | Action |
| --- | --- |
| ↑ / ↓ | Select a result |
| Return | Copy the selected text and close Raycast |
| ⌃ ⌥ U | Speak a single English word with the US voice (Samantha) |
| ⌃ ⌥ B | Speak a single English word with the British voice (Daniel) |
| ⌘ K | Open actions or change API preferences |

## Privacy and billing

The extension sends text, application ID, and signed request parameters directly to Youdao after a 350 ms pause. Partial queries can incur charges. Avoid sensitive input. Your application secret is used locally to sign requests. Pronunciation uses macOS speech synthesis rather than a separate web service.

This is an unofficial integration and requires your own Youdao account.
