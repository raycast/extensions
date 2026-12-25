# Offline EXIF & GPS Stripper Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Added **Inspect Photo EXIF & GPS** command reading selected Finder photos (with native file picker fallback), showing camera, lens, capture date, orientation, GPS coordinates, privacy status, and container metadata segments for JPEG, PNG, WebP, and HEIC/AVIF.
- Added **Strip EXIF & GPS Offline** one-click no-view command using allowlist-based lossless JPEG scrubbing that preserves pixel scans, sRGB / Display P3 ICC color profiles, and EXIF orientation (via a minimal Orientation-only segment) while removing all private APPn metadata, inter-scan comments, and trailing data after EOI into `<name>-clean.jpg` copies without modifying originals.
- Built 100% offline with zero network calls.
