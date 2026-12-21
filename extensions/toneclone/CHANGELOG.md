# ToneClone Changelog

## [Selection Actions, Raycast AI Tools, and Windows Support] - {PR_MERGE_DATE}

### Added

- **ToneClone Selection Actions** brings reply, rewrite, humanize, and training into a single menu.
- **Reply to Selection** drafts an editable response from a selected message and optional instructions.
- **Train from Selection** opens a writing sample for review before upload.
- **Preview first** lets you edit a rewrite or StyleGuard result before replacing or copying.
- Windows support, including Ctrl shortcuts for presets.
- **Rewrite Selection in My Voice**: select text in any app, run the command, and the selection is replaced with a version in your voice. Takes optional instructions such as "shorter".
- **Humanize Selection**: remove AI-sounding words and phrases from the selected text with StyleGuard, without rewriting it. Requires a signed-in ToneClone account; global StyleGuard does not require a paid generation plan.
- **`@toneclone` in Raycast AI**: AI tools to write in your voice, rewrite text, humanize text, and list your personas.
- **Write in My Voice skill**: reusable guidance for drafting and rewriting with ToneClone in Raycast AI.
- **ToneClone MCP**: bundled server with browser OAuth sign-in for Raycast AI.
- **Default Persona** and **After Rewriting a Selection** (paste, copy, or preview) preferences.
- Direct browser OAuth sign-in with secure token storage and refresh; API keys remain an optional fallback.
- Account setup and remembered persona choices are refreshed when switching accounts.

### Changed

- Updated to Raycast API 2.18.1 and `@raycast/utils` 2.3.
- Keyboard shortcuts use Raycast’s standard shortcuts.
- Writing requests now allow up to 90 seconds before timing out.
- Reaching the monthly draft limit shows how many drafts were used, when they reset, and an Upgrade Plan action. Pro accounts are pointed to support instead.

### Fixed

- Rewrite Selection keeps source indentation and trailing newlines outside the replaced text, including when the model returns an unpadded rewrite.
- An expired plan no longer blocks global Humanize through a saved Default Persona; the result identifies global StyleGuard. Explicitly named personas still require successful resolution.
- Training file choices match the server: Markdown files are supported; unsupported RTF files are rejected before upload.
- Global Humanize skips plan-gated persona lookups when no persona is configured; account authentication remains required.
- Training input type and browser content format stay selected when the form updates, so file uploads submit as files.
- Humanize Text in Raycast AI honors the Default Persona when no persona is named.
- Selection commands preserve indentation and trailing newlines returned by ToneClone.
- Custom rewrite instructions retain fact-preservation guidance instead of replacing it.
- Trained personas no longer always show the pending icon in the training commands.
- Persona icons keep the second initial when a name has extra spaces.
- A trailing slash in a custom API URL no longer breaks requests.

## [Initial Release] - 2025-10-07

### Added

- **Write with ToneClone** - Write with AI using your trained personas for your custom voice/style
- **Write with Browser Tab Context** - Write with AI using active browser tab as additional context
- **Train ToneClone** - Upload text samples to improve your writing personas
- **Train from Browser Tab** - Train your persona using current browser tab content
- **Manage Presets** - Create and manage quick prompt presets
- **Manage Personas** - Quick access to personas management page
- **Manage Knowledge** - Create and manage knowledge cards for enhanced context

### Features

- Persona-based AI writing with custom voice and style
- Knowledge cards for additional context without repeating yourself
- Browser extension integration for seamless web workflows
- Persistent preferences and persona memory
- Domain-specific and app-specific persona preferences
- Built-in and custom persona support
- Real-time knowledge card loading and persona switching

### Security

- Secure API key storage with password field type
- API key redaction in logs for security
- Input validation and error handling
