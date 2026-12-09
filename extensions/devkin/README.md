# DevKin for Raycast

[한국어](./README.ko.md)

Open DevKin tools directly from Raycast. Each command opens the matching
`devkin://` deep link in the DevKin macOS app.

For the DevKin app overview and installation instructions, see
[homebrew-devkin](https://github.com/lsh2613/homebrew-devkin).

## Requirements

- macOS with Raycast installed
- DevKin installed and opened once to register its URL scheme (DevKin 2.x requires macOS 14 Sonoma or later)

## Commands

- Byte Converter
- Length Converter
- Base Converter
- JSON Converter
- Base64 String Converter
- Base64 Image Converter
- JWT Converter
- SQL Formatter
- Text Diff
- Text Inspector
- Markdown Preview
- HTML Preview
- QR Code Converter
- Regex Tester
- Time Converter

## Run Locally

```sh
npm install
npm run dev
```

Raycast discovers the extension while the development command is running.
