# uPic Changelog

## [Local Service Direct Upload & Destination Routing] - {PR_MERGE_DATE}

- Added streaming direct upload support via the `upic` CLI and uPic Local Service (no Apple Shortcut required when Local Service is enabled).
- Added optional **Destination Name** preference and form field to route uploads to a specific uPic destination by name.
- Clarified **Apple Shortcut Override** behavior and preserved automatic Apple Shortcuts fallback (`upic-upload.sh`) when Local Service is disabled.

## [Initial Version] - 2026-12-07

- Added **Upload Selected Files** command to upload Finder selection through uPic and copy links.
- Added **Upload Files** form command with multi-file picker, link format (`URL` / `Markdown`), and custom Shortcut selector.
- Added **Upload Clipboard**, **Screenshot & Upload**, and **Re-Host Image URL** commands via `upic://` routes.
