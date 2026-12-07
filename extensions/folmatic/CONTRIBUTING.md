# Contributing to Folmatic for Raycast

## Install from source

To try a change, add the extension from this folder with Raycast running:

```sh
npm run install-local
```

It installs the dependencies, builds the extension and adds it to Raycast (it runs `ray develop`
and stops it once the extension is built; Raycast keeps it, in
`~/.config/raycast/extensions/folmatic`). Run it again after pulling changes to update it. Then
set the alias in Raycast: _Settings → Extensions → Folmatic_ → `f`.

`npm run build` only checks that the extension builds (into `dist/`); it doesn't add it to
Raycast. `npm run dev` does the same as `install-local` but keeps running, reloading the
extension on every change.

## Development

```sh
npm install
npm run install-local  # build and add to Raycast, then stop
npm run dev        # ray develop, with live reload
npm run lint       # manifest, icons, ESLint and Prettier
npm run typecheck  # tsc --noEmit
npm run build
npm run publish    # opens the Raycast Store pull request
```

`typescript` is aliased to `@typescript/typescript6` so that typescript-eslint
keeps working, while `@typescript/native` provides the TypeScript 7 `tsc` that
`npm run typecheck` and `ray build` use.

A husky `pre-commit` hook runs [lint-staged](https://github.com/lint-staged/lint-staged)
over the staged files: `eslint --fix` then `prettier --write` on `.ts`/`.tsx`, and
`prettier --write` on the rest.

## Publish to the Raycast Store

Raycast's [Store guidelines](https://developers.raycast.com/basics/prepare-an-extension-for-store)
apply. Before running `npm run publish`:

- `npm run lint`, `npm run typecheck` and `npm run build` pass, and the built extension works in
  Raycast.
- `CHANGELOG.md` describes the change under `## [Title] - {PR_MERGE_DATE}`.
- `metadata/` has three to six screenshots, taken with Raycast's **Capture Window** command
  (2000 × 1250 PNG, one wallpaper for all of them, simulated data only).

`npm run publish` opens (or updates) the pull request in
[raycast/extensions](https://github.com/raycast/extensions); it copies everything here except
`.git`, `.github`, `node_modules` and `raycast-env.d.ts`. If the published copy was edited on
GitHub, run `npx @raycast/api@latest pull-contributions` first.

## How it talks to the app

Actions are `folmatic://` URLs opened with `open -b app.folmatic.Folmatic`. Values are
percent-encoded by hand in [`src/folmatic.ts`](src/folmatic.ts) because the app reads `+`
literally. The lists share one set of actions,
[`src/folmatic-actions.tsx`](src/folmatic-actions.tsx). Keep `CATALOG` in
[`src/folmatic-catalog.ts`](src/folmatic-catalog.ts) in step with the app's Help → Command
List.

## Layout

```
src/
  folmatic.ts           Config/state readers, favorites writer and folmatic:// URL builder
  folmatic-hub.tsx      The command: feature parser, menu, path completion
  folmatic-items.tsx    List items for the list features
  folmatic-app-items.tsx  Lists of the app's named things: pane layouts, rename and convert
                        presets, servers, Automation rules, the Collection
  folmatic-run.ts       The action features (everything that needs no list)
  folmatic-catalog.ts   Every app command (hand-copied), plus entries from the YAML files
  folmatic-actions.tsx  Folder/file action sets shared by the lists
  downloads.ts          Downloads-folder listing for `dl` and `latest`
  launchers.ts          Opening Folmatic and iTerm from a detached process
  paths.ts              `~` expansion and display helpers
scripts/
  install-local.mjs     `npm run install-local`: ray develop until the extension is installed
```

Raycast kills the extension's process as soon as its window closes — including
when the app you just launched steals focus. Anything that outlives that moment
(`osascript`, `open`) is therefore spawned **detached and before**
`closeMainWindow()`. Reordering those two lines is enough to make a command
silently do nothing.
