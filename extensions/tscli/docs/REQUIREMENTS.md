# Requirements

Upstream: [README](../README.md) · Feature baseline: [COMPARISON.md](COMPARISON.md) · Decisions: [adr/](adr/) · Scopes: [API-SCOPES.md](API-SCOPES.md)

## 1. Problem

**Primary scenario (why this exists):** the user's Mac has its Tailscale tunnel managed by **Surge**, so no usable official `tailscale` CLI session exists. The official Raycast Tailscale extension (every command spawns the `tailscale` CLI) cannot work here.

**Solution:** use [tscli](https://github.com/jaxxstorm/tscli) (a CLI wrapper over the Tailscale HTTP API) as the single data/operation channel, wrapping local `tscli` calls in Raycast commands that benchmark against the official extension (commit `aac55db`) and add API-management capabilities the official extension lacks.

**Core tension:** the official extension ≈ "local connection surface + read-only device views"; tscli ≈ "API management surface". Consequently:
- Local connection capabilities (connect/disconnect/toggle/toggle-dns/netcheck/exit-node activation/local live state) are **unreachable via the API** → accepted as absent, explicitly marked (ADR-0004).
- API management capabilities (ACL/DNS/keys/users/webhooks/…) are **absent from the official extension** → this project's added value (ADR-0002).

## 2. Goals and non-goals

### Goals

| # | Goal | Acceptance |
|---|---|---|
| G1 | Parity with the official extension: all benchmarkable items (✅/🟡/🔁) delivered | COMPARISON §1/§3 statuses verified, no unscheduled leftovers |
| G2 | Maintain the per-feature matrix as a living doc, tracked both ways (official ↔ this, tscli ↔ this) | matrix carries baseline commit/version + update triggers |
| G3 | Works out-of-the-box under Surge; only prerequisite is tscli configured with credentials | doctor gives actionable guidance when credentials are missing/invalid |
| G4 | Deliver tscli management increments in phases (N1–N12, N14, N16, N18, N19, N20; N13 out of scope, N15 unscheduled, N17 n/a) | milestones M2–M4 |
| G5 | Sustainable evolution: mechanical diff inventory on tscli upgrade | ADR-0006 tracking process |

### Non-goals

- ❌ Do not restore/replace local connection control (no driving Surge, no installing tailscaled, no local netcheck replica).
- ❌ Do not bypass tscli to call the Tailscale HTTP API directly (single-channel constraint, ADR-0003).
- ❌ Do not store or manage API keys in the extension (reuse tscli's config).
- ❌ No ultra-high-risk operations like `create/delete tailnet` (N15 unscheduled).
- ❌ **Personal-subscription scope only:** capabilities exclusive to paid/enterprise plans are out of scope (anchors: log-streaming endpoint 403 `feature not available on current billing plan`; Network flow logs absent from the scope editor). Mark such items "out of scope", not "to implement".
- ❌ Store publication is not a prerequisite for M0–M3 (it is an M4 topic, including naming/icon compliance).

## 3. Users and scenarios

| Role | Scenario | Frequent commands |
|---|---|---|
| Daily operator (primary) | check device online status, copy IP/MagicDNS, confirm active tailnet | devices / my-devices / status / menubar |
| Tailnet admin | generate ephemeral auth keys, view/edit DNS/split/ACL, manage retired devices | keys / dns / policy / device management |
| Troubleshooter | verify tscli credentials/connectivity after a machine/network change; understand why there is no Connect command | doctor / admin-console |

Environment: macOS + Raycast; tscli ≥ 0.12.0; tailnet is Tailscale SaaS.

## 4. Functional requirements

Per-item status and underlying mapping live in [COMPARISON.md](COMPARISON.md); this lists requirements and priorities.

### FR-A — parity group (M1, P0)

- **FR-A1** `devices`: list all tailnet devices (Mullvad exit-node semantics excluded), online/offline, OS, IP; row actions Copy IPv4/IPv6/MagicDNS, Open Admin. (🟡 — the Mullvad filter via `tags` is functional but unverified against real Mullvad devices; see COMPARISON #1.)
- **FR-A2** `my-devices`: devices filtered by "this machine's hostname → owning user". (🟡)
- **FR-A3** `services`: tailnet services list + Open in Browser. (🟡)
- **FR-A4** `switch-tailnet`: list tscli profiles' tailnets, switch the extension session's active tailnet (in-memory; does not write the CLI global config). (🔁)
- **FR-A5** `exit-nodes`: list devices usable as exit nodes; **view/copy only**, no activation. (❌ — tscli drops `advertisesExitNode`, no data source; command kept as a guided empty state, COMPARISON #5.)
- **FR-A6** `admin-console`: open a configurable Admin URL. (✅)
- **FR-A7** `status`: menu-bar command showing tailnet/hostname/IP/API-online, fields preference-controlled; cadence = `refreshInterval` (default 1m; wake-ups bounded by the 1m platform tick, cache hits within TTL = zero API). (🟡)
- **FR-A8** `doctor`: six-item tscli environment self-check (COMPARISON #13), fix guidance on failure. (🔁)
- **FR-A9** `menubar`: menu-bar item (status/devices/exit nodes/tailnet switch/open Admin). (🟡)
- **FR-A10** widgets: `tailnet-devices` (✅), `connection-status` (🟡).
- **FR-A11** generic error view: Try Again / Copy Error / jump to doctor. (✅)

**Explicitly not done** (official has them, this project ❌): `connect`, `disconnect`, `toggle`, `toggle-dns`, `netcheck` (COMPARISON #8–#12).

### FR-B — management increments (M2/M3, P1–P3)

- **FR-B1** device detail + read-only lists: `device-detail`, `subnet-routes` (N1/N4, P1).
- **FR-B2** DNS views + editing: `dns-overview/nameservers/search-paths/split/magicdns-toggle` (N7, P1; edits P2).
- **FR-B3** read-only admin views: `tailnets-list`, `tailnet-settings-view`, `contacts-view`, `profiles-view` (N9/N16, P1).
- **FR-B4** auth keys: list/get/delete (P1 read) → create (P2, default ephemeral + risk confirmation) (N5).
- **FR-B5** policy/ACL: `policy-view` (P1) → `policy-edit` (P3, pre-edit archival) (N8).
- **FR-B6** device writes + delete: rename/tags/routes/authorize/expiry/ip/key (N2, write-protection + confirmAlert) + bulk `device-cleanup` (N3: native dry-run preview → type DELETE → `--confirm`, triple gate). Single-device delete is a tscli 0.12 gap (❌ upstream, not worked around).
- **FR-B7** users/invites: users list/detail/delete, invites (P2). `list invites user` (`/user-invites`) is structurally unavailable (no OAuth scope); device invites fold into device-detail.
- **FR-B8** webhooks/oauth-apps/posture (N10–N12; **N13 log-delivery config out of scope** — Personal boundary). Posture integrations (N12) deferred.
- **FR-B9** Surge local data-plane state (N18, P2, [ADR-0007](adr/0007-surge-local-dataplane-channel.md)): explicit opt-in `surgeDataplaneEnabled` (default false = zero probes, zero UI); when on, read-only local live state, per-peer P2P/relay/latency, home DERP/netcheck (source forced "local (Surge)", semantics limited to "this machine ↔ peer"); empty state + guidance when Surge absent. No new commands, no Surge writes. (✅)

- **FR-B10** feedback & diagnostics (N20, P2): a `report-issue` command + an ErrorList "Report Issue / Feedback" action that collect a **privacy-safe** diagnostic context (extension/tscli/Raycast/OS versions, Write Protection & Surge opt-in state, tailnet-scope kind, error kind + sanitized tscli subcommand) for the user to **copy** into a GitHub issue/PR. **Nothing is uploaded automatically** (NFR-5); real identifiers (tailnet name, device IDs/names, IPs, emails, keys/tokens) are excluded — raw error text/stderr stays in the local "Copy Error"/doctor diagnostics for manual redaction. Backed by GitHub issue forms (bug/feature), a PR template, and English repo topics.

### FR-C — cross-cutting

- **FR-C1** all tscli calls go through `src/api/tscli.ts`: argv-array construction (no injection), `-o json` parsing, stderr/exit → unified error model (`binary-missing|auth|bad-request|not-found|rate-limit|network|parse|version|write-blocked|unknown`). (ADR-0003)
- **FR-C2** `tscliPath` preference + auto-discovery (`which tscli` → `/opt/homebrew/bin/tscli` → `/usr/local/bin/tscli`).
- **FR-C3** destructive operations (delete/set) require confirmation, with impact and reversibility in the copy.
- **FR-C4** sensitive values never in command output/logs (API key absent; `config show`-type output redacted). tscli `--debug` dumps the Authorization header — never log credentials.
- **FR-C5** **Write Protection**: global write guard, **default ON (fail-closed)** — when on, every write API call is rejected at `assertWritable` before spawning; off allows writes. Toggled via the `writeProtection` preference (default) and the `write-protection` command (LocalStorage override, with "reset to preference"); command state wins. UI shows current state (keys/dns lock rows, menubar status line, doctor check). Reads unaffected. (➕ official lacks this, N19)

## 5. Non-functional requirements

| # | Requirement | Notes |
|---|---|---|
| NFR-1 | API quota/throttle | official menubar polls 10s; this project defaults ≥60s with in-flight dedup. List commands fetch the whole tailnet in one call (no N+1). Background cadence via `refreshInterval` (10s–1h, default 1m) through the adapter cache TTL, covering status/menubar/widgets |
| NFR-2 | latency/cache | cross-network API calls ~300ms–2s: lists use loading states; status/menubar cache the last success and label "stale" age |
| NFR-3 | transparent freshness semantics | data differing from the official "local live state" (`lastSeen` minute-granular, no daemon state) must be perceivable in the UI (badge/tooltip/doc), never silently degraded (ADR-0004) |
| NFR-4 | compatibility matrix | macOS only; tscli ≥ 0.12.0 syntax baseline; JSON fields verified via `tscli … -o json` (`--all` controls field richness) |
| NFR-5 | no telemetry, zero credential storage | no credentials in Raycast preferences; state prefs hold only tailnet name, paths, display toggles |
| NFR-6 | version-compat warning | doctor/adapter warn "upgrade tscli" on version < 0.12.0 or JSON parse failure, never silent |
| NFR-7 | maintainability | thin command entries (fetch + render), logic in adapter/components; matrix update in every PR checklist (ADR-0006) |

## 6. Milestones

| Milestone | Content | Exit condition |
|---|---|---|
| **M0** ✅ | init: README / requirements / matrix / ADRs / git repo | docs + ADRs reviewed |
| **M1** ✅ | skeleton + all FR-A (parity) + FR-C1/C2; real-tailnet field verification | implementable parity commands + menubar + error view usable; matrix statuses verified |
| **M2** ✅ | FR-B1–B4 + widgets (FR-A10) + policy-view/tailnet-info (P1 read); contacts-view | P1 read-only management surface complete; widgets in the Raycast widget panel |
| **M3** ✅ **closed** | FR-B5–B8 writes (with confirmation system) + FR-B9 (Surge opt-in). Delivered: device writes + bulk cleanup (N2/N3), Surge data-plane (N18, real-machine accepted), Write Protection (N19), all read surfaces (N6/N7/N9/N10/N11), and the write code for policy-edit (+archival) / users-delete / webhooks·oauth-apps CRUD / settings·contacts. **Deferred:** N12 posture-integration CRUD. **Pending:** real-write acceptance of the batch-B write surfaces, awaiting user scope grants (API-SCOPES) | destructive ops carry confirmation + archival ✅; FR-B9 three-state semantics verified on real machines ✅; batch-B write acceptance pending grants |
| **M4** (in progress) | polish + (optional) publication: icon/naming compliance, English-default docs (Chinese kept for user-facing README only), versioned CHANGELOG (SemVer; the Raycast Store manages published build versions — the extension schema defines no `version` field, so none is added to package.json); community participation: GitHub issue forms + PR template, English repo topics, and the `report-issue` feedback/diagnostics channel (FR-B10, privacy-safe copy-only context) | if publishing to the Store: personal owner, avoid official art assets |

## 7. Constraints and dependencies

- **Runtime:** Raycast (macOS), local tscli binary, tscli-side credentials (`~/.tscli.yaml` or `TAILSCALE_API_KEY`/`TAILSCALE_TAILNET` env).
- **Authorization:** required scopes declared per-feature in [API-SCOPES.md](API-SCOPES.md); capability surface trimmed to the Personal subscription boundary. New-feature PRs update that doc (part of ADR-0006).
- **Upstream:** capability surface bounded by the tscli command tree; keeping aligned with tscli is a long-term obligation, not a one-time act.
- **Toolchain:** `@raycast/api` + TypeScript + npm (same stack as the official extension, easing parity comparison; `npm run dev` → `ray develop`).

## 8. Risk register

| # | Risk | Level | Mitigation |
|---|---|---|---|
| R1 | API rate-limit/quota from frequent menubar/status polling | med | NFR-1 throttle + cache + stale label; `refreshInterval` (10s–1h) |
| R2 | `lastSeen` lag makes "online" judgment counterintuitive | med | NFR-3 explicit labeling; "API view" wording |
| R3 | tscli JSON fields change across versions | med | centralized adapter parsing + NFR-6 warning + matrix triggers |
| R4 | user environment lacks tscli credentials → first-use error | high | doctor up-front guidance; every error class gives config guidance |
| R5 | misuse of destructive management ops (delete key/device/user) | med | FR-C3 confirmation + read-only-first phasing |
| R6 | icon/naming trademark conflict with the official extension (Store) | med | original art; name `tscli` (not `tailscale`), title avoids confusion |
| R7 | Surge scenario semantics misunderstood (user expects Connect/Disconnect) | low | matrix + doctor guidance + README "key differences" |

## 9. Resolved questions

| # | Question | Decision |
|---|---|---|
| Q1 | Single full-featured TS extension (ADR-0002) vs "a set of extensions"? | single extension; reassess splitting `tscli-admin` if management surface grows too large |
| Q2 | Placeholder commands for the absent local-connection items? | no placeholders; matrix only (doctor carries Surge guidance) |
| Q3 | Publish to the Raycast Store or personal install? | personal use first (`ray develop`); publication revisited at M4 |
| Q4 | Widgets rushed into M1? | M2; may move earlier after verification |
