# Trawler for Raycast

Search your Mac with [Trawler](https://gettrawler.app) from Raycast.

Trawler keeps its own index of every folder, drive and network share on your Mac and shows every match as you type. This extension shows Trawler's matches in Raycast as you type, or opens Trawler at a search.

> **Trawler is paid software.** The extension is free, but it needs the Trawler app, which is free for 7 days with every feature. After the trial, Trawler needs a one-time licence or a subscription (from USD 2.99 a month). Trawler Lite from the Mac App Store is free to download, with name search, filters and opening files; its other features need a subscription after its 7-day trial (from USD 2.99 a month). See [pricing](https://gettrawler.app/#pricing).

## Commands

- **Find Files:** search with Trawler and see the matches right here in Raycast, as you type. Open a file, show it in Finder, preview it with Quick Look, copy it, or continue the search in Trawler. Narrow the results by kind (documents, pictures, folders and more) from the menu next to the search bar. Needs Trawler from [gettrawler.app](https://gettrawler.app); Trawler Lite can't show results in Raycast.
- **Search with Trawler:** type your search after the command and press Return. Trawler opens with that search. Trawler's search language works here too, for example `invoice ext:pdf` or `size:>1gb`.
- **Search in Selected Folder:** select a folder in Finder, run the command and Trawler opens searching only inside it. Add a search after the command to look for something in that folder straight away. A selected file stands for the folder it's in, and several selected folders are searched together.
- **Search Selected Text:** select text in any app, run the command and Trawler opens searching for it.
- **Open Trawler:** opens Trawler.

## Requirements

- Find Files: Trawler 1.1 or later from [gettrawler.app](https://gettrawler.app).
- The other commands: Trawler 1.1 or later, or Trawler Lite 1.1 or later from the [Mac App Store](https://apps.apple.com/app/id6839450548).

If Trawler is not installed, the extension says so and offers a link to get it.

## How it works

Find Files asks Trawler's own `trawler` command for the matches, so the results come from Trawler's index and use the same search syntax as the app. Search with Trawler opens the link `trawler://search?q=<your search>`. You can use the same link from Shortcuts, scripts or a web page.
