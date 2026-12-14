# Paste N

Paste the N text items from Raycast Clipboard History in one action.

## Use

1. Enable Raycast Clipboard History.
2. Open **Paste Last N Items**.
3. Select the number of items and press Return.

## Paste order

Set **Default Paste Order** in Raycast Settings → Extensions → Paste N.

- **Oldest First**: paste items in the order in which you copied them.
- **Newest First**: paste the most recent item first.

Press `⌘ P` to change the order for the current command.

## Item separator

Set **Item Separator** in Raycast Settings → Extensions → Paste N.

Leave empty to join items without a separator. Enter a space, comma, or custom text.
Use `\n` for a newline and `\\` for a literal backslash.
Reopen the command after changing settings.

## Notes

- If an item has no text, Paste N stops without pasting.
- Paste N does not store clipboard data or send it to external services.

## Constraints

- The Raycast Clipboard API provides access to the six most recent clipboard history items.
- Clipboard history can change during a paste operation.

[Development guide](DEVELOPMENT.md)
