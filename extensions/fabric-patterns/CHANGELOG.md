# Fabric Patterns Changelog

## [Current tab, menu bar, Quicklinks and Raycast AI] - {PR_MERGE_DATE}

- Run on Current Tab (⌘T): run a pattern on the page in your browser's front tab. The page opens in the run form first, so you see what will be sent.
- Fabric Runs: an optional menu bar item that shows while a background run is going.
- Create Quicklink: save one pattern as a Quicklink, then give it a hotkey in Raycast.
- Paste and Keep Open (⇧⌘V): paste an answer and keep Raycast open to paste it again.
- Edit Pattern keeps what you type as a draft; Restore Draft (⇧⌘R) brings it back after Raycast closes.
- Raycast AI (optional): pick it as the model for a run, or ask @fabric-patterns in AI Chat to run a pattern.
- The model list loads faster: it is cached and refreshed in the background.
- Fabric Path shows its default, `/opt/homebrew/bin/fabric-ai`, when the field is blank.
- A blank Save Folder saves to `~/Documents/Fabric`, the folder it shows, instead of refusing.

## [Store screenshots and dependency update] - 2026-11-20

- New Store screenshots: the pattern list, a search, and the run form.
- The README links the Store listing.

## [Initial Version] - 2026-11-18

- Run any fabric pattern on the selection, a URL, a YouTube video or a file, with the answer copied, pasted or saved.
- Long runs in the background, with a notification when they finish.
- Manage custom patterns, strategies, contexts, sessions and configs.
- Model controls: vendor, thinking level, and a model pinned to a pattern.
- Token counts on the Result, Save As, and a per-run Save Folder.
- Chains of patterns, run as fabric workflows with live step progress.
- Update Fabric Patterns, a root-search command that fetches the newest built-in patterns.
