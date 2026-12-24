# Option A

Highlight text in any app, run **Open Selection**, and it opens as what it is.

| Highlighted | What happens |
|---|---|
| `~/Documents/plan.pdf`, `/tmp/My\ File.txt:42` | The file or folder opens |
| `plan.pdf` | The file is found by name and opens |
| `example.com/page` | The link opens |
| `[[Meeting notes]]` | The note opens in Obsidian |
| `12% of 340`, `35,000 ft`, `50 usd to gbp` | The answer appears and is copied |
| Anything else | A web search |

Scripts open in your text editor and programs are shown in Finder. Highlighting something never runs it.

## Set Up

Give the command a shortcut in Raycast Settings > Extensions > Option A. It is made for **Option+A**.

The folders searched for a file name, the search engine and your currency are in the same place.

## The Program Behind It

The first run downloads a 1 MB program from the [Option A release on GitHub](https://github.com/Anneo22/option-a/releases) and checks its SHA-256 before using it. It is open source and notarized by Apple.

Nothing you highlight is sent anywhere, apart from the web search. For a price, the extension asks [Frankfurter](https://frankfurter.dev) for the exchange rate between two currency codes, never sending the amount.
