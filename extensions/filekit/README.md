# FileKit

![FileKit icon](media/filekit-icon.png)

**File workflows you can preview, automate and undo.**

FileKit chains file operations into workflows you run on your Finder selection: resize → remove location → zip → move, rename photos by the date they were taken, or back up a folder to a drive. Run a workflow by hand, on a schedule, when files land in a folder, or from Raycast AI. Every run shows a preview first, nothing is ever overwritten, and one history undoes any of it, whichever workflow or tool made the change.

Everything runs on your Mac. Core features need no extra installs; ffmpeg and Ghostscript add more formats if you have them.

## What makes it different

- **Workflows.** Chain filter, convert, rename, organize, sync, create, copy, move and zip steps. Run a workflow on the selection, from a deeplink, on a schedule or when files land in a folder, and roll a whole run back.
- **One undo for everything.** Every step of every workflow, and every other FileKit change, goes into the same history. Undo checks the files haven't changed since and refuses rather than lose your work.
- **Plans before changes.** Workflow dry runs, Compare & Sync and Ask FileKit show exactly what will happen, item by item, before anything moves.
- **Never overwrites.** A name that's taken gets a free one (`notes 2.md`); sync moves replaced files aside instead of deleting them.
- **AI is optional.** Ask FileKit understands plain requests with built-in rules; Raycast AI, Ollama or an OpenAI-compatible service can help, but only to propose a plan you review. Raycast AI can also use FileKit's tools with `@filekit`.

## Workflows

Open **Manage Workflows** and press ⌘N, or start from a template (⌘⇧T): Batch Rename, Rename Photos by Date Taken, Clean Downloads, Back Up Folders, Mirror to a Drive, Back Up and Zip Projects, Save Clipboard Here, Add Notes for Today, Add README, Optimize Screenshots, Prepare Images for Web and more.

| Step                     | What it does                                                                                                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep Only Matching Files | Filter by kind, name, size or age. A selected folder stands for the files in it.                                                                                                                              |
| Convert or Process       | Any conversion below, plus resize, optimize and remove metadata.                                                                                                                                              |
| Rename                   | Find and replace (or regex), templates with counters, dates, folder names and file metadata, case, prefix and suffix.                                                                                         |
| Organize with a Rule     | Move files into folders by a rule: filters plus a destination such as `{kind}` or `Screenshots/{yyyy-mm}`. Edit rules with ⌘⇧R.                                                                               |
| Sync Folders             | Sync each selected folder into a destination: Update, Add Only or Mirror. The dry run lists every change, folders that share a name are kept apart, and replaced and removed items go to `.FileKit Versions`. |
| Create File              | Write a file into each selected folder, or next to the selected files: your own text, a copy of a file template, or what's on the clipboard.                                                                  |
| Copy, Move, Zip          | Copy or move to a folder, or compress to one zip.                                                                                                                                                             |
| More                     | Format JSON, YAML and XML; write SHA256SUMS or TREE.md; copy the result paths; move to the Review folder or the Trash.                                                                                        |

Any step can apply to only some files, and can stop, skip or retry when it fails. Workflows can ask for inputs when they run (`{input.client}`) and use `{date}`, `{year}` and `{month}` in names and folders. A dry run shows what each step would do before anything changes.

## Start here

Open **FileKit** in Raycast. It's the home for everything below: search any command, workflow or action, see what fits the files you've selected in Finder, pin your favorites, and undo recent work. The first time, it walks you through Finder access and choosing your apps.

To keep Raycast's search tidy, related commands are grouped into toolkits, the way PDF Toolkit groups everything for PDFs. Only these are on at first: FileKit (Home), New Folder, Undo Last FileKit Operation, File Actions, Organize Toolkit, Finder Toolkit, Developer Toolkit, Workflows & Automation, Copy Path, Convert Files, PDF Toolkit, Media Toolkit, Security & Privacy, Search Files. **Organize Toolkit** has duplicates, cleanup and archives; **Finder Toolkit** has Go to Folder, Quick Look, File Info, tags, dates, Copy to/Move to and the clipboard tools; **Developer Toolkit** has the project and data tools; **Workflows & Automation** has workflows, Ask FileKit, history and settings. Everything is also in Home.

### Turn on more commands

Any of the 60 commands can have its own entry in root search and its own hotkey: open Raycast Settings → Extensions → FileKit and tick the commands you want. The [full command list](https://github.com/nadrmandlawe/raycast-filekit/blob/main/docs/commands.md) describes each one.

## Commands

Give any command a hotkey in Raycast for one-keystroke use.

| Command | What it does                                                                                     |
| ------- | ------------------------------------------------------------------------------------------------ |
| FileKit | Home: search everything, suggested actions for the selection, pins, recent activity, onboarding. |

### Create

| Command        | What it does                                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------------------------------- |
| New Folder     | Creates `untitled folder`, or the name you type.                                                                  |
| Create Project | Start a project from a built-in template (Node + TypeScript, Python, website, Go, shell tool, notes) or your own. |

### Only in FileKit Home

For a one-off file or comparison without making a workflow. These open from **FileKit** (Home) and have no entry of their own in Raycast.

| In Home                     | What it does                                                                                                                                               |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New File                    | Pick a type. ↵ creates it right away, ⌘↵ opens options (name, content, folder). ⌘F favorite, ⌘⇧D default type.                                             |
| Quick New File              | Type `notes.md`, `Dockerfile` or `.env` and it's created instantly.                                                                                        |
| New File from Clipboard     | Saves the clipboard, detecting its type: copied file, screenshot, HTML, JSON, link, Markdown or text.                                                      |
| New File from Clipboard as… | The same, but you choose the type, with a preview.                                                                                                         |
| Manage File Templates       | Your own file types and starter content, shown in New File and Quick New File.                                                                             |
| Compare & Sync              | Compare two folders and sync them, with a preview (see below). With one or two folders selected, Home also offers Sync This Folder To… or Compare Folders. |

### Act on the Finder selection

| Command                                               | What it does                                                            |
| ----------------------------------------------------- | ----------------------------------------------------------------------- |
| File Actions                                          | Every action below in one searchable list, plus your workflows.         |
| Copy Path / Relative Path / Filename                  | Relative paths start at the git project root.                           |
| Copy File Contents                                    | Text files, joined with a header line when there are several.           |
| Cut Files, Paste Here                                 | FileKit's own cut list, separate from the system clipboard.             |
| Duplicate Files                                       | Finder-style "copy" names.                                              |
| Copy to…, Move to…                                    | Favorite, open, recent and standard folders, or type a path.            |
| Compress to Zip, Extract Archive                      | zip, tar, tar.gz, tgz, tar.bz2, tar.xz.                                 |
| Convert Files                                         | Images, documents, data, audio and video. See below.                    |
| Resize Images, Remove Image Metadata, Optimize Images | Image tools that always write new files.                                |
| File Info, Calculate Checksum                         | Details, and MD5/SHA-1/SHA-256/SHA-512 compared with a copied checksum. |
| Open in Terminal, Open in Editor                      | Uses your Terminal and Editor preferences (Ghostty supported).          |
| Run Workflow, Manage Workflows                        | Saved chains such as resize → remove metadata → zip → move.             |

### Documents and PDFs

Everything runs on your Mac with Apple's PDFKit and Vision. No upload, no account, nothing to install.

| Command        | What it does                                                                                                                                                                                                                                                                                        |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PDF Toolkit    | For the selected PDFs: merge, split, extract, delete, reorder and rotate pages; compress; make scans searchable (OCR); convert to images; extract or copy text; protect with a password or remove one; watermark; page numbers; edit details; compare text; form fields. For images: Images to PDF. |
| Recognize Text | Reads the text in selected images and PDFs, or in a screenshot on the clipboard. Copy, paste or save it.                                                                                                                                                                                            |

Every PDF operation writes a new file next to the original (Edit Details changes the file itself and keeps a backup), and Undo removes or restores it. Password-protected PDFs can be unlocked for the session: the password is passed to macOS privately and never stored. Watermarks, page numbers and searchable PDFs redraw each page, so links and form fields aren't kept in those copies. Built-in compression re-encodes scanned and image-only pages; install Ghostscript (`brew install ghostscript`) to compress everything.

### Images, video and audio

| Command       | What it does                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Media Toolkit | Images: rotate and flip, crop to a ratio, borders, thumbnails, watermarks, contact sheets, color palettes, photo info (camera, exposure, location), remove location only. Video: trim and split without re-encoding, compress or resize (480p to 4K, HEVC) with a size estimate, extract frames, remove the audio track, codec info. Audio: trim, split, bit rate, artwork. Save any setting as a preset. |

Built on ImageIO and AVFoundation, so it needs nothing installed. With ffmpeg (`brew install ffmpeg`) it can also normalize volume, merge clips or audio, change frame rates, edit tags and cover art, and draw waveforms; those items say "Needs ffmpeg" until it's there.

Workflow Rename steps can use the file's own metadata: `{taken}` (date taken), `{width}`, `{height}`, `{camera}`, `{artist}`, `{album}`, `{title}` and `{duration}`, for example `{taken} {camera} {n}`.

### Compare and sync folders

**Compare & Sync**, in FileKit Home, compares two folders (select two in Finder to start with them) and shows what's identical, new, changed, newer on the other side, or only in the destination. Compare by size and date, or by contents.

- **Update** copies new and changed files; **Add only** never changes anything; **Mirror** also removes what isn't in the source; **Two-way** keeps both folders in step and flags files edited on both sides.
- Nothing is overwritten or deleted: replaced and removed items move into `.FileKit Versions` inside that folder, and Undo reverses a whole sync. Copies keep their dates, so running a sync again after an interruption only does what's left.
- Ignore patterns work like `.gitignore`. Exclude single items, or compare two text files side by side, from the preview.
- Save **profiles** for backups and run them again, **Verify by Contents**, or **Restore from Destination**. External drives and servers work once they're connected; dates are compared with a 2-second tolerance so FAT and SMB volumes don't show false changes.

To sync folders on a schedule, or together with other steps, use a workflow with a Sync step. It stops with an error, before changing anything, if the destination already holds the copy of a different folder with the same name.

### Developer projects

- **Export Project Context**: one Markdown, text, XML or JSON file with a project's source for Claude, ChatGPT, Cursor and other AI tools, with a file tree and a token estimate. It follows `.gitignore`, and leaves out dependencies, build output, lockfiles, binaries, `.env` and any file that looks like it holds a secret. The secret check is a safety net, not a guarantee.
- **Replace in Files**: find and replace (plain or pattern, with `$1` groups) across a project, with a preview per file. Originals are backed up and Undo restores them.
- **Project Insights**: code, comment and blank lines per language, the largest files, a health checklist (README, license, .gitignore, lockfile, tests, CI, `.env` not committed), git branch and changes, and a Mermaid diagram of the structure.
- **Copy Git Link** and **Copy Git Permalink** for GitHub, GitLab and Bitbucket; **Open Repository in Browser**.
- **Compare .env Files** (keys only; values are never shown), **Compare Configurations** (structural JSON and YAML differences), **Inspect Infrastructure File** (Dockerfile, Compose, Kubernetes, Terraform), and **Analyze Log** (levels, a timeline by hour, the most frequent messages, JSON lines to CSV).

### Automation and integrations

- **Automate a workflow** (Manage Workflows → Automate…): run it on new files in a folder, or on a schedule. The first time, turn on **Run FileKit Automations** in Raycast Settings → Extensions → FileKit (FileKit tells you when); it stays off until then, so nothing runs in the background before you need it. Raycast then runs it every 10 minutes, so new files are handled within about 10 minutes. This is polling, not a live folder watcher. Files still downloading wait for the next check. Workflows with a Sync step also get the folder's subfolders, and a watched subfolder is synced after something in it changes. Workflows that save the clipboard only run by hand, workflows with a Trash step only run automatically if you approve that, and every run is in Workflow History with Roll Back.
- **Deep links and Quicklinks** can carry input values and files: `context={"workflowId": "…", "inputs": {…}, "paths": ["/…"]}`. **Copy Deeplink with Inputs** builds one for you; use it in Shortcuts with "Open URLs".
- **Export as Script** saves a `.command` file that runs the workflow on the files you pass it, or on the Finder selection. Double-click it, or call it from Terminal, cron, Hazel or Shortcuts' "Run Shell Script".
- **Raycast AI**: ask "@filekit what's taking space in Downloads?" or "@filekit which PDFs here are older than a year?". FileKit's tools inspect, search, compare and preview without changing anything; running a saved workflow always asks first.
- **Reports**: Workflow History copies a run as Markdown or JSON. Import & Export takes several shared files at once.

### Intelligence (optional AI)

**Ask FileKit** turns a request like "move PDFs older than 30 days to Archive, optimize images larger than 5 MB and show me duplicates" into a plan made of FileKit's own steps: move, copy, convert, rename, zip, Review folder, checksums. You see the plan, can preview every change (dry run), run it, undo it, or save it as a workflow. A plan can never delete files or run commands, and it only works inside your home folder and connected drives.

File Actions adds **Smart Rename** (names from titles, headings, dates and text in images), **Suggest Folders** (sort files into Finance, Travel, Screenshots and so on, undoable) and **Summarize** (key points, dates and amounts).

Choose what powers them under **Intelligence** in FileKit's preferences:

| Option                         | Where it runs                        | What it sees                               |
| ------------------------------ | ------------------------------------ | ------------------------------------------ |
| Built-in rules (default)       | On your Mac, offline                 | Everything stays local                     |
| Ollama                         | On your Mac                          | File names and contents, locally           |
| Raycast AI (needs Raycast Pro) | Online                               | File names only, unless you allow contents |
| OpenAI-compatible service      | Online, or local for a localhost URL | File names only, unless you allow contents |

The first time anything would leave your Mac, FileKit says exactly what will be sent and asks.

### Security and privacy

**Security & Privacy** works on the Finder selection (or the front Finder window's folder):

- **Secure Share**: scan for secrets (it stops if it finds any, unless you say otherwise), make clean copies, check that nothing personal is left, add a SHA256SUMS file, and optionally encrypt the result.
- **Encrypt to Disk Image**: an AES-256 `.dmg` that opens on any Mac with the password. **Open Encrypted Disk Image** copies its contents back out and ejects it.
- **Privacy Report** and **Remove Metadata**: location, camera, author, download source, quarantine flag, tags and Finder comments, removed in copies.
- **Scan for Secrets** (keys, tokens, private keys, passwords in URLs and config) and **Scan for Personal Data** (emails, card numbers, IBANs, phone numbers).
- **Redact**: `[REDACTED]` in text files; black boxes in PDFs, with every page flattened to an image so the hidden text is really gone.
- **Permissions** (Only Me, Others Can Read, Read-Only, executable, all undoable), **Verify Integrity** (SHA256SUMS), and **Code Signature** (signer, Gatekeeper, notarization).

Passwords go to macOS privately (on standard input, never as an argument) and are never stored or logged. Secret scanning is a safety net, not a guarantee. FileKit doesn't offer password-protected zip files (the built-in zip tool can only use weak encryption with the password visible to other programs) or "secure delete" (on SSDs, ordinary programs can't guarantee that deleted data is physically erased; FileVault is what protects deleted data).

### Find files

**Search Files** searches by name as you type, with tokens such as `tag:Red kind:pdf ext:key in:~/Documents days:7 contents:yes`. With the search bar empty it offers:

- **Advanced Search**: combine conditions with all or any, across several folders: name (contains, is, starts or ends with, or a pattern), extension, kind, size, modified and created dates, contents (text files and PDFs), tags, path, checksum, and names inside zip and tar archives. Spotlight answers when it can; otherwise FileKit scans the folders.
- **Saved Searches**: save any advanced search, run it again, or save it as a Finder Smart Folder.

Results show the count and total size, and work like a selection: File Actions on all results, Select in Finder, Run a workflow, copy paths, or export as CSV, JSON or Markdown.

For a selected folder, File Actions adds **Find Similar Files**: visually similar images (resized or re-saved copies), similar names (`Report (1)`, `report_final`), identical folders, and broken symbolic links.

### Organize and clean up

| Command         | What it does                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| Find Duplicates | Files with identical contents. Keep one, send the extra copies to the Trash or the Review folder.      |
| Analyze Folder  | What takes up space: contents, kinds, extensions, largest and oldest files. Export as Markdown or CSV. |
| Storage Cleanup | Large files, files you haven't touched in months, and empty folders.                                   |
| Select Files    | Find files by kind, name, size or age, then select them in Finder or run File Actions or a workflow.   |

To sort a folder into subfolders by type, date or your own rules, use a workflow with an Organize step, such as the Clean Downloads template.

Folder commands work on the selected folder, or the front Finder window's folder when nothing is selected. Nothing is ever deleted automatically: you choose between the Trash (restore from Finder) and `~/FileKit Review` (restore with Undo).

### Developer tools

| Command                | What it does                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------- |
| Format & Validate Data | JSON, YAML and XML: validate with line and column, format, minify, sort keys.                           |
| Compare Files          | Diff two files, or a file and the clipboard. Save a patch or open FileMerge.                            |
| Directory Tree         | A `.gitignore`-aware tree to copy or save as `TREE.md`.                                                 |
| Search in Files        | Text, word, case or regex search; ↵ opens the match at its line in your editor.                         |
| Transform Text Files   | Line endings, BOM, trailing spaces, UTF-8, Base64, counts, split and merge. Undo restores the original. |
| Project Inspector      | Languages, lines of code, dependencies, `.env` inspection and project snapshots.                        |
| Checksum Manifest      | Create or verify `SHA256SUMS`.                                                                          |

### macOS

| Command              | What it does                                                                     |
| -------------------- | -------------------------------------------------------------------------------- |
| Manage Tags          | Add, remove and find Finder tags; Undo restores the previous tags.               |
| Search Files         | Spotlight search: `tag:Red kind:pdf ext:key in:~/Documents days:7 contents:yes`. |
| Finder Windows       | Switch, close, or move and copy the selection into any open Finder window.       |
| Go to Folder         | Point Finder at a favorite, suggested, recent or typed folder.                   |
| Drives               | Mounted drives with free space; open, analyze or eject.                          |
| Quick Look Selection | Preview the selection in Raycast's Quick Look (PDFs, images, video, folders).    |
| Change File Dates    | Set created and modified dates, with Undo.                                       |

### Manage

| Command                     | What it does                                                                       |
| --------------------------- | ---------------------------------------------------------------------------------- |
| Undo Last FileKit Operation | Undoes the last create, copy, move, rename, archive or conversion, if unchanged.   |
| FileKit History             | Recent operations, each with Undo.                                                 |
| Manage Favorite Folders     | Folders shown first in Copy to and Move to.                                        |
| Import & Export Settings    | Export settings, a full backup with history, or share just workflows or templates. |
| FileKit Diagnostics         | Checks Finder permission, folders, storage and tools. Copy a report.               |

## Default apps

In **Raycast Settings → Extensions → FileKit**, choose your Terminal, Code Editor, Text & Markdown Editor, Image Editor and Git Client. Left empty, FileKit picks an installed app it recognises (for example Ghostty, Cursor or Tower), and otherwise uses the macOS default. FileKit Diagnostics shows what each one resolves to.

New files open in the matching app when **After Creating** is set to Open: images in the Image Editor, text and Markdown in the Text Editor, everything else in the Code Editor.

## Conversions

Available conversions are worked out from the tools on your Mac, not a fixed list.

| Kind      | Built in                                                                                                                                                                                          | With optional tools                                  |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Images    | PNG, JPEG, HEIC, AVIF, TIFF, GIF, BMP, PDF (sips); resize; remove metadata; optimize                                                                                                              | WebP (cwebp, dwebp)                                  |
| Documents | Word, RTF, ODT, HTML, Markdown and text → PDF (paginated, selectable text, nothing loaded from the web); Markdown → HTML, Word, RTF; Word/RTF/ODT/HTML → Markdown; Word ↔ RTF ↔ ODT ↔ HTML ↔ text |                                                      |
| Data      | JSON ↔ YAML, CSV/TSV ↔ JSON, CSV ↔ TSV                                                                                                                                                            |                                                      |
| Video     | MP4, HEVC, 1080p, 720p, extract audio (avconvert)                                                                                                                                                 | MKV, AVI, WebM input; WebM, GIF, MP3 output (ffmpeg) |
| Audio     | M4A, WAV, AIFF, FLAC (afconvert)                                                                                                                                                                  | MP3, Opus, OGG/WMA input (ffmpeg)                    |

Install the optional tools with `brew install ffmpeg webp`. FileKit finds Homebrew tools even though Raycast doesn't use your shell's PATH.

## Where files go

1. The front Finder window's folder.
2. If no Finder window is open (or it shows Recents, AirDrop or a search), the **Default Folder** preference, which is the Desktop unless you set one. The UI marks this as "(default folder)".

If Raycast isn't allowed to control Finder, or the folder is gone, read-only or on a disconnected disk, FileKit says so and does nothing. It doesn't silently write somewhere else. To allow Finder access: **System Settings → Privacy & Security → Automation → Raycast → Finder**.

## Safety

- **No silent overwrites.** Every new name is claimed with an exclusive create. On a clash, **When a Name Exists** decides: Keep Both (`name 2.txt`, the default), Skip, Ask, or Replace (the old file goes to the Trash, after you confirm).
- **Moves are careful.** Across disks, FileKit copies, verifies the copy, and only then removes the original. A folder can't be moved into itself. Cut items are checked to still be the same items before they're pasted.
- **Batch renames can't collide.** They run in two passes through temporary names, so swaps and case-only renames work.
- **Archives are checked first.** Absolute or `..` paths, special files, links that point outside, and archives that would expand past the size limit are refused. Contents land in a hidden folder and appear only when complete.
- **Conversions never touch the source.** Output goes to a hidden temp file and is then published under a free name.
- **Undo checks before acting.** It only trashes or moves back items that haven't changed since (inode, size, modification time, content hash, folder contents). It never deletes permanently.
- **Nothing runs by accident.** Scripts and app-like files are revealed, not opened, and clipboard files are never made executable. Tools run with argument lists, never through a shell.
- **History holds no contents.** Only paths and file metadata are stored.

## Templates

Built-in file types: General (txt, md, rtf, csv, empty) · Programming (js, ts, jsx, tsx, py, java, c, cpp, go, rs, swift) · Web (html, css, scss, svg) · Config (json, yaml, toml, ini, xml, .env) · DevOps (Dockerfile, compose.yaml, main.tf, sh, Makefile) · Git (.gitignore, .gitattributes, .gitkeep) · Docs (README.md, CHANGELOG.md, LICENSE) · Database (sql).

File templates can use `{{name}}`, `{{folder}}`, `{{date}}` and `{{year}}`. Project templates can use `{{project}}`, `{{slug}}`, `{{module}}`, `{{date}}` and `{{year}}`. Save any text file as a file template, or any folder as a project template, from File Actions.

## Design

Every command has its own icon, drawn for dark mode first with a matching light version: a flat graphite (or white) tile with a two-tone glyph in the command's color. Create is blue, clipboard is orange, organizing is green, archives are amber, images are pink, conversion and workflows are purple, history is indigo, and developer tools are teal or graphite. Every tool inside the toolkits has its own icon in the same style.

![All FileKit icons in dark and light mode](media/icon-set.png)
