# TextArray Changelog

## [Options, Chains and Hotkeys] - {PR_MERGE_DATE}

- The catalog grows from 860+ to 930+ tools: every tool published on textarray.com up to 2026-11-30.
- Set Options (`⌘E`): choose a tool's options, such as password length or the target case, in a form. They are saved per tool and used everywhere.
- Run TextArray Chain: save a sequence of tools, such as trim, sort, dedupe, and run it on the selection in one step.
- Transform Selection: a command without a window. Give it a tool or chain name from a Quicklink or its Default tool preference to bind any tool to a hotkey. Copy Tool Deeplink (`⌘⇧D`) builds the link.
- Generate UUID, Generate Password and Generate Lorem Ipsum: one step, no window.
- Recent tools section, and a category filter in the search bar.
- Pick Input from Clipboard History (`⌘⇧H`): run tools on one of your last clipboard items.
- New preference: deliver the results of the no-window commands by pasting or by copying.

## [More Tools, Icons and Actions] - {PR_MERGE_DATE}

- The catalog grows from 540+ to 860+ tools: every tool published on textarray.com up to 2026-11-09.
- Every tool shows its own icon, the same glyph it has on textarray.com.
- Preview Result (`⌘Y`): see the output and its tally before pasting or copying it.
- Use Result as Input (`⌘⇧I`, `Ctrl+Shift+I` on Windows): chain tools — the output becomes the next tool's input.
- Pin Tool (`⌘⇧P`): pinned tools appear in their own section at the top.
- Copy Tool Link (`⌘⇧C`): copy the tool's textarray.com address.

## [Initial Version] - 2026-08-24

- Run TextArray Tool command: search 540+ text tools and run them on the selected text or clipboard.
- Paste (`↵`), copy (`⌘C`), open on textarray.com (`⌘O`), and reload input (`⌘R`).
- Everything runs locally — no network calls.
