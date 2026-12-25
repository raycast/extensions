# Offline EXIF & GPS Stripper for Raycast

Inspect photo EXIF, GPS, camera, lens, and metadata segments directly from Finder, and losslessly strip private metadata 100% offline without modifying original files.

Built by **Offline Mac Tools** with zero third-party runtime dependencies beyond `@raycast/api`.

## Commands

### 1. Inspect Photo EXIF & GPS (`inspect-exif`)
- Reads your current Finder selection (or lets you choose photo files manually if nothing is selected in Finder).
- Parses EXIF, GPS coordinates (decimal, DMS, and altitude), camera make/model, lens, exposure settings, capture date, dimensions, TIFF byte order (`II` / `MM`), and container metadata segments from **JPEG**, **PNG** (`eXIf`, `tEXt`, `iTXt`), **WebP** (`EXIF`, `XMP`), and **HEIC/AVIF**.
- Highlights privacy status clearly: **GPS Location Found** vs **No GPS Found**.
- Primary action: **Strip EXIF & Save Clean Copy** creates `<name>-clean.jpg` beside the original and lets you reveal it in Finder.
- Secondary actions: **Reveal Original in Finder**, **Strip All Selected Photos**, **Copy GPS Coordinates**, and **Copy Metadata Summary**.

### 2. Strip EXIF & GPS Offline (`strip-exif`)
- One-click no-view command for currently selected Finder photos.
- Losslessly strips GPS, EXIF, XMP, IPTC, APP12, non-ICC APP2, non-color APP14, and JPEG comments (`COM`) into `<name>-clean.jpg` copies.
- Safely skips folders and unsupported/non-JPEG files with clear feedback.
- Displays an instant HUD confirmation (`Cleaned N photo(s) offline · Originals untouched`).

## Privacy & Lossless Architecture

- **100% offline, zero network calls**: Pure TypeScript binary parsers operating on local `fs` buffers. No analytics, no telemetry, no remote requests.
- **Minimal supply-chain footprint**: Zero third-party runtime packages beyond `@raycast/api` and Node built-in modules (`node:fs`, `node:path`).
- **True lossless JPEG scrubbing**: Copies `SOF`, `DQT`, `DHT`, `APP0` (JFIF), `APP2` (`ICC_PROFILE` for sRGB / Display P3), Adobe `APP14` color headers, and the entire `SOS` entropy-coded image stream byte-for-byte intact. Zero re-encoding, zero quality loss, and no color shift.
- **Originals never touched**: Clean copies are always written alongside originals using exclusive file creation (`<basename>-clean<ext>`, automatically incrementing to `-clean-2`, `-clean-3`, etc. if a file already exists).

## Local Development

```bash
npm install
npm run dev
```

### Build, Typecheck & Tests

```bash
npm test
npm run typecheck
npm run build
```

## Links

- [OfflinePhotos](https://offlinephotos.app): Offline face, pet, and text photo organizer for Mac
- [Free Browser EXIF Viewer & Scrubber](https://offlinephotos.app/tools/exif-viewer/)
- [OfflineStatements](https://offlinestatements.app): Offline bank statement PDF to Excel & QuickBooks converter for Mac
- [OfflineCopy](https://offlinemactools.com/offlinecopy/): Free offline screen/image text copy & clipboard history for Mac
- [Offline Mac Tools](https://offlinemactools.com)

## License

MIT License. Copyright (c) 2026 Offline Mac Tools.
