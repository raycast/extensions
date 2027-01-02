# Clean Agent Text Changelog

## [Keep Copied Files on the Clipboard] - {PR_MERGE_DATE}

- Running the command after copying a file no longer replaces the file with its name. You see a message that there is no text to clean, and the file stays on the clipboard.

## [Initial Version] - 2026-04-15

- Clean box-drawing characters from clipboard text
- Strip pipe borders from AI agent TUI output
- Auto-detect text vs code mode
- Text mode collapses wrapped lines into paragraphs
- Code mode preserves structure and normalizes indentation
