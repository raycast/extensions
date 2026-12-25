# Pocketry for Raycast

Search and paste from your [Pocketry](https://pocketry.app) clipboard history without leaving Raycast, and send text to Pocketry as a suggestion.

**Pocketry is a paid Mac app:** free for 14 days, then a one-time purchase (currently $19, no subscription). After the trial ends, this extension can no longer read your history until you buy Pocketry. See pricing: https://pocketry.app/#pricing

It talks only to the Pocketry app on your Mac, through the `pocketry-cli` tool inside the app. Pocketry decides what is shared: text entries only, never hidden secrets, pictures or files, and only after you approve "Raycast" in Pocketry.

## Setup

1. Install Pocketry and turn on **Settings > Share history with other apps**.
2. Run any command here. Pocketry asks you to allow "Raycast" once (for an hour or 30 days; you can limit it to pinned entries or one collection, or ask every time).

If Pocketry is not in `/Applications`, choose where it is in the extension's preferences (**Pocketry Location**).

## Commands

- **Search Clipboard History**: type to search (words and meaning), then ⏎ to paste or ⌘⏎ to copy. ⌘D shows the full text.
- **Recent Copies**: the last 50 text copies.
- **Paste Latest Copy**: pastes the most recent text entry into the app in front.
- **Suggest Entry**: sends text to Pocketry. It appears in the Pocketry window with Add and Add-and-copy buttons; nothing is saved until you choose one.
