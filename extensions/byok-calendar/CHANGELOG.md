# BYOK Natural Language Calendar Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Added **Create Calendar Event** command with multi-provider BYOK natural-language parsing (OpenAI, Anthropic, Google Gemini, OpenRouter, or custom OpenAI-compatible endpoints), zero-input visual calendar confirmation (live EventKit schedule context & conflict detection), instant keyboard adjustments, and an optional full edit form.
- Added **Quick Create Calendar Event** no-view command for instant one-shot event creation.
- Added **Create Event from Selected Text** command to parse highlighted text from any app (with safe clipboard prefill fallback).
- Added **Set Default Calendar** command to choose the default macOS or Google calendar used across all event commands.
- Built native macOS EventKit integration via Swift (`swift/EventKitBridge`) for direct two-way synced Google, iCloud, and Exchange calendars.
