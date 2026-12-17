# Feature matrix: official Raycast Tailscale extension ↔ this project ↔ tscli

> **Authoritative living document.** Update this table in the same PR that adds/removes/changes a command or its semantics — before changing code.
>
> - Official baseline: `raycast/extensions` commit `aac55db85d95e345886a7f5b331f9f36ff1fbcc3` → `extensions/tailscale`
> - tscli baseline: `v0.12.0`
>
> Verified API/CLI behaviors behind these statuses are consolidated in `CLAUDE.md` → "Ground truth".

## Legend

| Mark | Meaning |
|---|---|
| ✅ | Fully implemented — same goal, equivalent experience (different data source is not a difference) |
| 🟡 | Partial — feature kept but capability/real-time/basis weakened; reason in notes |
| 🔁 | Alternative — approximate goal, different semantics/mechanism |
| ❌ | Not implemented — unreachable via API or not scheduled; reason in notes |
| ➕ | Added by this project — no official counterpart, unlocked by tscli |
| ⚪ | Not needed — official item with no necessary counterpart here |

---

## 1. Official extension parity

### 1.1 Commands (official `commands`, 14)

| # | Official (title / name) | This project | Underlying | Status | Notes |
|---|---|---|---|---|---|
| 1 | All Devices `devices` | `devices` | `tscli list devices --all -o json` | 🟡 | Device data complete. Mullvad filter implemented (`isMullvad` via `d.tags`; tscli provides `tags`). No-op on the dev tailnet (no Mullvad/tagged devices); **unverified against real Mullvad devices**, so kept 🟡 |
| 2 | My Devices `my-devices` | `my-devices` | `list devices` + ownership filter | 🟡 | "Mine" resolved via self-device binding/heuristics (no local session concept); see CLAUDE.md self-device resolution |
| 3 | Services `services` | `services` | `tscli list services -o json` | 🟡 | Depends on tailnet Services feature; Open in Browser kept; HTTPS semantics deferred to browser |
| 4 | Switch Account `account-switcher` | `switch-tailnet` | `tscli config profiles list` + `-n` | 🔁 | Account switch → tailnet/API context switch. Remembered in-extension only; never writes `config profiles set-active` (ADR-0005) |
| 5 | Exit Node `exit` | `exit-nodes` (guided empty state) | — | ❌ | Two gaps: activation is a local-daemon action (API-unreachable); tscli Device struct lacks `advertisesExitNode` → no data source to list exit nodes. Re-evaluate to 🟡 if upstream adds the field |
| 6 | Admin Console `admin` | `admin-console` | open configurable URL | ✅ | SaaS-oriented; configurable URL preference kept |
| 7 | Status `status` | `status` | self device + settings/tailnets | 🟡 | Shows tailnet/hostname/IP/API-online (minute-level lag). No local daemon real-time state. With Surge opt-in: prepends local path summary |
| 8 | Connect `connect` | — | — | ❌ | Local-daemon action; done via Surge/connection manager UI (ADR-0004) |
| 9 | Disconnect `disconnect` | — | — | ❌ | Same |
| 10 | Toggle Connection `toggle` | — | — | ❌ | Same |
| 11 | Toggle Tailscale DNS `toggle-dns` | — | — | ❌ | Per-device NIC DNS takeover, not an API capability. Distinct from ➕ tailnet-level MagicDNS |
| 12 | Netcheck `netcheck` | — | — | ❌ | NAT/UDP probing is local-network-only. Re-evaluate if tscli adds DERP/diagnostics (ADR-0006) |
| 13 | Run Doctor `doctor` | `doctor` | tscli environment checks | 🔁 | Checks: tscli presence/version, config validity, API reachability/credentials, self-device resolution, `tscliPath`, Surge guidance |
| 14 | Menu Bar Tailscale `menubar` | `menubar` | combines 1/5/7 | 🟡 | Status/devices/exit-nodes/tailnet-switch/open-Admin; no connect/disconnect. Snapshot-first instant render (`menuSnapshot`, `· cached` label). Cadence via `refreshInterval`. With Surge opt-in: Local Data-Plane section |

### 1.2 Widgets (official `widgets`, 2)

| # | Official | This project | Status | Notes |
|---|---|---|---|---|
| W1 | Tailscale Status `connection-status` | `widget-status` | 🟡 | No local connected real-time / exit-node-in-use state; other fields equivalent. Surge opt-in adds path summary |
| W2 | Tailscale Devices `tailnet-devices` | `widget-devices` | ✅ | Online-first sort. Surge opt-in adds per-peer path badge |

### 1.3 List/detail actions

| # | Official | This project | Status | Notes |
|---|---|---|---|---|
| A1 | Copy IPv4 | copy-ipv4 | ✅ | |
| A2 | Copy IPv6 | copy-ipv6 | ✅ | `addresses[]` IPv6 item; `normalizeDevice ipv6=ips.find(!isIPv4)` (verified present) |
| A3 | Copy MagicDNS | copy-magicdns | 🟡 | Assembled from `name` (FQDN) + DNS config; consistency with official unverified |
| A4 | Run Doctor (error page) | same | 🔁 | = this project's doctor |
| A5 | Try Again | same | ✅ | |
| A6 | Copy Error | same | ✅ | Includes tscli stderr summary |

### 1.4 Preferences

| # | Official | This project | Status | Notes |
|---|---|---|---|---|
| P1 | Tailscale CLI Path | `tscliPath` (auto-discover) | ✅ | |
| P2 | CLI output buffer size | — | ⚪ | tscli JSON output is compact; not needed |
| P3 | Debug Logging | `debugLogging` | ✅ | Passes `--debug`; note credential-exposure risk (CLAUDE.md) |
| P4 | Admin Console URL | `adminConsoleURL` | ✅ | |
| P5 | Show Hostname/IP/Tailnet (×2) | kept | ✅ | |
| P6 | Menu Bar Icon | `iconStyle` | ✅ | Artwork must be original (no official assets) |
| P7 | — | `tailnetOverride` | ➕ | ADR-0005 |
| P8 | — | `refreshInterval` (10s–1h, default 1m) | ✅ | User-adjustable API cadence via adapter TTL (NFR-1); platform wake-up floor: status/menubar 1m, widgets 5m |

---

## 2. Added features (tscli increment, no official counterpart)

> Destructive operations always confirm. Write surfaces require batch-B write scopes (see API-SCOPES) and Write Protection off; "write code complete" means implemented + guard-smoke-tested, real-write acceptance pending grants.

| # | Domain | Command(s) | Underlying | Priority | Delivery | Notes |
|---|---|---|---|---|---|---|
| N1 | Device detail | `device-detail` | `get device --all` + posture + routes | P1 | ✅ | ClientConnectivity, routes, posture attributes; device invites section |
| N2 | Device writes | device-row "Manage" action group (rename/tags/routes/authorize/expiry/ip/key) | `set device …` | P2 | ✅ | All `assertWritable`; destructive `confirmAlert`. Bool flags `--flag=value`; tags form pre-fills current tags then full-replace; routes revoke is whole-device |
| N3 | Device delete | `device-cleanup` (bulk); single-device ❌ | `delete devices` (dry-run default) | P2 | 🟡 | Bulk: dry-run preview → type DELETE → `--confirm`. Single-device delete is a tscli gap (API has `DELETE /device/{id}`; upstream issue) |
| N4 | Subnet routes | `subnet-routes` | `list routes` | P1 | ✅ | |
| N5 | Auth Keys | `keys` (list/create/revoke) | `list/get/create/delete key` | P2 | ✅ | Ownership depends on credential type (tag-owned for trust credentials, user-owned for API key); see CLAUDE.md. Parity/demo only — no policy-side validation |
| N6 | Users & invites | `users` (list/detail/delete); device invites in `device-detail` | `list/get/delete users`, `list invites device` | P2 | ✅ read; delete write code complete | `list invites user` structurally unusable (/user-invites under no OAuth scope). delete-user high-risk confirmAlert; needs batch-B `users` |
| N7 | DNS (tailnet) | `dns` (overview + MagicDNS + nameservers/search-paths/split-dns edit) | `get/set dns …` | P1 | ✅ | split-dns: `domain=nameserver` lines → `set dns split-dns --replace`. `dns` write scope already granted |
| N8 | Policy / ACL | `policy-view` (+ Edit Policy + Restore Last Backup) | `get policy` / `set policy --body [--if-match]` | P1 read / P3 write | ✅ read; write code complete | Whole-file replace; pre-edit archival (`policyBackup`) + restore. Needs batch-B `policy_file` |
| N9 | Tailnet settings & contacts | `tailnet-info` (+ Edit Settings), `contacts-view` (+ Edit Contact) | `list tailnets`, `get/set settings`, `get/set contact` | P1 read / P3 write | ✅ read; write code complete | SettingsForm omits unloaded fields (no zeroing). Needs batch-B `feature_settings`/`account_settings` |
| N10 | Webhooks | `webhooks` (list/detail/create/edit/rotate/delete) | `list/get/create/set/delete webhook` | P3 | ✅ read; write code complete | Empty list = bare `null`. Needs batch-B `webhooks`; delete confirmAlert |
| N11 | OAuth Apps | `oauth-apps` (list/detail/create/edit/delete) | `list/get/create/set/delete oauth-app` | P3 | ✅ read; write code complete | `{oauthApps:[…]}` wrapper. Token creation not done. Needs batch-B `oauth_apps` |
| N12 | Posture Integrations | posture CRUD + device posture attributes | `*/posture-integration(s)` | P3 | deferred | Not implemented; backlog |
| N13 | Log delivery config | — | `get/list/set/delete logs` | out of scope | — | Paid-plan feature (log_streaming 403 billing gate; logs:network absent from Personal picker). Permanently out of scope (Personal boundary) |
| N14 | Services detail | merged into `services` Detail | `get service` | P1 | ✅ | |
| N15 | Tailnet create/delete | — | `create/delete tailnet` | not scheduled | — | Risk > benefit; Admin Console |
| N16 | Profiles | merged into `switch-tailnet` (auth-type label) | `config profiles list` | P1 | ✅ | No set/delete (avoid conflicting with user CLI habits) |
| N17 | tscli agent/completion | — | — | N/A | — | Irrelevant to Raycast |
| N18 | Surge local data-plane | badges in status/menubar/device-detail/widgets (read-only) | `surge-cli proxy-runtime-status Tailnet --raw` | P2 | ✅ | Explicit opt-in `surgeDataplaneEnabled` (default off, spawn-sealed). "this machine ↔ peer" semantics only; join key nodeId. ADR-0007 |
| N19 | Write Protection | adapter fail-closed guard + `write-protection` command | extension-only | P1 | ✅ | Default ON; LocalStorage override + preference default; all writes inherit |
| N20 | Feedback & diagnostics | `report-issue` (+ ErrorList "Report Issue / Feedback" action) | read-only context gather | P2 | ✅ | Privacy-safe diagnostic context (versions/OS/WP/Surge state + error kind & sanitized command) to copy into a GitHub issue/PR; nothing auto-uploaded (NFR-5). GitHub issue/PR templates + English repo topics. FR-B10. **Real-machine accepted in Raycast 2026-12-18** (privacy-safe Detail + Copy/GitHub actions render correctly; no identifiers leaked) |

## 3. Summary

| Status | Count | Items |
|---|---|---|
| ✅ | 12 | #6, W2, A1, A2, A5, A6, P1, P3, P4, P5, P6, P8 |
| 🟡 | 7 | #1, #2, #3, #7, #14, W1, A3 |
| 🔁 | 3 | #4, #13, A4 |
| ❌ | 6 | #5, #8, #9, #10, #11, #12 |
| ⚪ | 1 | P2 |
| ➕ pref | 1 | P7 |

> 30 parity points (14 commands + 2 widgets + 6 actions + 8 prefs); 28 official-corresponding (P7/P8 added), incl. 6 ❌ (local-connection surface API-unreachable, ADR-0004). §2 lists 17 ➕ feature domains (N1–N12, N14, N16, N18, N19, N20; N13 out-of-scope, N15 not scheduled, N17 N/A).

## 4. Tracking triggers (ADR-0006)

| Observation | Baseline fact | Trigger action |
|---|---|---|
| tscli adds DERP/netcheck capability | none in 0.12.0 | re-evaluate #12 |
| tscli adds local connection control | none (pure API) | re-evaluate #8/#9/#10/#11 |
| tscli exposes `advertisesExitNode` | Device struct lacks the field | re-evaluate #5 to 🟡 (upstream issue drafted) |
| tscli adds single-device delete | `delete device` only invite/posture/routes | re-evaluate N3 single-delete |
| Official extension changes | aac55db = 14+2+8 | add rows, set status |

> Verified measurement details (device JSON shape, scope-404 behavior, Surge data-plane fields, self-device resolution) live in `CLAUDE.md` → "Ground truth" to avoid duplication.
