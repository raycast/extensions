# PurePT

Monitor and control [PurePT](https://github.com/meqiangxu/PurePT) directly from Raycast using the bundled `purept` CLI binary (`PurePT.app/Contents/Helpers/purept`) and `purept://` deep links, with passkeys and session cookies redacted across all outputs.

## Setup

1. Install [PurePT](https://github.com/meqiangxu/PurePT/releases) on macOS (or via Homebrew: `brew install --cask meqiangxu/tap/purept`) and configure at least one server profile in the app.
2. Optionally configure the extension preferences in Raycast:
   - **purept CLI Path**: Custom path to the `purept` binary (defaults to `/Applications/PurePT.app/Contents/Helpers/purept`, `~/Applications`, Homebrew, or `PATH`).
   - **Default Server**: Server profile name or UUID to target by default (leave blank to use PurePT's active profile).

## Commands

- **PurePT Status** (`status`): View live upload/download speeds, PT Safe Mode status, Turtle Mode state, torrent counts, and H&R countdown timers.
- **PurePT Tracker Errors** (`errors`): Inspect diagnosed tracker and local torrent errors with passkeys and credentials redacted.
- **Toggle PurePT Turtle Mode** (`toggle-turtle`): Toggle Alt-Speed without modifying DHT, PEX, or LPD settings.
- **Re-Announce Errored Torrents** (`reannounce-errors`): Run a rate-limited tracker re-announce for errored torrents on the active server.
- **Add Torrent to PurePT** (`add-torrent`): Add a `magnet:?`, `http://`/`https://`, or local `.torrent` file via `purept add` (with PT Safe Mode verification when enabled and unpaused), or open `magnet:?` / HTTP(S) links in the PurePT app via `purept://add`.

## Keychain Access

On standard Homebrew and GitHub Release builds of PurePT, server RPC passwords are stored in your macOS login Keychain. If Raycast commands report `errSecInteractionNotAllowed (-25308)` when reading credentials created by PurePT:

1. Open Terminal and run `/Applications/PurePT.app/Contents/Helpers/purept status` (substitute your configured **purept CLI Path** if different, and append `--server "<name|id>"` for a non-active profile).
2. Click **Always Allow** in the macOS Keychain prompt (or add the `purept` executable under **Keychain Access → `PurePT Server RPC Password` → Access Control**).
3. Re-authorize after upgrading PurePT if macOS prompts again.
