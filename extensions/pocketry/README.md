# Pocketry for Raycast

Search and paste from your [Pocketry](https://pocketry.app) clipboard history without leaving Raycast, and send text to Pocketry as a suggestion.

It talks only to the Pocketry app on your Mac, through the `pocketry-cli` tool inside the app. Pocketry decides what is shared: text entries only, never hidden secrets, pictures or files, and only after you approve "Raycast" in Pocketry.

## Setup

1. Install Pocketry and turn on **Settings > Share history with other apps**.
2. Run any command here. Pocketry asks you to allow "Raycast" once (for an hour or 30 days; you can limit it to pinned entries or one collection, or ask every time).

If Pocketry is not in `/Applications`, set the `pocketry-cli` path in the extension's preferences (Pocketry's Settings has a "Copy command path" button).

## Commands

- **Search Clipboard History**: type to search (words and meaning), then ⏎ to paste or ⌘⏎ to copy. ⌘D shows the full text.
- **Recent Copies**: the last 50 text copies.
- **Paste Latest Copy**: pastes the most recent text entry into the app in front.
- **Suggest Entry**: sends text to Pocketry. It appears in the Pocketry window with Add and Add-and-copy buttons; nothing is saved until you choose one.

## Developing

```
npm install
npm run dev
```

`npm run build` type-checks and bundles without Raycast open.
