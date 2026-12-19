# Flisk for Raycast

Free AI inside Raycast, from [Flisk](https://flisk.si). No card.

| Command             | What it does                                                              |
| ------------------- | ------------------------------------------------------------------------- |
| Translate           | Form with your selected text filled in. Copy, paste, or continue in chat. |
| Translate Selection | One keystroke: translate the selection, copy or paste it.                 |
| Ask Flisk Chat      | Send a question (or your selection) to chat.flisk.si.                     |
| Make a Website      | Describe a site; chat.flisk.si builds it and returns a live link.         |

## Setup

1. Sign in with GitHub at [inference.flisk.si](https://inference.flisk.si) and create an API key.
2. Paste it into the extension preferences.

Translation uses the free `flisk-wolf-chat` model (30 requests a minute per key).

## Develop

```bash
bun install
bun run dev      # needs the Raycast app
bun run typecheck
```
