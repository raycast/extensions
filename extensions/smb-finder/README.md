# SMB Finder

Search the videos and documents (e-books, office files) on your SMB shares from Raycast and open
one in a single keystroke.
Typo-tolerant, works with Japanese, Chinese and mixed-script titles, and treats episode
codes (`s02e05`, `S2E5`) as exact.

## Requirements

A running **smb-finder server** on your network: a small Docker Compose setup on your NAS, a
home server or your Mac. Setup takes about ten minutes: **https://find.ahtang.com**. The
extension only talks to that server; it never scans your shares itself.

## Setup

1. Start the smb-finder server ([find.ahtang.com](https://find.ahtang.com)) and copy the API token from
   its log (`docker logs smb-finder`).
2. Open **Search Files**. Raycast asks for the two preferences first (with these steps beside the form):
   - **API URL**: e.g. `http://nas.local:8787`
   - **API Token**: the server's `SMB_FINDER_API_TOKEN`
3. Search; filter by Videos, Documents or source. ↵ plays or opens the file with its default app, mounting the share first if needed
   (with the login macOS saved for that share); ⌘↵ shows it in Finder.

## Actions

| Shortcut | Action |
|---|---|
| ↵ | Play (video) / Open (document) |
| ⌘↵ | Show in Finder |
| ⌘⇧C | Copy path |
| ⇧⌘U | Copy SMB URL |
| ⌥⌘C | Copy name |
| ⌃X | Don't Index… (this file or a folder above it) |

## Trimming the index

Too much noise? On any result, **Don't Index…** (⌃X) leaves out that file or any folder above
it: it disappears from results immediately, and the server's next scan removes it. **Manage
Exclusions** lists the server's suggestions (code-heavy folders, such as SDKs and source trees,
that still hold documents) and what you've left out. ↵ on a suggestion excludes it (Undo in
the toast, or "Index Again" later, puts it back in the queue); ⌘↵ opens it in Finder so you can
review it first, mounting the share if needed.
