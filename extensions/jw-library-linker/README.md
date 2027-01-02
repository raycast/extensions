# JW Library Linker (Raycast)

Search your installed JW Library publications from Raycast and open books,
individual chapters, Bible references, meetings, and text bookmarks.

This is an unofficial community extension. It is not affiliated with or endorsed
by the publishers of JW Library.

## Requirements

- Raycast on macOS.
- The current Tauri version of JW Library for Mac, tested with 26.12.1 on macOS 15 or later.
  Keep `JW Library.app` in `/Applications` or `~/Applications`. The extension uses only this version’s data.
- Download the publications you want to search, including the German meeting workbook
  and study edition of The Watchtower for meeting shortcuts.

**Bible reference names and abbreviations are currently German.** Publication
links preserve the language of the installed edition. Meetings and index searches
currently target German content.

## Features

- Open Bible references (example: `1Mo 1:1`, `Römer 8:28`, `1.Chr2:3,4`)
- Open this week’s German meeting material (`m`, `meeting`, `meetings`)
- Search specific index publications (`s keyword`)
- Search and open JW Library bookmarks (`b` or `b keyword`)
- Browse publication chapters by publication code (`it_X Königreich`)
- Discover Bible books and publications by typing part of a name
- Open publication results directly in JW Library with Enter; copying their search text remains available

## Open an Individual Chapter

Select a publication result and press **⌘Enter**, or choose **Browse Chapters**
from the action panel (**⌘K**). Select a chapter and press **Enter** to open it in
JW Library.

Number searches use recognized German and English chapter and lesson labels.
For other languages or unnumbered sections, browse the list or search by title.

Examples include the following searches.

- `rr_X`: browse all documents in the book, including its front matter.
- `rr_X 3`: show chapter 3.
- `rr 3`: use the short publication symbol when it matches one installed edition.
- `rr_X anbeten`: search chapter titles.

If several editions share a short symbol, select an edition from the choices
shown, or use its full publication code, such as `rr_X`.

## Setup

1. Install and open JW Library, then download the publications you want to search.
2. Open Raycast and run **Search JW Library**.
3. Leave **JW Library Container UUID** empty to try automatic discovery. If
   discovery fails, open the extension's preferences from its action panel and
   enter the UUID matching:
   `~/Library/Containers/<UUID>/Data/Library/Application Support/org.jw.jwlibrary/data/central/central.db`.

**Open in JW Library** sends an HTTPS link directly to the Mac app. **Copy Link**
copies a shareable link such as `https://www.jw.org/finder?bible=45008028`.
Other apps may open copied links in a browser.

No login or API key is required. The extension uses macOS's bundled
`/usr/bin/sqlite3`; users do not need to install a separate database tool.

## Search Shortcuts

| Input                                   | Result                                                           |
| --------------------------------------- | ---------------------------------------------------------------- |
| `1Mo 1:1`, `Römer 8:28`, `Psalm 23:1-6` | Open a German Bible reference                                    |
| `m`, `meeting`, `meetings`              | Leben und Dienst (Mon–Fri) or Wachtturm-Studium (Sat–Sun)        |
| `b`, `b keyword`                        | Browse or search text bookmarks                                  |
| Part of a publication's title or symbol | Find installed publications                                      |
| `rr_X 3`                                | Open chapter 3 of the German edition                             |
| `s keyword`                             | Search chapter titles in the supported German index publications |

The `s` shortcut searches installed `rsg19_X`, `nwtstg_X`, `it_X`, and selected
document classes in `nwtsty_X`. It searches titles, not the full publication text.

Select a Bible book or the bookmark shortcut and press **Enter** to fill the
search field. On a publication, **Enter** opens it and **⌘Enter** browses chapters.

## Troubleshooting

- **No publications found:** open JW Library and download a publication first.
  Check the Container UUID preference if automatic discovery fails. Bible links still work.
- **Missing meeting material** — The shortcut uses your Mac’s local date. Download the
  workbook or study issue covering this week in German, then press **⌘R**.
- **Missing bookmarks** — Open the desired profile in JW Library, then refresh.
  The extension reads only the active profile.
- **Data could not be read:** check macOS permissions for Raycast and verify that
  the selected container belongs to JW Library. Local app data formats may change
  between JW Library versions.
- **Downloads or bookmarks have changed:** press **⌘R** or choose **Refresh
  Library**. This reloads publication metadata and clears cached database results.
- **No chapter matches:** use a chapter number or part of its title. Clear the
  filter after the publication folder name to see all documents.
- **A short symbol is ambiguous:** choose the installed edition offered in the
  results. For ambiguous Bible aliases, enter the full book name shown.
- **A link cannot open:** confirm JW Library is installed and can open normally.
  Use **Copy Link** when reporting a specific navigation problem.

Audio and video bookmarks remain visible with an explanation; opening them is
not supported. Missing, busy, incompatible, and unreadable databases produce
recovery guidance rather than an empty search. Bible validation uses numeric
chapter and verse bounds for the NWT canon; other editions may number verses
differently.

## Privacy

The extension reads publication metadata and text bookmarks from local JW Library
data. SQLite queries run in read-only mode; the extension does not edit
publications, bookmarks, notes, or highlights. It makes no network requests and
includes no analytics. Opening a link hands control to JW Library, which may
download content under its own settings.

Query results are cached in memory with size limits and invalidated when the
database or its write-ahead log changes. The extension does not create a separate
persistent search index.

When reporting an issue, share the command, expected behavior, and app versions.
Do not attach your bookmark database or personal notes. Review screenshots for
personal data before sharing them.

Source is MIT licensed. See [NOTICE.md](NOTICE.md) for provenance and integration
notices.
