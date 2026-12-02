# Voyager

Get back to your work in Voyager from Raycast.

## Requirements

- macOS with Voyager 0.15.0 or later installed.
- The Store extension connects to Voyager. Running the extension with `npm run dev` connects to Voyager Dev.

## Commands

- **Browse Entries**: browse your Voyager locations, pinned folders, and collections. Open items in Voyager, or preview, copy, move, and trash files using Raycast’s macOS file permissions. Deep link: `raycast://extensions/paakjong/voyager/browse-entries`.
- **Search Pinned Tabs**: search your pinned tabs in the same order and groups as Voyager, and open one in Voyager.

## Development

This extension lives in the `voyager-app` monorepo under `apps/raycast` as a standalone npm package.
It does not need a checkout of `raycast/extensions`.

```sh
cd apps/raycast
npm ci
npm run dev
```

Before submitting to the Store, run `npm run build` and `npm run lint`.
The Store requires npm and a committed `package-lock.json`.
