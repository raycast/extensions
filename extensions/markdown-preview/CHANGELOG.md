# Markdown Preview Changelog

## [New Commands, Raycast AI and Accurate HTML] - {PR_MERGE_DATE}

### Added

- `Preview Selected Text`, `Preview Clipboard` and `Preview Markdown File` (Finder selection) commands
- Relative images and links of a previewed file keep working in the preview and in exported pages
- `Recent Previews` command: reopen, edit, copy or remove the last 20 documents you previewed
- `Convert to Markdown` command: turn the selected text or the clipboard (notes, emails, HTML) into clean Markdown with Raycast AI
- Raycast AI actions (Raycast Pro): `Fix Markdown` and `Rewrite` (shorter, clearer, more formal) in the editor, `Summarize` and `Translate to…` in the preview, with `Replace in Editor` for rewrites
- AI Extension tools `Markdown to HTML` and `Markdown Stats`, so you can ask `@markdown-preview` in AI Chat
- `Copy as Rich Text` to paste formatted text into Mail, Notes or a document editor
- `Open in Browser` and `Show HTML File in Finder`, which export a styled, sanitized standalone HTML page
- `Paste from Clipboard` and `New Document` actions in the editor
- Optional `text` argument on `Preview Markdown` to preview a line straight from the root search
- Preferences: primary action in the preview, GitHub-style line breaks, and HTML sanitizing
- Headings and reading time in the preview's statistics

### Changed

- The editor keeps your draft when you close Raycast
- Enter in the preview now copies (rich text by default) instead of going back; `Back to Editor` moved to `⌘E`, and Escape still goes back
- Copy shortcuts follow Raycast conventions: `⌘⇧C` copies Markdown, `⌘⌥C` copies HTML, `⌘⇧R` copies rich text
- `Clear` is now `New Document` (`⌘N`)
- Updated `@raycast/api` to 2.15, `@raycast/utils` to 2.3, `marked` to 18 and the development tooling

### Fixed

- Copied HTML no longer turns single line breaks into `<br>`, so it matches the CommonMark preview (enable the line-breaks preference to get the old behavior)
- Word counts no longer include Markdown syntax, URLs or HTML tags, and a final line break is no longer counted as a line
- Previewing an empty editor now shows an error on the field instead of doing nothing

## [1.0.0] - 2025-07-02

### ✨ Features

- Markdown editor with real-time preview
- Content statistics (characters, words, lines)
- Copy Markdown and HTML to clipboard
- Optimized text area with helpful examples tooltip
- Custom keyboard shortcuts
