# Pinnu for Raycast

[Pinnu](https://pinnu.app) is a notes app with notes and checklists on a board. This extension
works with your notes from Raycast.

## Commands

- **Search Notes**: search titles and text, read a note, open it in Pinnu or copy it.
- **Add Note**: write a note in Markdown, or turn each line into a checklist item.
- **Add to Checklist**: type the item as the command's argument and choose the list.

## Setup

You need a Pinnu account; create one at [pinnu.app](https://pinnu.app). The first time you run a
command, Raycast opens Pinnu's approval page.
Sign in and choose Allow. There is no API key: the extension registers itself and signs in with
OAuth 2.1 and PKCE, and Raycast keeps the tokens in its secure storage.

To sign out, use the logout option in the extension's preferences. To remove the connection from
Pinnu's side, open Account → Connect AI in Pinnu and disconnect Raycast.

## Privacy

The extension talks only to Pinnu. It keeps no copy of your notes on disk and has no analytics.
Locked notes are encrypted and never returned. Images in notes are shown as links, so that nothing
is loaded from a note someone else wrote.

## Development

```bash
npm ci
npm run dev        # adds the extension to Raycast
npm run typecheck
npm test
npm run lint
npm run build
```
