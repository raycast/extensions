# Markdown Preview for Raycast

Write, paste or select Markdown and preview it in Raycast, then copy it as rich text, Markdown or HTML, or open it in your browser.

## Commands

| Command                   | What it does                                                                                                               |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **Preview Markdown**      | Opens an editor that keeps your draft between sessions. Type a line in the command's argument to preview it straight away. |
| **Preview Selected Text** | Previews the Markdown selected in the frontmost app. Opens the editor when nothing is selected.                            |
| **Preview Clipboard**     | Previews the text in the clipboard.                                                                                        |
| **Preview Markdown File** | Previews the `.md`, `.markdown`, `.mdx` or `.txt` file selected in Finder.                                                 |
| **Recent Previews**       | Lists the last 20 documents you previewed, to reopen, edit, copy or remove them.                                           |
| **Convert to Markdown**   | Turns the selected text, or the clipboard, into clean Markdown with Raycast AI.                                            |

## Preview actions

- **Copy as Rich Text** (`⌘⇧R`): paste formatted text into Mail, Notes or a document editor
- **Copy Markdown** (`⌘⇧C`) and **Copy HTML** (`⌘⌥C`)
- **Back to Editor** or **Edit in Editor** (`⌘E`)
- **Open in Browser** (`⌘O`) and **Show HTML File in Finder** (`⌘⇧F`): export a styled HTML page
- **Summarize** (`⌘⇧U`) and **Translate to…** (`⌘⇧T`) with Raycast AI

Enter runs the copy action chosen in the preferences (rich text by default). The preview's sidebar shows words, characters, lines, headings and reading time.

## Editor actions

- **Preview Markdown** (`⌘↵`). Enter inserts a new line in the text area.
- **Paste from Clipboard** (`⌘⇧V`) and **New Document** (`⌘N`)
- **Fix Markdown** (`⌘⇧F`) and **Rewrite** (`⌘⇧W`: shorter, clearer, more formal) with Raycast AI, then **Replace in Editor**

## Raycast AI

The AI actions, the **Convert to Markdown** command and the AI Chat tools need Raycast Pro. Without it they are hidden or explain why they are unavailable, and everything else keeps working.

In AI Chat, mention `@markdown-preview` to convert Markdown to HTML or to count its words, headings and reading time.

## Preferences

- **Primary Action in Preview**: what Enter copies.
- **Line Breaks**: turn single line breaks into `<br>` in copied and exported HTML, like GitHub comments. Off by default so the HTML matches the preview.
- **Sanitize HTML**: remove scripts and unsafe attributes from copied HTML. Pages opened in the browser or saved as files are always sanitized.

## Rendering

The preview uses Raycast's own CommonMark renderer, so it may not show everything that GitHub does. Raw HTML in particular is not rendered. The copied and exported HTML comes from [marked](https://marked.js.org) with GitHub Flavored Markdown: tables, task lists, strikethrough and autolinks. Use **Open in Browser** to see that version.

## Development

```bash
npm install
npm run dev    # run the extension in Raycast
npm test       # unit tests (Vitest)
npm run lint
npm run build
```

## License

MIT
