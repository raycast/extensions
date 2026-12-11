# Tests

The tests run on Node's built-in test runner and type stripping, so they need no extra packages:

```bash
npm test
```

`setup.mjs` lets a test import the extension's TypeScript sources directly and swaps `@raycast/api` for the stand-in in `mocks/`, because the real one only works inside Raycast. Everything under `src/lib` and `src/storage` is written to run without Raycast. What the commands do when an action is taken lives in `src/services` and is tested against the stand-in, which records the toasts and alerts a command asks for. The React components only tie those together and are not rendered here.

## Recorded behavior

`fixtures/legacy-golden.json` holds what the version published in the Raycast Store produced for the inputs in `fixtures/legacy-input.ts`: the file name for each title, the exact bytes of each Markdown file, what the parser reads back, and the result of a folder sync. Tests compare the current code against it, so a change to any of these shows up as a failing test. Change that file only on purpose, and say why in the commit.
