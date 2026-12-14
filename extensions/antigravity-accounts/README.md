# Antigravity Accounts

Switch between Google Antigravity accounts, sign in new ones, and check each account's quota — all from Raycast, without a terminal.

## Features

- **Switch account** — swaps the CLI credential and the Desktop profile, then restarts Antigravity with the new account.
- **Quota at a glance** — 5-hour and 7-day remaining quota per account, colour-coded, with reset countdowns.
- **Quota detail** — progress bars per model group, with exact reset times.
- **Add or sign in accounts** — snapshot the current Antigravity session, or run the Google OAuth flow inside Raycast and paste the authorization code.
- **Works offline for switching** — only quota needs network access.

## Commands

| Command | What it does |
|---|---|
| **Switch Account** | Lists saved accounts with quota, switches on ↵, and shows quota detail from the action panel. |

## Requirements

- Raycast on macOS or Windows.
- Antigravity Desktop or the `antigravity-cli` installed.
- A working proxy if Google is not directly reachable from your network (set it in the extension preferences).

On first use the extension downloads the matching `agy-auth` build from the official [GitHub releases](https://github.com/fikrilal/agy-auth/releases), verifies it against checksums pinned in the source, and caches it locally. `agy-auth` is MIT-licensed.

Sign-in runs through a small Node.js helper so the same flow works on macOS and Windows. If Raycast cannot find a Node.js runtime (common on a fresh Mac), install Node.js or run `agy-auth login` in Terminal once.

## Setup

1. Install Antigravity Desktop (or `antigravity-cli`) and sign in at least once.
2. Install the extension.
3. If quota fails with `network`, open the extension preferences and set **Proxy** (e.g. `http://127.0.0.1:7890`). When empty, the system proxy is detected.
4. Optional: pick **agy-auth Binary** or **antigravity-cli Binary** if they are not auto-detected.

## How accounts are stored

Credentials are managed by `agy-auth` under `%APPDATA%\agy-auth`, encrypted with AES-256-GCM. The extension never reads or transmits tokens itself; it only renders the JSON that `agy-auth` returns.

## Credits

- [agy-auth](https://github.com/fikrilal/agy-auth) — account storage, switching, and quota lookup.
- Icons: Raycast built-in icon set.
