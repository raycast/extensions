# ScreenOCR Changelog

## [Fix Recognize Text Freezing or Failing Silently on macOS] - {PR_MERGE_DATE}

- Added a "Recognizing…" progress notification after a screen capture. macOS can take up to a minute to prepare the accurate text model after an install or update, which previously looked like a freeze.
- Fixed `TextRecognition.CRImageReaderError error 1`: when accurate recognition fails or gets stuck, the same image is now recognized with the fast model if it supports the selected languages.
- Fixed failed screen captures being treated as cancelled, which showed no error.

## [New Preferences] - 2026-11-16

- Added `Close Raycast before selection` preference for `Recognize Text` and `Detect Barcode/QR Code` commands: Disable if you want to select an area in the Raycast window. You can still use a keyboard shortcut to not see the Raycast window.
- Added `Include Raycast window in full-screen capture` preference for `Recognize Text on Entire Screen` command.

## [Clipboard Image OCR on macOS] - 2026-10-31

- Added macOS support for **Recognize Text in Clipboard Image**, including copied image files, using Apple Vision with your recognition preferences.
- Added an **After Recognition (macOS)** option for that command: copy the text (replaces the clipboard image) or paste it into the active app and restore the original clipboard contents.
- Fixed macOS failures being copied as recognized text with a success toast. Errors now show a failure toast and nothing is copied.
- Fixed cancelling a region selection: it is now silent and leaves the clipboard unchanged, including with **Keep image in clipboard** enabled, where a stale clipboard image could previously be recognized.
- Added a "Recognizing…" progress notification while clipboard recognition runs.
- Clarified that **Keep image in clipboard** and **Play sounds** apply to screen-capture commands only.

## [Windows Support] - 2026-09-20

- Added Windows support for region, full-desktop and clipboard-image recognition using the local Windows OCR engine.
- Added installed Windows OCR-language selection with separate Windows and macOS preferences.
- Added optional paste/copy-and-paste result actions on Windows; macOS retains its existing copy behavior.
- Preserved existing command IDs and the cross-extension result shape; Windows callbacks distinguish cancellation and failure from recognized text.
- Preserved the existing macOS Swift source, recognition settings and command behavior.
- Kept barcode and QR-code recognition available on macOS with an explicit Windows limitation.

## [Fix macOS 26 (Tahoe) and macOS 27 (Golden Gate) Support] - 2026-07-23

- Fixed all commands failing with "Failed to recognize text" on macOS 26 (Tahoe) and macOS 27 (Golden Gate). The system text recognition models log diagnostics to stdout, which the extension uses to return its result, corrupting the output; recognition now runs with stdout muted.
- Fixed full-screen recognition returning no image: replaced the deprecated `CGWindowListCreateImage` with ScreenCaptureKit (`SCScreenshotManager`), capturing at native pixel resolution for better accuracy.
- Migrated text and barcode recognition to the modern Vision Swift API (`RecognizeTextRequest` / `DetectBarcodesRequest`).
- Raised the minimum macOS version to 15.0.

## [Improvements] - 2026-07-22

- Added more Apple Vision recognition languages to the primary and additional language selectors

## [Improvements] - 2026-01-19

- Added [cross-extension support](https://github.com/LitoMore/raycast-cross-extension-conventions) to enable OCR results to be used by other extensions
- Added documentation to include [cross-extension usage](docs/cross-extension-usage.md)
- Improved type safety for cross-extension callbacks by introducing `OCRResult` and `LaunchContext` types with `satisfies` validation
- Refactored code to use early returns for improved readability
- Modernized error handling using `@raycast/utils` while respecting user preferences
- Updated dependencies

## [Improvements] - 2026-01-17

- Fix caching issues

## [Improvements] - 2025-11-13

- Added option to hide toast messages
- Added option to mute shutter sound

## [Improvements] - 2025-07-13

- Added support for Arabic and Najdi languages
- Added support for detecting barcodes and QR codes

## [Improvements] - 2024-10-07

- Migrated codebase to use new Swift macros
- Replaced all HUDs with emojis with styled toast messages for user feedback
- Added list section to the `Select Recognition Languages` command
- Grouped checkbox preferences into a single section

## [Fixes & Improvements] - 2024-05-21

- Selecting an area for text recognition left the original image in the clipboard
- Users can choose whether to copy the original image to the clipboard or not

## [Improvements] - 2023-10-24

- Ignore line breaks feature
- Support for Thai and Vietnamese languages
- Custom words list
- Bug causing some languages not to work
- Formatting issues

## [Initial Version] - 2023-04-26
