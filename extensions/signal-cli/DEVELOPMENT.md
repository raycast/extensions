# Development

This file, the tests, `scripts/` and the CI workflow stay in this repository. The Raycast Store gets a
copy without them (see [Publishing](#publishing)), and the README is the Store's About page, so keep it user-facing.

```sh
npm install && npm run dev
npm test                 # unit tests (a fake signal-cli stands in for the real one)
npm run test:coverage    # the same, failing below the coverage thresholds CI uses
npx tsc --noEmit && npm run lint
npx ray build -e dist -o /tmp/signal-build   # plain `ray build` replaces the dev install
SIGNAL_CLI=/opt/homebrew/bin/signal-cli npm run test:contract   # checks the real signal-cli; never touches your account
npm run demo:on          # made-up chats for screenshots (development builds only); demo:off to go back
```

- `src/signal/` holds the Signal logic: signal-cli calls, the SQLite store, setup and the demo data. It doesn't use
  Raycast, so the tests run it against a fake signal-cli in `test/fixtures/`.
- CI (`.forgejo/workflows/test.yml`) runs on Node 24 and 26. A separate job downloads the latest signal-cli release and
  checks its commands, flags, JSON-RPC methods and JSON schemas against what the extension expects.

## Publishing

The raycast/extensions repository only takes the extension itself: no tests, test tooling, dev scripts or CI.
`npm run publish` copies the whole folder it runs in, so publish from an export instead:

```sh
npm run store:export     # commit first; writes ../raycast-signal-store (a separate local git repo)
cd ../raycast-signal-store && npm run publish
```

The export leaves out `test/`, `scripts/`, `.forgejo/`, this file and `src/signal/demo.ts`, removes the test and demo
scripts and test-only dependencies from `package.json`, regenerates the lockfile and commits the result. Keep that
folder: the Raycast CLI tracks what it published there. Changes made to the Store PR come back with
`npx @raycast/api@latest pull-contributions` in the export; port them to this repository by hand.
