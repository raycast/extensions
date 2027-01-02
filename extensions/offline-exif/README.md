# Offline EXIF & GPS Stripper

Inspect photo EXIF, GPS, camera, lens, and container metadata directly from Finder, and losslessly strip private metadata 100% offline without modifying original files.

Built by **Offline Mac Tools** with zero network calls and pure local binary parsing.

## Commands

### 1. Inspect Photo EXIF & GPS (`inspect-exif`)
- Reads your current Finder selection (or lets you choose photo files manually if nothing is selected in Finder).
- Parses EXIF, GPS coordinates (decimal, DMS, and altitude), camera make/model, lens, exposure settings, capture date, orientation, dimensions, TIFF byte order (`II` / `MM`), and container metadata segments from **JPEG**, **PNG** (`eXIf`, `tEXt`, `iTXt`), **WebP** (`EXIF`, `XMP`), and **HEIC / AVIF** (ISO 23008-12 Exif items).
- Highlights privacy status clearly: **GPS Location Found**, **Metadata Present**, or **Clean**.
- Primary action: **Strip EXIF & Save Clean Copy** writes `<name>-clean.jpg` beside the original and lets you reveal it in Finder.
- Secondary actions: **Reveal Original in Finder**, **Strip All Selected Photos**, **Copy GPS Coordinates**, and **Copy Metadata Summary**.

### 2. Strip EXIF & GPS Offline (`strip-exif`)
- One-click no-view command for currently selected Finder photos.
- Losslessly removes private metadata into `<name>-clean.jpg` copies while keeping original files untouched.
- Safely skips folders and non-JPEG files, and reports failed files separately from skipped files.
- Displays an instant HUD confirmation (`Cleaned N photo(s) offline · Originals untouched`).

## Privacy & Lossless Architecture

- **100% offline, zero network calls**: Pure TypeScript binary parsers operating strictly on local files. No analytics, no telemetry, and no remote requests.
- **Allowlist-based lossless JPEG scrubbing**: Preserves only image-decoding markers (`SOF*`, `DHT`, `DQT`, `DRI`, `DAC`, `RST*`, and all `SOS..EOI` entropy-coded scans), `APP0` (`JFIF`), `APP2` (`ICC_PROFILE` for sRGB / Display P3), and 12-byte Adobe `APP14` color transform headers. Strips every other `APPn` segment (including EXIF, XMP, IPTC, GoPro `APP6`, and C2PA/JUMBF `APP11`) as well as `COM` comments (even between progressive scans).
- **Orientation preservation without leaking EXIF**: For rotated or portrait photos (EXIF Orientation `2..8`), writes a minimal 36-byte Orientation-only `APP1` segment containing strictly tag `0x0112` so photos never appear sideways, with zero camera, GPS, date, serial, lens, or software data.
- **Trailing-data removal**: Walks every JPEG scan through to `EOI` (`0xFFD9`) and drops any appended bytes after `EOI` (such as Motion Photo video payloads).
- **Integrity validation**: Rejects truncated or malformed JPEGs missing valid `SOS`/`EOI` markers instead of writing unverified copies.
- **Originals never touched**: Clean copies are written alongside originals using exclusive file creation (`<basename>-clean<ext>`, automatically incrementing to `-clean-2`, `-clean-3`, etc. if a file already exists).

## Limitations

- Lossless binary metadata stripping currently supports **JPEG** files. **PNG**, **WebP**, **HEIC**, and **AVIF** files are supported for read-only metadata inspection.
- Requires Finder selection access (macOS Automation permission if prompted) when reading selected Finder items, or you can pick files manually inside **Inspect Photo EXIF & GPS**.

## Links

- [OfflinePhotos](https://offlinephotos.app)
- [Free Browser EXIF Viewer & Scrubber](https://offlinephotos.app/tools/exif-viewer/)
- [Offline Mac Tools](https://offlinemactools.com)
