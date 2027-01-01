# Multi AI Chat Changelog

## [Add Ardia Support and Recover Interrupted Saved Prompts] - {PR_MERGE_DATE}

- Choose Ardia for all chats or individual saved prompts, including ChatGPT reasoning and auto-send, Grok typing and auto-send, and Gemini Deep research.
- Fill `{browser-url}` directly from a focused Ardia web page.
- Recover within seconds when Raycast stops a command while it is reading or saving prompts, instead of failing to load saved prompts until Raycast restarts.
- Show why saved prompts could not be loaded, with a Try Again action, instead of an empty list or a missing prompt message.

## [Type Grok Prompts and Add ChatGPT Instant and Pro] - 2026-12-22

- Type prompts into Grok's message box instead of putting them in its link, which Grok answered with an error page for long prompts, and send them when Grok auto-send is on. In unsupported browsers, the prompt is copied to the clipboard to paste.
- Add Instant and Pro to the ChatGPT reasoning levels, and set the level on chatgpt.com in any interface language.

## [Add Gemini, Agent Bridge, and Prompt Options] - 2026-12-18

- Add Gemini, which types and sends the prompt after its tab opens, with an optional Deep research mode for saved prompts.
- Add an Agent Bridge command that lets local AI agents manage and run saved prompts in the background.
- Add an optional browser per saved prompt, and ego lite to the supported browsers.
- Add a `{browser-url}` placeholder to saved prompts that inserts the focused browser tab's URL through the Raycast browser extension.
- Add per-prompt ChatGPT options to choose the model and open a temporary chat.
- Add a per-prompt ChatGPT reasoning level that is set on chatgpt.com before the prompt is sent automatically.
- Add optional preferences that send ChatGPT prompts and confirm Grok's "Send this message?" dialog automatically in Chrome, Vivaldi, Brave, or Edge.
- Add Duplicate Saved Prompt and an optional hotkey label shown in the saved prompts list.
- Show a preview pane in Saved Prompts with the prompt text, destinations, input, browser, and per-service options, and search saved prompts by provider name.

## [Improve Saved Prompt Reliability] - 2026-11-10

- Prevent concurrent operations on the same Mac from reverting saved prompt edits.
- Keep prompt content and revisions consistent, including when the system clock moves backwards.
- Keep saved prompts usable locally when iCloud sync fails, with clear sync status notifications.
- Prevent duplicate prompts when retrying a save or submitting a form repeatedly.

## [Initial Release] - 2026-09-24

- Open one prompt in ChatGPT, Claude, Grok, and Perplexity using existing browser sessions.
- Choose zero to five tabs for each supported provider.
- Create reusable saved prompts with named arguments and Raycast Quicklinks.
- Select a preferred browser or use the macOS system default.
