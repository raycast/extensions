<img src="assets/icon.svg" width="64" height="64" alt="">

# Msgvault Search

Raycast extension that searches a local [msgvault](https://github.com/kenn-io/msgvault) archive of email and messages.

## Requirements

This extension does nothing on its own. It needs msgvault installed, with at least one account synced:

1. Install msgvault, e.g. `brew install msgvault`.
2. Add and sync an account (see the msgvault docs), then check that `msgvault search 'newer_than:7d'` returns results in a terminal.
3. If msgvault is not at `/opt/homebrew/bin/msgvault`, set the **msgvault Path** preference to the output of `which msgvault`.

## Usage

- Type a Gmail-like query: `from:`, `subject:`, `has:attachment`, `newer_than:30d`, …
- **Enter** on an email exports it with `msgvault export-eml` and opens the `.eml` in Mail.
- **Enter** on an iMessage/SMS result opens it in the msgvault web UI.

## Development

```bash
npm install
npm run dev   # loads the extension into Raycast
npm run lint
```
