# Codex Changelog

## [Custom Usage Metrics and Activity Chart] - {PR_MERGE_DATE}

- Choose four widget readings, change their order, and set what opens on Enter.
- Track daily token usage with the 14-day Activity Chart widget.
- See a weekly usage forecast in Usage Stats. The widget refreshes after a plan reset and marks outdated readings when a refresh fails.
- Dials no longer request recent threads. Session tokens fit on the default full-width card alongside credits and plan readings.

## [Root Search Usage Widget] - 2026-12-11

- Added the Codex Usage widget with Nested Rings, Dials, and Numbers Only styles.
- Usage Stats now shows the credit balance and monthly credit spend when available.

## [Streaming Search, Search Projects, and Bug Fixes] - 2026-12-06

- Transcript search streams results on Codex CLI 0.171 or later. Show Matches lists all message matches and opens them in context. Results refresh after archiving or renaming a thread
- Search Threads hides Guardian approval reviews by default. Use Show Guardian Reviews to include them
- Thread icons now match their source badge colors. Removed live status badges and the Needs Attention section because they could miss activity in other Codex sessions
- Added permanent thread deletion with confirmation
- Thread badges show the originating client, model version, and parent folder. Click the Git branch to copy it
- Browse Projects is now Search Projects. It shows project folders and each thread's folder in multi-folder projects. Open in Desktop is now Open in Codex, and New Thread takes an optional prompt
- Default Mode, formerly New Thread Mode, offers Codex, Work, and Chat. The extension detects the Codex CLI in current ChatGPT builds
- Show Configuration redacts credentials in MCP server URLs and command arguments. Manage MCP Servers reports tool discovery failures and stops edits if the configuration has changed since you opened it
- Usage Stats shows each reset credit's expiry, marks missing daily usage as unavailable, and warns when included usage is blocked
- Leaving a summary, switching threads, or closing Search Threads during Auto Rename stops the work in progress. Bulk Auto Rename checks Raycast AI availability up front
- Added Rex as a Terminal App choice for Resume in Terminal

## [MCP Servers, Projects, and Usage Stats] - 2026-09-08

- Added Manage MCP Servers to inspect and configure servers, reload changes, and sign in with OAuth
- Added Browse Projects to view project folders and threads, with Open in Desktop
- Added Usage Stats for rate limits, credits, and token usage
- Added New Thread from Selected Text with an optional prompt prefix, plus Codex, ChatGPT Work, and ChatGPT Chat modes for new threads
- Added full-transcript search and expanded thread lists to 1,000 recent threads
- Refined thread previews, details, icons, and folder selection, with clearer empty states and refresh feedback
- Added Browse Child Threads for subagents, automations, and maintenance threads
- Added Copy Last User Turn, Copy Last Assistant Turn, and Paste Summary actions
- Improved large-thread summaries, copying, and exports, with updated AI models
- Added Ghostty and iTerm2 support for terminal resume, detection for standalone Codex installs, and fixes for thread launching

## [Modernized Thread Management] - 2026-07-25

- Updated the Codex integration for the ChatGPT desktop app and current app-server behavior.
- Replaced the local transcript index with native transcript search and structured thread reads.
- Improved the thread search, details, fork, rename, summarize, archive, and export workflows.
- Removed the unreliable Compact Thread action.
- Added memory-safe paginated history reads so previews, summaries, copying, and exports work on newer and larger threads without exhausting the extension worker.
- Made manual refresh reload both thread metadata and the selected preview.
- Added a Paste Summary action with a Command-V shortcut.
- Redesigned the new-thread picker as a Working Directory dropdown with an explicit Custom Path option, replacing the text field that silently overrode your choice.
- Sped up the picker: Configured folders show immediately while recent thread counts load from cache and refresh, with clearer loading and error states.
- Fixed new-thread links being dropped when the ChatGPT app was closed; commands now launch the app and wait before sending the prompt and folder.
- Renamed the Default Working Directory preference and added a one-time tip pointing new users to the Working Directory Root setting.
- Reworded start confirmations for clarity (for example, "Initialized new thread with prompt").
- Reorganized the thread action menu into consistent sections with a uniform shortcut scheme, and made Archive a quick non-destructive action.
- Added Copy Last User Turn and Copy Last Assistant Turn actions.
- Polished the folder pickers: native folder selection for Custom Path and real Finder icons in place of colored dots.
- Refined the thread detail preview: User and Codex labels, attachment noise stripped, long messages truncated.
- Copy Resume Command now copies a clean "codex resume <id>" using your installed CLI.
- Refreshed the extension icon.
- Updated to the latest Raycast API for current platform compatibility.

## [Initial Version] - 2026-07-18

- Added commands for starting Codex threads and opening Codex.
- Added thread search, resume, rename, summarize, archive, unarchive, fork, compact, and export workflows.
- Added a recent and project-folder picker to the prompted new-thread command.
