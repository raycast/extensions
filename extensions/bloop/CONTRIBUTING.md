# Contributing

Thanks for helping make Bloop for Raycast better.

## Before you start

- For a bug, [open an issue](https://github.com/bloop-email/bloop-raycast/issues/new/choose) with the steps to see it.
- For a new command or a bigger change, open an issue first, so we can agree on it before you write the code.
- Small fixes, like wording, a crash or a typo, can go straight to a pull request.

## Running it

You need [Bloop.email](https://bloop.email/) with **Settings → Command Line → Let the command line use your mail** turned on, [Raycast](https://raycast.com/), and Node 22.

```bash
git clone https://github.com/bloop-email/bloop-raycast.git
cd bloop-raycast
npm install
npm run dev
```

`npm run dev` loads the extension into Raycast and reloads it every time you save.

Be careful while testing: the actions are real. Archive, trash, send and unsubscribe act on your real mail. Send test emails to yourself, and use Undo (⌘Z).

## How it works

The extension never connects to a mail server. It runs the `bloop` command line inside Bloop.email with `--json`, and Bloop does the rest. Every call to Bloop goes through `src/lib/bloop.ts`, and the shapes of Bloop's answers are in `src/lib/types.ts`. Run `bloop help` to see the commands there are.

## Before you open a pull request

- `npm run lint` passes. It's the same check the Raycast Store runs. `npm run fix-lint` fixes most of it.
- `npm run build` passes.
- If people will notice the change, add a line to `CHANGELOG.md` under a new `## [Title] - {PR_MERGE_DATE}` heading.
- Keep to the style around it: Raycast's own components, short plain words in the interface, and an Undo for anything that changes mail.

By contributing, you agree your work is released under the [MIT License](LICENSE).
