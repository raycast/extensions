# Custom AI Chat Changelog

## [More Selected Text Commands] - {PR_MERGE_DATE}

- Updated Manage Commands so the detail pane follows the same field order and options as the edit form, with shared settings for the Translate, Rewrite, and Fix Writing pairs
- Added Copy, Replace Selected Text, Regenerate, and Cancel actions to every selected-text result panel, with Copy as the default action
- Added an Auto Copy Result option to Ask AI and all panel commands; off by default, it copies each generated result to the clipboard automatically
- Added a Conversation Retention option to Ask AI in Manage Commands, so old conversations can be pruned on launch (7, 30, or 90 days; Never by default)
- Added an optional Include Selected Text setting for Ask AI in Manage Commands, so a question launched from the argument bar can include the current selection (off by default)
- Added AI Summarize, AI Explain, AI Rewrite, and AI Fix Writing to work on selected text with your own model
- Added AI Rewrite in Place and AI Fix Writing in Place to replace the selected text directly, with the same safety check that cancels if the selection or app changed

## [Quick Commands and Unified Command Management] - 2026-12-23

- Added AI Translate to translate the selected text with your own model and view the result in a panel
- Added AI Translate in Place to replace the selected text with its translation directly in the original app
- Added an optional target language argument to both Translate commands, with shared settings for languages, prompt, and model
- Added a safety check before in-place replacement so the original text is never overwritten if the selection changes
- Added Manage Commands to configure all commands in one place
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
