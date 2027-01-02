# Google Search for Raycast

Google search with autosuggestions is an extension for [Raycast](https://www.raycast.com/).

## Features

- Google search with real-time autosuggestions
- Search Mode dropdown: **All Results**, **AI Mode** (`udm=50`), or **Classic** (Google's links-only results, `udm=14`). Google Search remembers your last choice.
- `↵` runs the selected mode, `⇧↵` runs AI Mode (or All Results when AI Mode is selected), and `⌘↵` (macOS) / `Ctrl+↵` (Windows) copies the URL
- Website suggestions open the site directly in every mode
- Search selected text directly, with an optional clipboard fallback
- Local search history, one entry per search, capped at the 255 most recent. Each entry records the mode it was searched in, and entries from AI Mode or Classic show that mode's icon.
- Optional query argument and fallback-command support

## Commands

- **Google Search**: Search Google with autosuggestions. Takes an optional **Query** argument and an optional **Mode** argument (All Results, AI Mode, or Classic). When you pass a mode, the list opens in it without changing the remembered choice.
- **AI Search Mode**: Opens the same list in AI Mode. Takes an optional **Query** argument.
- **Google Search Selected Text**: Searches Google for the selected text in All Results mode.

## Preferences

### Extension Preferences

- **Remember Search History**: Keep past searches on this device and show them in results.
- **Suggestion Language**: A language code such as `fr` or `pt-BR` for suggestions. Leave it empty to use the system language.
- **Debug Logging**: Show detailed logs in the console for debugging.
- **Strict Redaction**: Also hide URL query strings and fragments in logs.

### Command Preferences (Google Search Selected Text)

- **Open Google Search When Empty** — Enable this and assign a hotkey to Google Search Selected Text to search a selection or open the regular search box. If you also enable clipboard fallback, clipboard text takes priority over opening the search box.

- **Use Clipboard Fallback**: When no text is selected, search the clipboard text instead.

## Please note

The extension will fail if you have the "Limit IP Address Tracking" setting enabled in System Settings > Network.

## Author

**Matthew Blode** (mblode)

- [GitHub](https://www.github.com/mblode)
- [Portfolio](https://matthewblode.com)
