# Custom AI Chat Changelog

## [Quick Commands and Unified Command Management] - {PR_MERGE_DATE}

- Added AI Translate, a command that translates the selected text with your own model and shows the original above the streaming translation in a detail view
- Added copy, retry, and cancel actions to the AI Translate result view, so you can reuse the translation or run it again
- Added an optional target language argument to both AI Translate and AI Translate in Place; when omitted, the configured primary and secondary languages are used
- Added AI Translate in Place, a no-view command that replaces the selected text in the original app without opening a panel
- Added a safety check before in-place replacement: the original app and selected text are re-read, and the replacement is cancelled if either changed
- Added shared settings for the two Translate commands, so changing the languages, prompt, or model in one applies to both
- Added Manage Commands to configure commands in one place, grouped into Conversation, Panel Commands, and Quick Commands
- Moved Ask AI's Default Layout, Launch Behavior, and Question Launch Behavior from extension preferences into Manage Commands; set them again after updating

## [View and Model Detail Polish] - 2026-12-22

- Fixed launching Ask AI from Search with a question showing the previous conversation instead of the new one
- Fixed an issue where switching conversations while chat history was still loading could leave message sending blocked until the command was restarted
- Fixed Add Model drafts losing the selected existing API key on restore, which could create a model without a key
- Fixed restored Add Model drafts silently switching to a different API key when the saved key was no longer available
- Fixed restored Add Model drafts saving a model without a key when the saved key is unavailable; saving now requires choosing a key or explicitly selecting No API Key
- Default Layout now starts in the view you last used; All Chats and Single Chat are still available
- Manage Models now always shows a model's display name in its detail pane, even when it matches the model ID
- Documented the list/detail view toggle (⌘⇧V) and the Default Layout preference (All Chats / Single Chat / Last used) in the README

## [Widgets, Connection Tests and Usage Tracking] - 2026-12-17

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

## [Initial release] - 2026-12-01

- Chat with any OpenAI-compatible model using your own API key or local gateway
- Keep separate conversations, each with its own context
- Add, edit, and delete models directly from the extension
- Stream responses with stop and regenerate actions
