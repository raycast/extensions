# Simple Cheatsheets

Create, search and manage your own Markdown cheatsheets from Raycast. The library starts empty and only ever contains documents you write yourself.

## Commands

- **Create Cheatsheet** — write a Markdown cheatsheet with a title, optional description and category, then save it.
- **Show Cheatsheets** — search, preview and manage everything in your library.

## Features

- **Original text preserved**: Markdown is saved exactly as entered. Titles, blank lines, trailing spaces and code fences are never rewritten.
- **Full-text search**: search across titles, descriptions, categories and the complete Markdown text, including parts hidden by the preview truncation for very large documents. Multi-word queries require every word to match somewhere.
- **Category filter**: use the dropdown in the search bar to show only cheatsheets in a category, or `All` to see the whole library.
- **Preview protection**: images are shown as placeholders instead of being fetched, raw HTML is escaped, and non-web links are not made clickable. Very long documents show a truncated preview while the full text stays intact for copy, export and edit.
- **Copy, edit and duplicate**: copy the complete Markdown to the clipboard, edit with explicit save and conflict detection, or duplicate a cheatsheet into a new one.
- **Export**: write the complete Markdown as a UTF-8 `.md` file to a folder you choose, with a confirmation before replacing an existing file.
- **Delete with confirmation**: deletion is permanent and always requires explicit confirmation.
- **Resilient storage**: each cheatsheet is stored as its own `LocalStorage` record. Damaged or newer-format records are isolated and reported instead of being overwritten or deleted.

## Data and privacy

- Everything is stored locally in the extension's Raycast `LocalStorage` on your device. There are no accounts, sync, analytics or network requests.
- This extension is **not** an encrypted vault. Do not rely on it to keep secrets safe.
- Raycast may clear extension data when the extension is uninstalled or reset. Export the cheatsheets you want to keep.
- Windows and macOS share the same data rules and behavior.
