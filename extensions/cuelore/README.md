# Cuelore for Raycast

Save links, images and the open browser tab to your [Cuelore](https://cuelore.com) design library, and search it by what things look like.

## Commands

- **Search Cuelore**: your library as a grid. Type what you remember ("calm onboarding", "dark finance dashboard"). Enter opens it in Cuelore; actions open the source or copy the image link.
- **Save Current Tab**: saves the page open in Safari, Chrome, Arc, Edge or Brave (through Raycast's browser extension when installed, otherwise AppleScript).
- **Save Clipboard**: saves a copied link or image.
- **Save to Cuelore**: a link with a note and a board, prefilled from the clipboard or the open tab.

## Setup

1. In Cuelore, open Settings, Developer and create a key.
2. Paste it when Raycast asks for the API key.

Everything goes through Cuelore's `/api/save`, `/api/search` and `/api/boards` with that key. Searching never changes anything.

## Development

```bash
cd integrations/raycast
npm install
npm run dev        # loads it into Raycast
npm run lint && npm run build
```

## Publishing to the Raycast Store

Set `author` in `package.json` to the Raycast username that owns it, then `npm run publish` (opens a pull request to raycast/extensions). Store screenshots go in `metadata/` (2000×1250 PNG).
