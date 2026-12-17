# Custom AI Chat Changelog

## [Widgets, Connection Tests and Usage Tracking] - {PR_MERGE_DATE}

- Added two Root Search widgets: Model Availability (availability ring + usage) and Usage by Provider (per-provider health), both configurable with click actions
- Added connection testing with a configurable validity window (Connection Test Validity); results are cached and shared between Manage Models, Ask AI, and the widgets
- Added per-model usage tracking (requests and tokens); provider groups can be sorted by recent use, request count, tokens, name, or config order
- Added extension preferences for Default Layout, Launch Behavior (when opened directly), Question Launch Behavior (when launched with a question), config file paths, and test validity
- Added rename-groups workflow and an Open Ask AI action from Manage Models (⌥A)
- Hardened storage: atomic writes and serialized read-modify-write for usage and test caches, so concurrent commands/widgets no longer lose updates
- Fixed: apply-to-all key edits no longer touch shared/fallback aliases; each affected model gets its own dedicated key entry
- Fixed: deleting a model no longer pops past Manage Models; empty required fields are rejected on edit; the message form closes only after a successful send
- Fixed: model ids with surrounding whitespace now match; non-string alias values fall back correctly
- Fixed: message and conversation ids are now collision-proof (UUID)
- Internal cleanup: consolidated duplicate logic into shared helpers and reorganized source files for clarity (no behavior changes)

## [Initial release] - 2026-12-01

- Chat with any OpenAI-compatible model using your own API key or local gateway
- Keep separate conversations, each with its own context
- Add, edit, and delete models directly from the extension
- Stream responses with stop and regenerate actions
