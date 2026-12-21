# Litterbox Changelog

## [Improve Widget] - {PR_MERGE_DATE}

- Count down the time left in the Active Uploads widget while it is on screen, and drop uploads as they expire.
- Highlight the time left in orange during an upload’s last hour, replacing the extra clock icon.

## [Add Widget] - {PR_MERGE_DATE}

- Add an **Active Uploads** widget that lists uploads that are still live above Raycast's root search, soonest to expire first.

## [Finder Uploads and Safer History] - 2026-10-13

- Add Upload Selected Finder Files on macOS, with an editable file selection and expiry before uploading.
- Check every selected file for readability, regular-file type, the 1 GB limit, and Litterbox’s prohibited extensions before starting a batch.
- Preserve successful upload links in history even if copying to the clipboard fails, and remove successful files from the current selection before a retry while preserving edits made during upload.
- Keep retries available if progress toasts fail, and report failures even when an error has no message.
- Require confirmation before clearing recent uploads, explaining that only local history is removed.

## [Initial Version] - 2026-03-23
