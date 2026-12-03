# Stirling PDF for Raycast

Work on PDF files with [Stirling PDF](https://stirling.com) from the Finder selection,
on Stirling Cloud or on your own server.

> Status: v1, tested in Raycast with Stirling PDF 3.5.0, on a self-hosted server and on
> Stirling Cloud.

This extension is not affiliated with or endorsed by Stirling PDF Inc.

## Commands

| Command              | What it does                                                               |
| -------------------- | -------------------------------------------------------------------------- |
| Compress PDF         | Compresses the PDF files selected in Finder, without a window              |
| Merge PDFs           | Orders several PDF files and merges them                                   |
| Split PDF            | Splits after given pages, by size, by pages per file or by number of files |
| OCR PDF              | Makes scanned PDF files searchable                                         |
| Convert to PDF       | Converts documents, images or a web page                                   |
| Convert from PDF     | Converts to Word, OpenDocument, RTF, text, Markdown, images or PDF/A       |
| Organize Pages       | Rotates, removes, extracts or reorders pages                               |
| Protect / Unlock PDF | Adds or removes a password                                                 |
| Redact PDF           | Redacts words or regular expressions                                       |
| Sanitize PDF         | Removes JavaScript, embedded files, metadata, links or fonts               |
| Watermark PDF        | Adds a text or image watermark                                             |
| Sign PDF             | Signs digitally with your certificate or the server's                      |

Results are saved next to the original file, or in a folder you choose in the extension
preferences. The original is never overwritten. Split files and multiple images come as a
ZIP file.

## Raycast AI

Mention `@stirling-pdf` in Raycast AI to compress, merge, split, OCR, convert, organize or
watermark PDF files in plain words, or to summarize a PDF and answer questions about it.
Without a path, the AI uses the files selected in Finder. With Stirling Cloud, the AI asks
for your confirmation before sending files.

Redacting, passwords, sanitizing and signing stay in their commands, where you see every
setting.

## Setup

Choose a backend in the extension preferences. Both can be configured, and you can
switch at any time.

| Backend                                       | Server URL                         | API key    |
| --------------------------------------------- | ---------------------------------- | ---------- |
| Stirling Cloud                                | Fixed (`https://api.stirling.com`) | Required   |
| Self-hosted, login enabled (Stirling default) | Yours                              | Required   |
| Self-hosted, login disabled                   | Yours                              | Not needed |

Keys are created in Stirling under Settings > Preferences > API Keys. Each key is only
sent to its own backend.

## Privacy

- **Stirling Cloud**: the PDF files you process and the passwords you enter are sent to
  Stirling. According to its documentation, each processed file uses one credit, and very
  long or very large files can use more.
- **Self-hosted**: they are sent to your server. Use HTTPS unless the server is on your
  machine or a network you trust, because the API key travels with each request.
- **Sign PDF with Stirling Cloud**: your certificate, its private key and its password are sent
  to Stirling.
- **Raycast AI**: the text that Read PDF Text returns is sent to the Raycast AI model, even with
  a self-hosted server.

Passwords entered in forms are not stored by the extension.

## Limits

- Keep the Raycast window open while a form command runs: Raycast can stop a command
  after its window closes.
- Some tools can be disabled by the server. Web page conversion is disabled on Stirling
  Cloud.
- The Stirling PDF desktop app is not supported as a backend.

## Development

```bash
npm install
npm run dev
```

```bash
npm run lint && npm test && npm run build
```
