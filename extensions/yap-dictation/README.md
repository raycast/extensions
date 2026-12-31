# Yap Dictation

Search, paste, and copy everything you dictated with [Yap](https://yapapp.cc/from/raycast), manage your local custom vocabulary (Words), and open Yap from Raycast.

Yap is an offline dictation app for Mac: hold a key, talk, let go, and your words are typed into the app you are using. Speech is turned into text on your Mac, so nothing you say leaves it.

## Requirements

This extension needs the Yap app. [Download Yap for Mac](https://yapapp.cc/from/raycast), or get it from the Mac App Store, Homebrew, or Setapp. Every edition works.

This Raycast extension is free. Yap itself includes a free trial (3 days free with a free account, no card required) and requires a paid Yap Pro plan (monthly, annual, or one-time lifetime license) or a Setapp subscription after the trial ends. See [Yap pricing](https://yapapp.cc/pricing) for current options.

## Commands

- **Search Dictations**: everything you dictated, newest first. Type to filter, then paste it into the app in front, copy it, or save it as a Raycast snippet.
- **Paste Last Dictation**: pastes your most recent dictation, for example when it went to the wrong window.
- **Copy Last Dictation**: copies your most recent dictation to the clipboard.
- **Add Custom Word**: add a name, codebase symbol, acronym, or domain term (with optional misheard spellings) directly into Yap's local `custom-words.json` on this Mac.
- **Manage Custom Words**: search, copy, add, or remove entries in Yap's local custom vocabulary (`custom-words.json`).
- **Open Yap**: opens the Yap app.

## Using more than one edition

The direct download and Setapp share one word list. The Mac App Store edition has its own. When you open a Words command, Raycast selects the most recently active list and shows its name in the title. Adding, removing and refreshing stay on that list until you close the command.

If Yap was running when you saved a change in Raycast, reopen Yap before editing Words there. Older versions load your list at startup.

## Privacy

The extension only reads your local dictation history (`history.sqlite`) and reads or writes your local custom vocabulary (`custom-words.json`) on this Mac. It sends nothing anywhere.
