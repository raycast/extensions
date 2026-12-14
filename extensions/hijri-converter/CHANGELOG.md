# Hijri Converter Changelog

## [1.1.0] - {PR_MERGE_DATE}

- Fixed day selection and validation across Hijri month and year changes, including 30 Shaban and 29 Ramadan 1448. Thanks to @cnkbekir for the report and feature ideas.
- Added Islamic Days with eight observances, countdowns, multilingual search, and calendar import.
- Added a Hijri Date widget, upcoming observances in the menu bar and Today view, and highlights in the 14-day calendar.
- Added optional offline Diyanet dates for Türkiye and named the calendar used in the conversion preview.
- Corrected civil estimates outside the Umm al-Qura table and rejected Gregorian dates before the Hijri epoch.
- Added Arabic and Persian year input, a Reset to Today action, and distinct menu bar month abbreviations.

## [1.0.2] - 2026-01-28

- Expanded valid Hijri year range (removed upper cap; now supports any year ≥ 1).
- Strengthened date validation and error handling for Hijri and Gregorian inputs.
- Refined the "Show Today's Date" layout with clearer presentation and shortcuts.
- Updated menu bar refresh interval to 1 hour.
- Updated extension icon and refreshed metadata screenshots.

## [1.0.1] - 2025-12-22

- Improved Menu Bar: Added 1-minute automatic refresh interval to ensure the date stays accurate without manual clicks.

## [Initial Version] - 2025-12-14

- Added Convert Hijri to Gregorian command with live preview
- Added Convert Gregorian to Hijri command with live preview
- Added Show Today's Date command with side-by-side comparison
- Added View Hijri Calendar command showing 14 upcoming days
- Added Menu Bar command for quick Hijri date access
- Auto-copy results to clipboard on submit
- Form defaults to today's date for convenience
