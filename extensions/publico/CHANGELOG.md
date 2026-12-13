# Público Changelog

## [Read Articles and Follow a Topic] - {PR_MERGE_DATE}

### Changed

- **`Enter` now opens articles inside Raycast.** It used to open them in your browser, which is now `Cmd Enter`. To swap the two back, set `Open Articles In` to `Browser` in the extension's preferences. Widgets still open your browser.
- **`Browse Topic` is now `Search News`.** It still finds Público's topics, not words inside articles. Typing `browse topic` still brings it up, and your aliases and hotkeys keep working.
- **`Browse Latest News` follows `Max Articles`.** It always showed 10 articles; now it shows 25 or 50 if you choose them.
- **Article details show the photo beside the summary.** The keyword tags are now grey.
- **Widget ages are clearer for older articles.** A date from another year now includes the year, and hovering over any age shows the full date and time.

### Added

- **`Read Article` shows an article inside Raycast.** You see what Público shows a visitor who isn't signed in: free articles in full, and the opening of those for subscribers, with a link to continue on publico.pt.
- **`Público Topic`, a second widget, follows one topic.** Add it from Manage Widgets, then type a topic such as `Cinema` under Configure Widget.

### Fixed

- **The `Público` widget stopped at 10 headlines on `Latest`.** It now shows up to 12, as it does for the other feeds.
- **The notes for the `Público` widget were wrong.** Its menu can't copy a headline's link or title. Choose `Open Browse <Feed>` in the menu and copy them from the list.

## [Público Widget and Fixes] - 2026-12-13

### Added

- **A Público widget for the top of Raycast.** Add it from Manage Widgets to see up to 12 headlines, each with its picture and how long ago it was published. It shows the latest news by default; choose Popular or any of the 33 sections under Configure Widget. Click a headline to open it, or use its menu to copy the link or title, or to open the matching Browse command.

### Changed

- **`Browse People` shows current news again.** It was reading a feed that Público has all but stopped updating, and now reads the one it uses today. If you had an alias or hotkey on it, please set it again.

### Removed

- **`Browse Ecosfera`.** Público has published nothing there since December 2023. `Browse Environment` and `Browse Azul` cover the same ground, and typing `ecosfera` now finds `Browse Environment`.

### Fixed

- **`Max Articles` never did anything.** All three settings showed the same 10 articles, because the request never asked Público for more. It now does, so 25 and 50 return 25 and 50. `Browse Latest News` still shows 10, which is all that feed returns. New installs start at 10; if you had chosen a larger value, it now takes effect.
- **Some headlines showed codes such as `&#129323;`** instead of the character they stand for, usually an emoji. They are now decoded.

## [Sections, Topics, and a Lot of Fixes] - 2026-08-07

### Added

- **34 section commands.** Go straight to any Público section: `Browse Politics`, `Browse World`, `Browse Economy`, `Browse Sports`, `Browse Culture`, `Browse Science`, and more. Bind one to an alias or hotkey and skip the extension menu entirely.
- **A way out when a search finds nothing.** If no Público topic matches what you typed, `Browse Topic` offers to run the same query against Público's own full-text search in your browser.

### Changed

- **Every command title is now English and verb-led**, so the list reads as one system: `Browse Latest News`, `Browse Politics`, `Browse Topic`. Six Público mastheads keep their Portuguese names, because they are titles rather than generic sections: P3, Ípsilon, Fugas, Azul, Ecosfera, and Ímpar.
- **`Search News` is now `Browse Topic`**, which is what it actually does. It matches Público's own topics rather than searching article text, so names, places, teams and subjects work well while descriptive phrases may find nothing.
- **Enter now opens the article in your browser.** It previously opened a reader inside Raycast; see Removed below.
- **Published dates are shorter**, `04/08/2026, 19:30`, so they are no longer cut off in the detail pane. Times are shown in your own timezone.
- Searching still works in Portuguese. Every command keeps its Portuguese name as a keyword, with and without accents, so `desporto`, `saude` and `ultimas` all find the right command.

**Your aliases and hotkeys keep working.** No command changed its identity, only its displayed name.

### Fixed

- **Videos, multimedia and podcasts showed a completely different article's author, date and keywords.** Those URLs end in a timestamp, and the article id was being read out of the URL, so it picked up the time instead and loaded whatever article happened to have that id.
- **Publication times were wrong outside UTC+1**, and could show the wrong day. Público sends some timestamps without a timezone, and those are now correctly read as Lisbon time before being converted to yours.
- **Some summaries showed raw HTML** such as `<em>` and `<span>` as visible text.
- A search that fails no longer wipes the results already on screen.

### Removed

- **`Read Article`.** Público's API does not return article text, so the reader could only ever tell you to open your browser. Enter now does that directly.
- **`Summarize` and `View Summary`.** Both were placeholders that did nothing, and one was unreachable. They will return if the article text ever becomes available.

## [Initial Version] - 2026-03-12

### Added

- Initial release of the Público extension.
- View the latest headlines from Público directly from your Raycast command bar.
- Access the most popular articles based on engagement.
- Search for any Público news article by keyword.

A fast, distraction-free way to stay informed with Portuguese news, without ever opening your browser.
