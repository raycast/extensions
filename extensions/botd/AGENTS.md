# botd for Raycast

Follow [odonckers/conventions](https://github.com/odonckers/conventions) for the rules every odonckers repository shares. This file adds only this project's own.

A Raycast extension that is a front end for [botd](https://github.com/odonckers/botd). It speaks botd's open wire protocol over the local socket, like the `bot` CLI does, and reads nothing else of botd's.

## Layout

- `protocol/`: botd's published JSON Schema for the wire protocol, copied from the botd commit named in `protocol/SOURCE`.
- `src/protocol/types.ts`: generated from that schema by `npm run protocol`. Never edit it by hand.
- `src/protocol/`: framing, the hello, requests and subscriptions. No Raycast imports, so it runs under plain Node.
- `src/transcript.ts`, `src/shell.ts`: pure folds from snapshots and events to what the views show.
- `src/*.tsx`: Raycast commands. `src/tools/`: Raycast AI tools.

## Rules

- Only the wire protocol. No reading botd's files, database or config, and no shelling out to `bot`. If the extension needs something the protocol lacks, it goes into botd's spec first.
- To follow a new protocol version, run `npm run protocol -- --sync <botd commit>` and commit `protocol/` and `src/protocol/types.ts` together.
- An AI tool that changes anything (starts a session, sends a message, answers a decision) exports a `confirmation`.

## Commands

- `npm test`: unit tests. With `BOTD_BIN` (and `BOT_BIN`) set to botd's binaries, also runs against a real server in a temporary home.
- `npm run typecheck`, `npm run lint`, `npm run build`.
- `npm run protocol -- --check`: fails when the generated types are stale.
- `npm run dev`: load the extension into Raycast.

## Publishing

The Publish workflow, run by hand from `main`, opens or updates this extension's pull request on raycast/extensions with `ray publish`. It runs in the `release` environment, which holds `RAY_TOKEN` and `RAYCAST_GITHUB_TOKEN` (passed to `ray publish` as `GITHUB_ACCESS_TOKEN`) and needs the maintainer's approval. `CHANGELOG.md` follows Raycast's format (`## [Title] - {PR_MERGE_DATE}`), which the Store requires. Store screenshots go in `metadata/` at 2000×1250, taken with Raycast's window capture.
