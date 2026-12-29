# Tailscale (tscli)

Manage your Tailscale tailnet from Raycast through the **Tailscale API**, via the local [`tscli`](https://github.com/jaxxstorm/tscli) CLI. No local `tailscale` daemon is required, so it works where the official Tailscale client's CLI is unavailable — for example a Mac whose tunnel is managed by **Surge**.

## Features

- **Devices** — list/search all devices or just yours; rich detail (machine name, FQDN and OS hostname side by side, subnet routes, posture attributes); copy Tailscale IP / MagicDNS name / SSH & Mosh commands; clear "This machine" marker on your own device; edit machine names (auto-generated from the OS hostname or custom, validated against Tailscale naming rules); enable advertised routes; expire device keys; bulk-remove disconnected devices; approve devices awaiting access when the Admin Console's Device Approval is enabled (deny/remove stays in the Admin Console).
- **Tailnet management** — DNS (MagicDNS, nameservers, search paths, split DNS), access keys, policy/ACL file (edit with a pre-edit archive and one-action rollback), tailnet settings, contacts, users, webhooks, OAuth apps.
- **Multi-tailnet** — switch the tailnet every command operates on.
- **Menu bar + widgets** — live status and device widgets with an adjustable background refresh cadence.
- **Surge data-plane (optional, read-only)** — per-peer P2P / DERP-relay / latency badges from this machine's perspective, via Surge's embedded Tailscale runtime.
- **Write Protection** — all write-type API calls are blocked by default (fail-closed); toggle at runtime when you intend to change something. Destructive actions always ask for confirmation.
- **Report Issue / Feedback** — builds a privacy-safe diagnostic context you can copy into a GitHub issue or PR. Nothing is ever uploaded automatically.
- **First-run setup guard** — if `tscli` is missing, points to a bad path, or is unauthenticated, commands open a guided checklist (copyable install/credential commands, Re-detect, links to the setup guide) instead of a raw CLI error; the tscli version baseline is verified by **Run Doctor**.

## Setup

1. **Install tscli** (≥ 0.12.0) — it is not in homebrew-core, so add its tap first:
   `brew tap jaxxstorm/tap && brew install tscli` — or another method from the [tscli README](https://github.com/jaxxstorm/tscli).
2. **Configure credentials once** so `tscli` works in a plain terminal: run `tscli config setup` (stores them in `~/.tscli.yaml`), or export `TAILSCALE_API_KEY` / `TAILSCALE_TAILNET`. GUI apps like Raycast do not inherit shell-profile exports, so prefer `tscli config setup`. The extension never reads or stores your API key — it only spawns `tscli`, so credentials stay entirely tscli's business.
3. **Grant OAuth scopes** for the management features you use: Admin console → Settings → OAuth clients. Scope requirements per feature are in [API-SCOPES.md](https://github.com/skyjia/tscli-raycast/blob/main/docs/API-SCOPES.md). A missing scope surfaces as a "not found" error — **Run Doctor** explains what to grant.
4. Optional: install Surge for macOS with CLI/external control enabled if you want the local data-plane badges.
5. **Verify:** run any device command, or the **Run Doctor** command — it checks the binary, credentials, tailnet reachability and self-device resolution. Anything wrong on a cold start opens the setup checklist. Full walkthrough: [the project README](https://github.com/skyjia/tscli-raycast#getting-started).

## Preferences

| Preference | Purpose |
|---|---|
| tscli Path | Override binary discovery (a leading `~` is expanded). |
| Tailnet Override | Pin every API call to one tailnet (`tscli -n`). |
| Self Device Name | Explicitly bind "this machine" when auto-detection is ambiguous. |
| SSH User | Username for the Copy SSH / Copy Mosh commands (`ssh user@<ip>`). |
| Background Refresh Interval | Target API cadence for Status / Menu Bar / Widgets. |
| Write Protection | Block write-type API calls by default (recommended ON). |
| Debug Logging | Log tscli arguments + adapter diagnostics to the console (never credentials). |
| Admin Console URL | Where "Open Admin Console" points. |
| Surge Data-Plane / surge-cli Path | Opt-in local P2P/relay visibility and its binary path. |

## Limitations

- Actions that need the **local daemon** are intentionally absent: connect/disconnect, netcheck, and exit-node *activation*. Use Surge or the Tailscale client for those.
- The exit-node list can be empty: tscli currently omits the exit-node flag from device records (upstream gap).
- Targets the **Personal subscription** surface; paid-plan-only logging features are out of scope.
- Single-device delete is not exposed by tscli; use **Cleanup Disconnected Devices** for bulk removal.

## Screenshots

![All Devices](media/devices.png)
![Access Keys](media/keys.png)
![Report Issue / Feedback](media/report-issue.png)
![Widgets](media/widgets.png)
![Preferences](media/preferences.png)

Screenshots are mosaic-redacted over identifying parts only (device-name suffixes, middle IP octets, email local parts).

## Feedback & source

Source, issue templates and the full feature comparison live at <https://github.com/skyjia/tscli-raycast>. Use the **Report Issue / Feedback** command to collect a safe diagnostic bundle, or open an issue/PR there.

MIT licensed. Independent community extension — not affiliated with or endorsed by Tailscale Inc. or Raycast; "Tailscale" is a trademark of Tailscale Inc.