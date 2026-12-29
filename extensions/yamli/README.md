# Yomli

Type Arabic with Latin letters (Arabizi, Franco), then copy it or paste it into any app. `ezayak ya 7abibi?` becomes `إزيك يا حبيبي؟`. Egyptian and Modern Standard Arabic. It works offline, and it is free and open source.

## Coming from Yamli

Yomli is the new name of Yamli. **Type Arabic** is the old Yamli command.

- It works on your Mac, without internet, and learns the spellings you pick.
- ⌘1 is now the first Arabic choice and ⌘0 the word as you typed it. In Yamli these were ⌘2 and ⌘1.
- ⌘C copies the whole sentence, not only the selected word.

## Commands

| Command | What it does |
|---|---|
| **Type Arabic** | Type in the search bar, pick from the ranked spellings, then copy the sentence or paste it into the front app. |
| **Transliterate Selection** | Replaces the selected Latin text with Arabic. With nothing selected, it pastes the Arabic for the text on the clipboard. |
| **Transliterate Clipboard** | Turns the Latin text on the clipboard into Arabic, ready to paste. |
| **Yomli Dictionary** | Shows the words Yomli learned from your picks: edit, add, delete, import, export. |

## Keys in Type Arabic

| Key | Action |
|---|---|
| Space | Write the choice Yomli starts on |
| ↵ | Write the selected choice. With no word in progress, copy the sentence. |
| ⌘1 to ⌘8 | Write that Arabic choice |
| ⌘0 | Write the word as you typed it |
| ⌘↑ and ⌘↓ | Go to the first and the last row |
| ⌘↵ | Paste the sentence into the front app |
| ⌘C | Copy the sentence, also with a word in progress |
| ⌘Z | Undo the last word |
| ⌘⇧A | Polish with Local AI, if you set a model |

The top row is the word as you typed it. Yomli starts on the first Arabic choice below it, so ↑ then ↵ keeps the word in Latin letters. Once you have kept a word that way, Yomli starts on the word as typed. Numbers and amounts, like `100USD` and `10am`, also stay as typed.

Yomli remembers what you pick with ↵ or ⌘0 to ⌘8 and ranks it higher next time. Pasting or copying with a word still in progress counts as picking the selected choice. Space teaches it nothing.

The dictionary shows words in a simplified spelling, for example `gamel` for `gameel`, so that different spellings of a word share what was learned.

## Settings

- **Dialect:** Egyptian first (default), Standard Arabic first, or both equally.
- **Space Bar:** turn it off to keep words as typed and pick each one with ↵.
- **Number of Choices:** 5, 7 or 9.
- **Shortcut Hints:** show or hide ⌘0 to ⌘8 in the list.
- **Local AI Model:** optional, see below.

## Polish with Local AI

If you use [Ollama](https://ollama.com), enter the name of an installed model in the Type Arabic settings. Yomli can then ask it to correct a whole sentence. ↵ copies the version you select and ⌘↵ pastes it. Read it before you send it: small models make mistakes.

## Privacy

Yomli has no online service, no account and no tracking. Your picks stay in Raycast's storage on this Mac. The only request it can make is to Ollama on the same Mac (`127.0.0.1`), and only when you set a model and use the action. It refuses Ollama's cloud models.

## Credits

The code is MIT. The word list is [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), built from:

- [wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer, CC BY-SA 4.0. It compiles data from sources including Wikipedia, OpenSubtitles (via OPUS), Google Books Ngrams and others listed in its NOTICE.md.
- [FrequencyWords](https://github.com/hermitdave/FrequencyWords) by Hermit Dave, CC BY-SA 4.0, built from the [OpenSubtitles](https://www.opensubtitles.org) 2018 corpus, via OPUS.
- The [Egyptian Arabic Wikipedia](https://arz.wikipedia.org) by its contributors, CC BY-SA 4.0.
- Names of people and places from [Wikidata](https://www.wikidata.org), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

Changes: harakat and tatweel removed, words filtered, counts converted to zipf values and capped, and the sources merged into one Egyptian and one MSA value per word. Names and places were taken from English and Arabic labels, reduced to single words, filtered, and given zipf values.
