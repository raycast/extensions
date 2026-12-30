# Changelog

All notable changes to this project will be documented in this file.

## [Add Gemini Live Glass Overlay Dictation] - {PR_MERGE_DATE}

- Added `Toggle Live Glass Dictate` (`no-view`) with a non-activating floating translucent glass live-caption overlay powered by Google Gemini (`gemini-transcribe-live-1`) and native `AVAudioEngine` (no `sox` installation required for Gemini dictation)
- Added automatic filler-word removal, spoken self-correction cleanup, optional in-overlay raw/clean review mode, and `Paste Last Clean Dictation` / `Restart Glass Overlay Helper` commands
- Unified `Recording History` to display both live Gemini Clean/Raw dictations (with AI Re-Polish into Smart Clean, Crisp AI Agent Prompt, or Bullet List) and OpenAI audio recordings
- Made the `OpenAI API Key` preference optional so Google Gemini Live dictation can be used standalone without an OpenAI key

## [Fix crash on launch] - 2026-10-30

- Upgrade the OpenAI SDK to v7. `openai@4` loads its runtime shim through a package self-reference that store builds can't resolve, so commands failed with `Package subpath './_shims/auto/runtime' is not defined by "exports"`.

## [1.0.0] - 2025-06-10

### Features

- **Dictate Command**: Instant recording with automatic transcription
- **Recording History Command**: View and manage previous transcriptions
- **Smart Formatting**: Convert transcriptions to Email, Slack, or Report formats
- **Customizable Prompts**: Configure custom prompts for each format type
- **Multi-language Support**: 99+ languages with auto-detection
- **Advanced Configuration**: Temperature, response format, and custom prompt settings
