# Clipmark - Copy Links, Markdown & Files

Clipmark copies links, formats Markdown and saves local copies of selected items on macOS. Select a passage in Safari and run **Copy Markdown Link** to paste the quote and its source into your notes. In Mail, use **Save Copy…** to keep a message as an `.eml` file.

[Create Link](https://www.raycast.com/sinsky/create-link) copies links from browser tabs. Choose Clipmark if you also want the same hotkey to capture files in Finder, messages in Mail or events in Calendar.

| Command | What it does |
| --- | --- |
| Copy Link | It copies the address of the current selection or document. |
| Copy Markdown Link | It copies a formatted link or a quotation with its source. |
| Copy Link as… | It previews the [available formats](#copy-a-link) before you copy. |
| Save Copy… | It [saves a file](#save-a-copy) to a folder or copies it to the clipboard. |

Assign hotkeys to the first two commands in Raycast Settings. The first request for an app may prompt you to grant Raycast access in **System Settings > Privacy & Security > Automation** or **Accessibility**.

See [supported apps](#what-gets-linked), [Markdown templates](#customize-markdown) and [privacy and limitations](#privacy-and-limitations).

## Save a copy

Run **Save Copy…** with the source app in front. You can edit the proposed name and select a folder. Choose **Save Copy** to finish. Clipmark appends the file extension and adds a number if the name is taken. It remembers up to eight recent folders, hides unavailable ones and selects the last available destination.

- Press **⌘⇧F** to use the front Finder window’s folder. Wait for the new destination to appear before pressing Return. If Finder cannot supply a folder, choose one manually.
- Select **Choose Another Folder…** to browse. The folder picker appears directly on your first save. In the macOS picker, press **⌘⇧G** to paste a path.
- Press **⌘⇧C** to copy the file or conversation folder to the clipboard without choosing a destination. Paste it with **⌘V** in Finder. Clipmark keeps the copy in its local support folder until the next successful clipboard export replaces it.

Saving normally leaves the clipboard unchanged. In the command preferences, enable **Copy a Markdown link to the saved file** to use the existing File Template. For a relative link, set **Base for Relative Paths** to the folder containing your note and use `[{filename}]({relativeUrl})` as the template.

### Webpages

Choose **Website Shortcut (.webloc)** for a bookmark that opens the original URL. It contains no offline page content and works without SingleFile.

Choose **SingleFile Webpage (.html)** to archive the current tab. Install [SingleFile](https://github.com/gildas-lormeau/SingleFile) and pin its button to your browser toolbar. Configure SingleFile to download an uncompressed HTML file with the original URL comment and a unique filename. Allow Raycast Accessibility access. If the file goes anywhere other than Downloads, set **SingleFile Download Folder** in the command preferences to that exact directory.

In Safari, Clipmark hides the Raycast window before pressing the SingleFile button and keeps your save request active. If Safari asks for download permission, choose **Allow** to continue or **Cancel** to decline. Leave the tab open. You do not need to run the command again after granting permission.

Clipmark waits up to two minutes in Safari and one minute in other browsers for a new HTML file with a matching URL. If you decline or no matching download arrives, the request expires without saving a copy. Clipmark keeps the original download when it copies the result to your chosen destination. Your SingleFile settings determine which resources the snapshot contains. Check the page offline before relying on it.

### Mail and Calendar

- Select one downloaded message in **Apple Mail**. The `.eml` contains the original message source, including embedded MIME attachments. Download any missing attachments first. Cloud links remain links.
- Select one event in **Apple Calendar**. Clipmark preserves available iCalendar data in an `.ics` file. When Calendar supplies only a schedule or event link, Clipmark requires a unique match and exports a single event with the available details. This fallback can omit recurrence rules and alarms.

### Codex conversations

Open a local conversation in Codex and run **Save Copy…**. Check the proposed name. Clipmark checks the active document and selected chat, then tries Codex’s own deep link or conversation path. It can use the default ⌘⌥L shortcut targeted at Codex while Raycast has focus. These actions temporarily use the clipboard. If needed, Clipmark compares the complete window title with the local title index and requires a unique match. It checks the window again before accepting the result. If it cannot identify one local conversation, it opens the picker. You can also use **Choose a Codex Chat** from the action panel.

If the picker cannot read the local chat index, check file access and choose **Retry**. After you select a chat, press **Esc** in the save form to return to the picker.

Saving reads the matching session under `~/.codex/sessions`. Choose a format based on how you plan to use the conversation.

- **Codex Conversation (.html)** is the default. It packages the conversation, available pictures and self-contained visualizations in one file for offline reading. It works independently of SingleFile.
- **Codex Conversation (.md)** saves editable Markdown without copying attachments or visualizations. It replaces chart markers that contain absolute file paths with a short notice in the answer text. Code examples and other links can still include paths.
- **Markdown with Assets** creates a folder with the name you enter. It saves the conversation in `Conversation.md` and puts supported images and interactive HTML files in `assets/`. The note uses relative links, so you can move the whole folder together. To give a language model the conversation, start with `Conversation.md` and provide specific assets as needed.

With **Markdown with Assets**, **⌘⇧C** copies the entire folder. If you enable **Copy a Markdown link to the saved file**, saving to a destination copies a link to the new `Conversation.md` inside that folder. Existing folders are preserved and new copies receive a numbered suffix.

Both Markdown formats keep references local to each message. If two answers reuse a label, each link still opens its own source. A citation in one answer also leaves plain text such as `[1]` in another message unchanged.

All three formats omit tool logs. Clipmark filters some potentially sensitive messages. Review the conversation and any accompanying files before sharing them.

HTML copies with two or more user messages include a numbered **Contents** sidebar. Select a question to jump to that turn. The sidebar highlights the current turn as you scroll. On narrow screens, open **Contents** at the top of the page to choose a turn.

When you answer several Codex questions together, HTML and Markdown copies keep them in one turn. Each question appears as a quote followed by your selected or typed answer. The sidebar uses the first question as the label.

When you comment on a passage, the HTML copy keeps your comment and question visible. Expand **Quoted passage** to read the selection from the earlier answer. Markdown copies show the selections as block quotes. Both formats omit the internal instructions and identifiers from recognized Codex annotations.

Clipmark converts supported LaTeX expressions to MathML during HTML export. The browser displays the equations offline without downloading scripts or fonts. Use `\(...\)` or `$...$` for inline math and `\[...\]` or `$$...$$` for display math. If a formula fails to parse, the copy shows its source. Markdown copies retain the original notation.

HTML and Markdown with Assets include supported image attachments and local Markdown images from the project or the selected chat’s media directories. Clipmark skips symbolic links and leaves placeholders for missing images. The limits are 20 MiB per image, 2 MiB per interactive fragment and 80 MiB of media in total.

Interactive fragments from the selected chat run in isolated frames. The export does not fetch remote media or scripts. Controls that depend on external libraries, live services or the original app may be unavailable. A chart can reopen at its default setting.

## Copy a link

Select an item in the source app and run **Copy Link as…**. The preview shows the exact text that will go on the clipboard. Press Return to copy it. If two destinations produce the same Markdown with your template, the picker shows that Markdown once. Use `{url}` in your template to follow the selected destination.

### Which links need Raycast?

**Copy Link** and **Copy Markdown Link** prefer a direct app, file or web address. **Copy Link as…** previews the available alternatives. For multiple selections, it only offers an alternative when every selected item supports it.

Only `raycast://` links need Clipmark on the receiving Mac. Clipmark can use them for a note, event or library track when it cannot produce a direct link. For photos and synced OneDrive files, you can choose a Raycast link in the picker.

To open a `raycast://` link, keep **Copy Link** enabled on the receiving Mac. A link launches that command with the item's details and opens the item without replacing the clipboard. Running **Copy Link** yourself still copies the current selection.

If an editor blocks a Clipmark URL, copy the URL alone, run **Copy Link as…**, press ⌘K and choose **Open Link from Clipboard**. This action also accepts links created by the earlier Linking builds. If an old link no longer opens directly, use this action to reopen the item and then run **Copy Link** to get a new URL.

## What gets linked

- **Finder** uses a `file://` URL for each selected file or folder. With no selection, Clipmark uses the folder shown in the front Finder window. If no window is open, it asks Finder where a new folder would be created. Moving or renaming a file can break its link.
- **Preview** uses the document in the front window, even when macOS omits the window’s document URL. The link opens the PDF or image without specifying a page or annotation.
- **Microsoft Word, Excel, and PowerPoint** prefer the local file for the active document, workbook, or presentation. Local links use the File template. If Clipmark cannot identify a single local file, it uses a direct HTTPS address from Office with the Webpage template when available.
- **QuickTime Player** uses the saved movie or audio file in the front window. Save new recordings first. The link opens the file without a playback position.
- **TextEdit, Pages, Numbers, and Keynote** use the same file template as Preview. Clipmark reads the active window’s document URL through macOS Accessibility. If prompted, allow Raycast in **System Settings > Privacy & Security > Accessibility**. A window must expose a saved local file.
- **Apple Mail** uses each selected message’s Message-ID to create a `message://` link. When you select a passage in one message, the default Markdown quotes it and links the subject below as the source. The link opens the whole message without highlighting the passage.
- **Apple Photos** links to selected photos and videos in the open library. The Markdown label uses the title or, if blank, the filename.
- **Safari, Chrome, Edge, Brave, and Arc** use the active HTTP or HTTPS tab in the front window. Select page text to link to a [text fragment](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment/Text_fragments). Clipmark builds the fragment locally from the selected text. Long or multiline selections use the beginning and end of the passage. Repeated or edited text can prevent an exact match.
- **Other apps** show an unsupported-app notice. Clipmark leaves the clipboard unchanged when it cannot identify a target.

Multiple selections produce one URL per line or a Markdown bullet list. If any selected Finder item is unavailable, Clipmark leaves the clipboard unchanged instead of copying a partial list.

Preview, QuickTime Player, and Microsoft Office may ask you to let Raycast control the app. If the app supplies no path, Clipmark checks the active window through Accessibility. Save new documents before copying a link.

### Music, the App Store, and productivity apps

Use **Copy Link**, **Copy Markdown Link**, or **Copy Link as…** with the app in front. If Clipmark cannot identify an item, it reports the problem instead of copying a search page.

| App                            | What to select                                                                  | What opens                                                                                                                                                                                                                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apple Music                    | Select tracks or leave the selection empty to use the current track.            | For one song, Clipmark prefers Music’s own share link. It can also copy a local audio file URL or a verified library or playlist link. It never substitutes a search page for a song. |
| NetEase Music                  | Select a song or open its detail page.                                          | Clipmark copies a direct NetEase URL. If the app hides the item ID, paste a full share link or share text into **Copy Link as…**. |
| Mac App Store                  | Open the app’s product page.                                                    | Clipmark uses the product heading as the Markdown label and copies an `https://apps.apple.com/app/id…` link. If no app name is available, the label includes the product ID. |
| Apple Notes | Select one or more notes. | Clipmark opens the note by its native UUID when available. It can also use the local note ID through Raycast. |
| Apple Calendar | Click an event once and leave it highlighted. | Native event links work on the original Mac. They may fail on iPhone. Repeating events may open the series. |
| TickTick                       | Open one task or note in the detail pane. | Clipmark uses the app’s link or matches the open title and selected row ID. You can choose Dida365 or TickTick HTTPS links in Settings. |
| Visual Studio Code or Insiders | Open a local folder or a saved `.code-workspace` with the default window title. | The quick commands copy the [project URL](https://code.visualstudio.com/docs/configure/command-line#_opening-vs-code-with-urls). **Copy Link as…** also offers the active file when VS Code exposes its saved local path. Clipmark does not support remote projects or custom data directories. |

The first request may prompt for Automation or Accessibility access for Raycast.

### Obsidian and Zotero

Run **Copy Link**, **Copy Markdown Link** or **Copy Link as…** with the desktop app in front. Both apps use the **App Item** Markdown template. If macOS prompts you, allow Raycast in **System Settings > Privacy & Security > Accessibility**.

- In **Obsidian**, focus the note you want to open later. Clipmark asks Obsidian for the [current note’s address](https://obsidian.md/help/uri). If Obsidian does not respond, Clipmark matches the window title to one open vault in Obsidian’s local registry and uses the note name. If different folders contain notes with the same name, enable **Allow URI callbacks** in Obsidian to include the full relative path. Moving or renaming the note can break the link.
- In **Zotero**, select one paper with the title visible in the item pane, or open it in the reader. Clipmark uses an available document link or looks up the title in the local library. A lookup selects the matching library record or opens a standalone PDF directly. A PDF link keeps a page number only when Zotero provides one.

To check a copied link, switch to another note or paper and open the link. Obsidian and Zotero links require the corresponding app and access to the same vault or library.

#### How Zotero identifies a paper

Zotero requires no plugin. For title lookup, enable **Allow other applications on this computer to communicate with Zotero** in **Zotero Settings > Advanced**. Zotero’s [local HTTP API](https://www.zotero.org/support/dev/web_api/v3/local_api) lets other apps look up items. Only code running inside Zotero can use its [JavaScript API](https://www.zotero.org/support/dev/client_coding/javascript_api) to call `getSelectedItems()`.

When Zotero does not expose a document link, Clipmark reads the visible title through macOS Accessibility and checks personal and group libraries through the local HTTP API. Clipmark requires exactly one matching title across those libraries. It uses `zotero://select` for publications and `zotero://open-pdf` for standalone PDFs. If Zotero shows only a filename, switch to the library and show the paper’s title. Clipmark stops if the selection changes during the lookup or if results are incomplete.

### Apple Music

Select one or more tracks in Music. The selection takes priority over playback. If Music cannot read the selection or identify every selected track, Clipmark does not substitute the playing song or copy a partial list. Clear the selection to link the current track.

For one song, Clipmark uses an available song URL or tries Music’s **Share > Copy Link** action. It uses the **Song** menu for a selected track and the player’s **More** menu for the current song. These menus may appear briefly. Only **Copy Link** is selected, never a sharing destination. This works independently of the optional catalog lookup. Raycast may need Accessibility access to operate the menus.

Clipmark copies catalog songs as `music://music.apple.com/…` links. For a browser or another platform, choose **HTTPS Link** or **HTTPS Markdown** in **Copy Link as…**. Clipmark keeps the track ID in album links and rejects album-only URLs. It checks the track ID before and after the menu action. Multi-selection skips the menu because a single share result cannot identify every selected song.

If there is no catalog URL, Clipmark uses an available audio file URL or a verified Raycast library link. For a song available only in a playlist, the Raycast link also identifies that playlist. Opening a Raycast link reveals the track without starting playback.

Some streaming songs lack both a usable share link and a local destination. Enable **Apple Music Catalog** in Clipmark settings to let Clipmark check [Apple’s iTunes Search API](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/UnderstandingSearchResults.html) for these songs. This option is off by default. It sends the title and artist as search terms and uses the region from the runtime locale. Clipmark checks the album and duration locally, plus the track and disc numbers when available. It copies a song URL only for a unique matching catalog ID. Metadata matching cannot guarantee that two recordings are identical.

If no single recording matches, the clipboard stays unchanged. For supported songs, use Music’s **Share > Copy Link** to get the catalog link directly.

### NetEase Music

Clipmark checks selected song rows before focused links or the current page. It keeps the item ID and removes tracking parameters from supported NetEase URLs. A title alone does not produce a link.

Some versions of NetEase Music do not expose song controls to macOS Accessibility. If automatic capture fails, use the app’s **Copy Link** action. With NetEase Music in front, run **Copy Link as…** and paste the full link or share text into the search bar. Choose **HTTPS Link** or **Markdown**. Clipmark does not automatically use an old clipboard entry or follow shortened URLs.

### TickTick tasks and notes

Open a task or note in the right-hand pane. You do not need to highlight its title when TickTick exposes the title control. Clipmark checks the window and the app’s task or note link command. If neither provides a usable link, Clipmark searches for the exact title and checks the selected row’s task ID when available. It does not read the task body from the window.

**TickTick Links** defaults to **Automatic**. This keeps the app’s own link, including a `dida365.com` address, and prefers a `ticktick://` link when only the project and task IDs are available. For HTTPS links, choose **Dida365 (HTTPS)** or **TickTick (HTTPS)** to match your account. Clipmark preserves the host of an existing web link. Whether an HTTPS link opens the app or the browser depends on the device.

If the detail pane is unavailable, you can still highlight the full title. Without a selected row ID, Clipmark accepts only a unique title match. For ambiguous results, use the item’s own **Copy Link** action.

### Apple Notes

Select one or more notes in the note list. Clipmark uses a read-only query to look up each selected note’s UUID in the local Notes database. It checks the database identifier before using the result. **Copy Link** copies an `applenotes://showNote?identifier=…` link on macOS Sonoma or newer. Older versions use `notes://`. **Copy Markdown Link** uses the note title or “Untitled Note” as the label. Neither command reads note bodies.

The database [may require Full Disk Access](https://github.com/raycast/extensions/issues/27608#issuecomment-4471266862). If the database is locked, the query fails or a note has no usable UUID, Clipmark falls back to a Raycast link on this Mac. Clipmark does not make a temporary copy of the Notes database. You can also choose **Raycast Link** in **Copy Link as…**.

The link identifies the original note on this Mac, even if another note has the same title. Renaming a note does not change the title already pasted into your document. If the original note is missing, Clipmark does not open a different note by name.

### Calendar events

Click the event block once and leave it highlighted. Check that [Edit > Copy](https://support.apple.com/guide/calendar/icl1007/mac) is available, then run **Copy Link** or **Copy Markdown Link** with Calendar in front. You do not need to press ⌘C or open the event editor.

Use the native link on the Mac where you copied it. Clipmark builds `ical://ekevent/` URLs with a [local EventKit identifier](https://developer.apple.com/documentation/eventkit/ekcalendaritem/calendaritemidentifier). The same event can sync to an iPhone without the Mac link working there. A full calendar sync can also invalidate the identifier.

Both quick commands show “Reading Calendar selection…” while they work. Clipmark gives each Calendar request five seconds to respond. It extends that wait only while Calendar shows a copy confirmation dialog. If Calendar does not respond, check that Raycast has Accessibility access and that the event is still selected. If a lookup times out, check Raycast’s access to Calendars and Automation in **System Settings > Privacy & Security**.

**Copy Markdown Link** uses the event title when available. Clipmark ignores websites in the location or notes. When Calendar supplies several events, Clipmark keeps their links separate even if their titles match. If it cannot identify every selected item, it does not copy a partial list.

For a repeating event, Calendar may ask whether to copy the selected occurrence. Choose **Copy This Event** within 30 seconds. Clipmark waits for your choice and does not press the confirmation button. Avoid copying anything else while the dialog is open.

If Calendar supplies only an English `Scheduled:` summary with a time zone, Clipmark looks for a unique match by title, start time and end time. If Raycast already has calendar read access, Clipmark uses EventKit to check that time range. It stops if the match is missing or ambiguous. Without read access, it tries Calendar automation, which may prompt for permission. Some links can still open the series.

Clipmark keeps an existing `ical://ekevent/` link. When Calendar only supplies iCalendar data and EventKit already has read access, Clipmark checks for a unique event with the same external ID. A recurring occurrence also needs a matching UTC start time. If Clipmark cannot resolve a native URL, it keeps the original event UID in a Raycast link. If that UID matches multiple events, Clipmark stops and asks you to open Calendar.

### ChatGPT and Codex

Open a saved conversation. Clipmark prefers the window’s own conversation URL over links in embedded views. If the target is unclear, it checks the app’s copy-link control. In the current desktop app, it can also try [Copy Chat Deep Link](https://learn.chatgpt.com/docs/reference/commands) with the default shortcut ⌘⌥L while the app is active. Availability varies by chat type and app version. Clipmark never requests a public share.

- For local Codex chats, run **Copy Link as…**, press ⌘K and select **Choose a Codex Chat**. This action is available even if automatic capture fails. The picker reads titles in `~/.codex/session_index.jsonl`, most recently updated first. Copying a link reads no transcripts. Enter copies the link and ⌘⇧C copies Markdown. The destination Mac needs access to the same local session.
- For ChatGPT conversations without an exposed desktop URL, open the conversation in a supported browser and run **Copy Link**. The conversation remains private to accounts that already have access.

Codex uses the title `Guardian review` for [internal approval reviews](https://learn.chatgpt.com/docs/sandboxing/auto-review). The title index does not identify the type of conversation, so the picker hides that exact title by default. Search for `Guardian review` in full to include those entries. Clipmark does not delete or rename any chats. When a chat title is a local path, Clipmark displays only its last component.

### Open a photo on another device

Select one or more items in Photos, then run **Copy Link** or **Copy Markdown Link**. The default `photos://asset?identifier=…` link targets the item in the current Mac library. This URL format is undocumented. If it does not reveal the right item, use **Copy Link as…** and select **Raycast Link** or **Raycast Markdown**.

The Mac link does not currently open the same photo on a phone. The iPad search option below searches by filename and does not guarantee an exact match.

Photos can assign [different IDs on different devices](https://developer.apple.com/documentation/photos/phcloudidentifier). To use the Raycast option across Macs, install Clipmark on both and keep **Copy Link** enabled. Clipmark checks the local ID first. If it is missing, Clipmark opens the item only when the original filename and capture time identify one match. Without a capture time, the Raycast link works only by local ID.

For iPad, choose **Copy Link as… > Photos Search for iPad**. This link searches Photos for the filename without its extension. Search results depend on the device’s Photos index and may include other items. The search URL is undocumented and may vary by iPadOS version. To include both options in a note, set **Apple Photos Template** to `[{title}]({url}) · [Search on iPad]({searchUrl})`.

### Synced Office files

When Office returns a web address, Clipmark first checks the active window for a local file with the same name. It then checks your folder mapping, if one applies.

For automatic matching, Clipmark checks OneDrive folders under `~/Library/CloudStorage`. For example, `example.sharepoint.com` can match `OneDrive-Example` or `OneDrive-SharedLibraries-Example`. Clipmark checks the site, library and path within the library.

For personal OneDrive for Business files, Clipmark matches the path under Documents. It also recognizes shorter organization names when the personal site and hostname agree. For example, a personal site ending in `_campus_de` on `campusde-my.sharepoint.com` can match `OneDrive-Campus`. If there is no unique match, Clipmark keeps the web link.

Automatic matching cannot verify who owns a personal drive. If you work with files from several accounts in one organization, map your own Documents folder below. When another account appears in a URL on the same host, Clipmark skips automatic matching and keeps the web address unless Office provides a local path.

If Finder uses a different organization or library name, or you use a folder shortcut, you can map one folder in **Raycast Settings > Extensions > Clipmark - Copy Links, Markdown & Files**. This mapping takes priority over automatic folder matching.

1. Set **Office Web Folder** to the direct folder URL, such as `https://example.sharepoint.com/sites/Research/Shared%20Documents`. Omit query parameters and sharing links.
2. Set **Office Local Folder** to the matching folder in Finder. Clipmark checks the same subpath beneath that folder the next time you copy a link.

Clipmark checks file metadata locally. It does not read document contents, create sharing links, or change permissions.

### Open the same OneDrive link on another Mac

**Copy Link** and **Copy Markdown Link** use local file URLs for synced files. In **Copy Link as…**, choose a destination and use `{url}` in custom templates.

- **HTTPS Link** uses the direct address Office provided or the folder mapping you configured above. Clipmark skips recognized sharing URLs and addresses with query parameters other than the Office web switch.
- **Office App Link** uses an [Office URI](https://learn.microsoft.com/en-us/office/client-developer/office-uri-schemes) to open a direct Word, Excel or PowerPoint document address for viewing. Both cloud options require access to the remote document.
- **Cross-Mac Raycast Link** opens the local synced copy on another Mac. It appears when all selected items are in standard OneDrive folders.

Only the Raycast option requires Clipmark on both Macs with **Copy Link** enabled. It uses the same sync folder name and relative path under `~/Library/CloudStorage` on both Macs. The macOS usernames can differ. For example, a link to `OneDrive-Work/Reports/Plan.xlsx` looks for that path under the current user's cloud storage folder.

Clipmark opens common documents in the default app and reveals folders and other file types in Finder. If the sync folder or item is missing, Clipmark does not search for another copy by name. Moving or renaming an item can still break the link.

## Customize Markdown

Open **Raycast Settings > Extensions > Clipmark - Copy Links, Markdown & Files**. Each template has a working default. Type `\n` for a line break. Every template accepts `{title}`, `{url}`, and `{app}`.

| Template      | Default                                                   | Additional fields                                                                      |
| ------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| File          | `[{filename}]({url})`                                     | `{filename}`, `{absolutePath}`, `{relativePath}`, `{relativeUrl}`                      |
| Folder        | `[{filename}]({url})`                                     | `{filename}`, `{absolutePath}`, `{relativePath}`, `{relativeUrl}`                      |
| Apple Mail    | `[{title}]({url})`                                        | `{subject}`, `{sender}`, `{date}`                                                      |
| Apple Mail Selection | `> {selection}\n>\n> **Email:** [{subject}]({url})` | `{subject}`, `{selection}`, `{sender}`, `{date}`                                       |
| Apple Photos  | `[{title}]({url})`                                        | `{filename}`, `{searchUrl}`                                                            |
| App Item      | `[{title}]({url})`                                        | Music, App Store, Notes, Calendar, TickTick, VS Code, and chats use the common fields. |
| Webpage       | `[{title}]({url})`                                        | `{domain}`, `{source}`                                                                 |
| Web Selection | `> {selection} -- [Quoted from {source}]({highlightUrl})` | `{selection}`, `{highlightUrl}`, `{domain}`, `{source}`                                |

### Web quotations

When nothing is selected, **Copy Link** copies the page address without highlights from a previous visit. It keeps query parameters and section anchors. **Original Page URL** and the `{url}` template field use this same address.

The default template puts a clickable source at the end of the quote. For example, a selection from a GitHub repository produces Markdown like this.

```markdown
> This is a sample passage. -- [Quoted from owner/repo](https://github.com/owner/repo#:~:text=This%20is%20a%20sample%20passage.)
```

The `{source}` field uses `owner/repo` for GitHub repositories and the page title elsewhere. If the title is empty or longer than 80 characters, it uses the hostname. Use `{title}` to keep a long title or `{domain}` for a shorter citation.

Browsers can skip a highlight when a selection starts or ends halfway through a word. Clipmark includes a second match when the selection contains a distinctive phrase or a short clause ending in punctuation. For example, if you stop partway through the next word, the browser can still highlight the preceding clause. The note keeps the full quote. Very short or repeated phrases may not identify the right passage. Copy the passage again to update an existing link.

When a selection spans paragraphs, Clipmark uses the beginning and end of the passage to locate it. The default Markdown template keeps every line inside the quote, including lines separated by Unicode line or paragraph breaks.

To make the selected words themselves clickable, set **Web Selection Template** to `[{selection}]({highlightUrl})`. Use `{url}` instead of `{highlightUrl}` to cite the original page. A line starting with `> {selection}` keeps each line of a passage inside the quote.

### Email references

In Apple Mail, **Copy Link** reads only the Message-ID of each selected message. The link opens the message, not a particular passage. If any selected message lacks a usable identifier, Clipmark leaves the clipboard unchanged.

**Copy Markdown Link** uses **Apple Mail Template** for whole messages. The default label is the subject. When you select text in one message, **Apple Mail Selection Template** keeps the passage in a blockquote and makes only the subject a link. For example:

```markdown
> The meeting starts at ten.
> Please bring your notes.
>
> **Email:** [Team meeting](message://%3Csample@example.org%3E)
```

Use `{selection}` for the passage and `{subject}` for the source. To make the passage itself clickable instead, set **Apple Mail Selection Template** to `[{selection}]({url})`. Multiple messages always use the whole-message template.

For a dated email reference, try `[{subject}]({url}) · {sender} · {date}`. The date uses the message’s local sent date in YYYY-MM-DD format.

### File links in Obsidian and VS Code

In VS Code, **Copy Link** and **Copy Markdown Link** always target the project. Open a saved local file in the editor and run **Copy Link as…** to choose **Active File Link** or **Active File Markdown** instead. The picker shows the filename next to these options. The link opens that file in the same edition of VS Code.

Selecting a row in Explorer does not change the target unless it also changes the active editor. If VS Code does not expose a local file path, Clipmark shows only the project options. To get a standard file URL, right-click the file in Explorer, choose **Reveal in Finder**, and run **Copy Link** in Finder.

The default absolute file URL works independently of the note’s location if the editor allows local links. The app handling the link may open the file or reveal it in Finder. Editors can restrict which URL schemes they open, including `file:` and `message:`.

For relative links, set **Base for Relative Paths** to the folder containing the Markdown document, then use `[{filename}]({relativeUrl})`. For example, a note in the root of a vault can link to `[Project Plan.pdf](Docs/Project%20Plan.pdf)`. If you move the note into a subfolder, the editor resolves the same link from that subfolder.

The base defaults to your home directory. Use `{relativePath}` and `{absolutePath}` for display text. Use `{relativeUrl}` for an encoded relative destination. The relative base does not affect cross-Mac OneDrive links.

## Privacy and limitations

Clipmark runs only when invoked. It keeps no link history or database. Zotero title searches send search terms to `127.0.0.1:23119` on this Mac. Clipmark does not send them to zotero.org. The optional Apple Music Catalog lookup sends the song title and artist to Apple when a track has no direct or verified local link. Raycast stores your preferences. Copied links can contain local paths, message identifiers, or excerpts of selected text. Native photo links contain the local photo UUID. Raycast photo links also include the filename and capture time when available. Clipmark never exports the image or creates an iCloud sharing link. Review links before sharing. A link does not grant access to the underlying item.

Some apps expose links only through their Copy action. Clipmark temporarily keeps the previous clipboard formats in memory and restores them after reading a fresh result. It skips concealed or transient data and leaves a new copy alone if its source identifies another app. Some apps omit source information, so avoid copying anything else while Clipmark waits. Clipboard history tools can observe intermediate copies, including event details.

Saving a file stores recent folder paths locally. Copying an exported file keeps a temporary copy in Clipmark’s support folder until the next successful clipboard export. Review saved files before sharing them. Email attachments and event details can contain private information.

Raycast supplies the text selection from the frontmost browser. Select text in the page itself, since selections in a search field or address bar may not identify page content. If no selection is available, Clipmark copies the page link. Clipmark refuses browser URLs with an embedded username or password.
