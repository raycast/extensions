# Bedrock

Search everything [Bedrock](https://www.brainpad.org/bedrock) indexed on your Mac: notes, PDFs, books, documents, images, screenshots, videos, audio, links, emails and files.

## Requirements

[Bedrock for Mac](https://www.brainpad.org/bedrock) must be installed. The extension runs the `bedrock` program inside Bedrock.app; it doesn't connect to the internet. If Bedrock isn't in `/Applications` or `~/Applications`, set **Bedrock CLI** in the extension's preferences to the path of the `bedrock` program.

## Search Bedrock

An empty search lists the newest items; the dropdown narrows to one type.

- A color word or `#hex` (`green`, `blue sky`, `#ff6600`) filters pictures and videos by color; the other words are searched.
- A word with `*` matches names (file name, title, URL): `*.docx` ends with .docx, `hello*` starts with hello, `*hello*` contains hello.

Return opens the item in Bedrock. For a link, ⌘↵ opens it in the browser and ⌘C copies the URL. For a file, ⌘O opens it, ⌘F shows it in Finder, ⌘Y previews it with Quick Look, ⌘C copies the file itself (paste an image or PDF into another app) and ⌥⌘C copies the path. ⇧⌘C copies the `bedrock://` link.

## Development

`npm install`, then `npm run dev`. `npm run build` writes the extension to `dist/`, which Tinycast installs with Settings → Extensions → Install → Add from folder.
