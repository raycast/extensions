# Fabric Patterns Changelog

## [Safer file runs and chain drafts] - {PR_MERGE_DATE}

- Run Again, Change Options… and the run form check an image or recording again before sending it. If it's gone, or is now a link to another file or a text file, it isn't sent. A text file named like an image or recording is also refused when you first choose it.
- Fabric History, the Fabric Runs menu and the widget always show the answer the run gave, even if the saved file was edited or replaced since. Open Answer File still opens the saved file.
- A chain's draft now has much more room for its steps' own inputs. A chain too big to keep as a draft says so in the list. Chain drafts are now files in the extension's support folder.
- With Raycast AI as the Default Model, long variable values now count toward what fits, so such a run goes to fabric's default instead of failing.

## [Fabric Runs widget, Run Again and menu bar actions] - 2026-12-28

- New widget, Fabric Runs: your running and newest runs at the top of Root Search, with Copy to Clipboard as each answer's first action. Add it with Raycast's Manage Widgets command.
- Run Again (⌘R): on a finished answer, run the pattern once more on the same input, or choose Change Options… to open the run form with everything filled in. In Fabric History, Run Again… opens the run form with a past run's settings. On a failed run with no answer to copy and no fix to offer, ↵ now runs it again.
- Fabric Runs: each run in the menu now opens a submenu, so you can copy, paste, open, run again, stop or delete it without opening Raycast. Open in Fabric History, which a click on a run used to do, is in the submenu.
- Fabric Runs: when an action can't finish, a short message says so, instead of a "!" on the menu bar icon.
- Manage Fabric opens on the kind you last looked at, and its search also finds descriptions, chain steps and config models. When nothing matches, New keeps the name you typed.
- Drafts: strategies, contexts, configs and chains now keep unsaved work for 7 days too, as patterns already did. Restore Draft (⇧⌘R) brings it back. While an earlier draft is on offer, new typing isn't kept as a draft until you restore it. A pattern's draft now keeps its name too.
- New setting, Show Fabric Patterns in Menu Bar, at the top of the extension's settings: turn the Fabric Runs menu on or off there.
- Fabric Runs: Recent keeps your newest runs in order when the clock changes or you travel.
- Numbered lists and the code inside them show as written in more cases: code-only steps, nested countdowns, "5)" markers, tabs. Lists numbered all 1s count 1, 2, 3.
- With Raycast AI as the Default Model, text too long to fit beside a long pattern runs on fabric's default instead of failing.

## [Current tab, menu bar, Quicklinks and Raycast AI] - 2026-12-10

- Run on Current Tab (⌘T): run a pattern on the page in your browser's front tab. The page opens in the run form first, so you see what will be sent.
- Fabric History (was Show Background Runs): every run from the last 7 days, including the ones you run in Raycast, with a filter for where each one ran. Each run is named by the start of its answer, so runs of one pattern are easy to tell apart. Answers of runs in Raycast are now kept for 7 days too; Delete Run and Clear History remove them sooner.
- Times show in 24-hour form (13:33), in Fabric History's rows and details and in Edit Pattern's drafts.
- Fabric Runs: an optional menu bar item that lists running background runs and your recent finished ones (5, 10 or 20, all runs or background only).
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
