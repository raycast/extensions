# Cuelore for Raycast

Save links, images and the open browser tab to your [Cuelore](https://cuelore.com) design library, and search it by what things look like.

## Plans

Cuelore is a paid service with a free plan. The free plan holds 100 saves in total and includes search. Pro is $10 a month (7-day free trial) and raises this to 1,000 saves a month. See [cuelore.com/pricing](https://cuelore.com/pricing).

Once a free library holds 100 saves, **Save Current Tab**, **Save Clipboard** and **Save to Cuelore** need a paid plan. **Search Cuelore** keeps working on every plan.

## Commands

- **Search Cuelore**: your library as a grid. Type what you remember ("calm onboarding", "dark finance dashboard"). Enter opens it in Cuelore; actions open the source or copy the image link.
- **Save Current Tab**: saves the page open in Safari, Chrome, Arc, Edge or Brave (through Raycast's browser extension when installed, otherwise AppleScript).
- **Save Clipboard**: saves a copied link or image.
- **Save to Cuelore**: a link with a note and a board, prefilled from the clipboard or the open tab.

## Setup

1. In Cuelore, open Settings, Developer and create a key.
2. Paste it when Raycast asks for the API key.
3. The first time **Save Current Tab** or **Save to Cuelore** reads your browser, macOS asks to let Raycast control it (Automation access). Allow it once per browser; you can change it later in System Settings, Privacy & Security, Automation.

Everything goes through Cuelore's `/api/save`, `/api/search` and `/api/boards` with that key. Searching never changes anything.
