# Development checks

Run `npm ci`, `npm test`, `npm run build`, and `npm run lint` from this directory. Tests require Node.js 22.15+ or 24+.

Sign in with `npx ray login`, then run `npm run test:ai` for hosted AI evals. The gate builds the manifest and requires every configured eval to pass, with no skips or missing results. It exits nonzero on remote errors even when the underlying Raycast CLI exits zero, and accepts no overrides.

## Windows smoke test

Use Node.js 24 and Raycast for Windows. In the extension directory run `npm.cmd ci`, `npm.cmd test`, `npm.cmd run build -- -e dist -o dist`, then `npm.cmd run dev`. Keep the development terminal open.

- In Raycast, find **Write with ToneClone**. Verify browser sign-in and confirm the expected persona loads.
- Create or select a test preset. Check that **Manage Presets** labels the first preset Ctrl+1. In the writing form, press Ctrl+1, then Ctrl+Enter and check the editable result.
- In Notepad select synthetic text and run **Rewrite Selection in My Voice**, then reselect the result and run **Humanize Selection**. Check the output against the **After Rewriting** preference. Also check that switching apps prevents replacement.
- Verify **Train ToneClone** opens. Use a disposable persona for upload tests. For browser commands check the missing-extension prompt, then install the Raycast Browser Extension and verify the active tab on a public page.

## Selection workflow checks on macOS and Windows

1. Select a message in TextEdit or Notepad. Open ToneClone Selection Actions and verify the word count and all four choices. Try each direct command as well.
2. Reply with a specific instruction. Confirm that the edited message and correct persona are used and that copying leaves the source unchanged.
3. Open Train from Selection after using file input. Confirm text input is prefilled. Cancel without uploading, then test an edited sample with a disposable persona.
4. Choose Preview first and run Rewrite and Humanize. Check cancel, manual edits, copy, replace, and a changed selection. Check both direct and menu invocation. Restore the previous preference.
5. Clear the selection. Check manual input in Reply and Train and ensure no draft is requested on launch.

## Possible next release

- **Add Selection to StyleGuard** would prefill a phrase, let the user choose a global or persona rule and a replacement or contextual rewrite, check duplicates, and require confirmation before saving. Add narrowly scoped native OAuth access and API-key parity tests.
- **Review Selection** would show prioritized editorial suggestions and let users copy individual edits. Start with read-only feedback, disclose usage limits before submission, and test the editorial endpoint with native OAuth and API keys.
