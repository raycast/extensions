# Offline EXIF & GPS Stripper Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Added **Inspect Photo EXIF & GPS** command reading selected Finder photos (with native file picker fallback), showing camera, lens, capture date, GPS coordinates, privacy status, and container metadata segments for JPEG, PNG, WebP, and HEIC/AVIF.
- Added **Strip EXIF & GPS Offline** one-click no-view command that losslessly removes EXIF, GPS, XMP, IPTC, and JPEG comments while preserving pixel bytes and sRGB / Display P3 ICC color profiles into `<name>-clean.jpg` copies without modifying originals.
- Built 100% offline with zero network calls and zero third-party runtime dependencies beyond `@raycast/api`.
