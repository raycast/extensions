# Development guide

## Setup

Requires Raycast and Node.js 22 or later.

```sh
npm ci
npm run dev
```

## Verification

Run `npm run check` to build the extension, check types, run Raycast lint and run unit tests.

## Architecture

Start with `src/index.ts`. The Raycast command in `src/paste-last.tsx` calls the paste workflow, which uses pure helpers and the clipboard interface.

- `src/index.ts` — Paste workflow.
- `src/paste-last.tsx` — Raycast command and API integration.
- `src/constants.ts` — Shared constants.
- `src/helpers.ts` — Pure functions.
- `src/types.ts` — Data contracts.
- `tests/` — Automated tests.

Use no more than two parameters per function. Bind shared dependencies once.
Group parameters only when they form one domain concept.
Use collection methods when they improve readability.

The Raycast Clipboard API limits access to six items. Reject limits above this value.

## Clipboard behavior

The extension calls `Clipboard.paste` once. It does not call `Clipboard.copy`,
write to a history database, or store clipboard contents.

Raycast controls temporary changes to the system clipboard and history records.
Verify clipboard and history preservation in the native application.

The text transformation preserves whitespace, duplicate items and line breaks.
The separator is optional and defaults to an empty string. The command reads and
decodes preferences during render, without storing settings in React state.
The factory binds the separator and history limit; the paste operation still
takes only count and order.
If a selected item has no text representation, the operation stops before paste.

## Manual verification

- [ ] Paste all supported counts in both orders.
- [ ] Verify saved preferences and temporary overrides.
- [ ] Verify empty, space, custom text, `\n` and `\\` separators in both orders.
- [ ] Change the separator, reopen the command, and verify the new value.
- [ ] Verify keyboard navigation.
- [ ] Verify clipboard and history preservation.
- [ ] Test invalid inputs and failure recovery.
- [ ] Check for duplicate paste operations.
- [ ] Test light and dark appearance.
- [ ] Test multiple destination applications.

## References

- [Clipboard API](https://developers.raycast.com/api-reference/clipboard)
- [List API](https://developers.raycast.com/api-reference/user-interface/list)
- [Extension best practices](https://developers.raycast.com/information/best-practices)
- [Store and UI guidelines](https://developers.raycast.com/basics/prepare-an-extension-for-store)
