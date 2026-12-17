# CLAUDE.md

Guidance for AI coding agents (Claude Code or any other) working in this repository. Everything needed to work on the project is in this file plus the docs it links — no chat history is required.

## What this is

A Raycast extension (`tscli`, display title "Tailscale (tscli)") that benchmarks feature-for-feature against the official Raycast Tailscale extension (baseline commit `aac55db85d95e345886a7f5b331f9f36ff1fbcc3`), but sources everything from the **Tailscale SaaS API via the local `tscli` CLI** instead of the `tailscale` binary. Motivating environment: a Mac whose Tailscale tunnel is managed by **Surge**, where the `tailscale` CLI path the official extension spawns is unavailable.

Docs are normative, not decorative — read them before changing behavior (authoring principles in "Documentation & comment principles" below):

- `docs/COMPARISON.md` — authoritative living feature matrix (official ↔ this project ↔ tscli), per-row status (✅🟡🔁❌⚪➕). Any PR that adds/removes/changes a command or its semantics **must update this table in the same PR**.
- `docs/API-SCOPES.md` — required Tailscale OAuth scope IDs per feature, current grant set, diagnosis rules. Update when new endpoints are touched.
- `docs/REQUIREMENTS.md` — FR/NFR, milestones, risks, non-goals.
- `docs/adr/0001–0007` — binding decisions (single TS extension; tscli-only channel; local-daemon gaps stay unimplemented; credentials/tailnet context; dual-baseline tracking; Surge read-only data-plane channel). Supersede an ADR with a new numbered file; never rewrite an existing decision.
- `docs/upstream-issues.md` — drafted tscli upstream issue reports (verified gaps).

## Documentation & comment principles

This project is built primarily by AI. Docs and comments are written for AI consumption first: **maximize signal per token, minimize context spend.** Apply these when writing or editing any doc/comment:

- **English is default and normative.** `README.md` is English; `README.zh-CN.md` is a Chinese translation for end users only. All other docs and code comments are English-only.
- **Facts over process narration.** Record what the code does and the durable verified behavior — not the iteration history. Keep dated play-by-play ("verified 2026-12-XX", probe-by-probe matrices, smoke-test logs, incident forensics) out of docs/comments; that history lives in `git log` and `CHANGELOG.md`. A comment states the *why / invariant*, not *when it was added*.
- **Single source of truth.** State each fact once; elsewhere point to it. Verified API/CLI behaviors live in "Ground truth" below — other docs reference it, never copy it. Keep cross-references stable (file paths, section names, FR/NFR/ADR/N# IDs) so they survive rewrites; fix refs when a doc is restructured.
- **Self-contained reconstructability.** A new engineer or AI session must rebuild all necessary context from this file + linked docs alone — no chat history, across tool/model switches. Keep what is necessary; cut what is redundant.
- **Honest status, no unverified claims.** Don't upgrade a status (e.g. to ✅) without positive evidence; use 🟡/unverified/deferred otherwise. Mark deliberate gaps ❌ with reasons; never fake capability. Distinguish failure classes before attributing a bug (missing-scope 404 vs plan-gate 403 vs tscli struct/command-level defect).
- **Concise density.** Prefer tight bullets/tables over prose; never restate the same fact across docs. README serves both users and contributors; deep AI-facing detail stays in this file.

## Commands

```bash
npm install
npm run dev          # ray develop — hot-reload into local Raycast (primary workflow)
npm run build        # ray build
npm run lint         # ray lint (ESLint + Prettier + manifest/icon validation)
npm run fix-lint     # ray lint --fix
npx tsc --noEmit     # authoritative type check
npm run icons        # regenerate assets/*.png via scripts/make-icons.mjs (zero-dep PNG writer)
```

No test framework. Verification = `tsc` + `ray build` + read-only real-data probes against the live tailnet (`tscli … -o json`, see "Ground truth"), plus manual acceptance in Raycast via `npm run dev`.

**Continuous integration** (`.github/workflows/`, runs on PRs to `main` + pushes to `main`): `ci.yml` is the verification gate (`npm ci` → `tsc --noEmit` → `ray build` → `ray lint`, Node 22; `ray` ships in `@raycast/api`'s bin). `pr-conventions.yml` encodes the binding rules generic CI can't: **comparison-sync** (a change to a command entry `src/<name>.tsx` / `src/widgets/<name>.tsx` or `package.json` requires `docs/COMPARISON.md` in the same PR — ADR-0006/NFR-7), **privacy-guard** (hard-fail on committed `tskey-…`/Bearer tokens/private keys — FR-C4), **doc-language** (CJK hard-fail in `docs/`/`CLAUDE.md`/`CHANGELOG.md`/`RELEASE.md`/`AGENTS.md`/`runbooks/`/`src`; `README*.md` exempt). `dependency-review.yml` flags new high-severity vulnerable deps (public repos only — skips while private, since the dependency graph needs GHAS on private repos). Issue forms + PR template live in `.github/`.

Adapter smoke test outside Raycast: bundle with an `@raycast/api` stub —
`npx esbuild src/api/tscli.ts --bundle --platform=node --format=cjs --alias:@raycast/api=/tmp/raycast-stub.cjs --outfile=/tmp/tscli-adapter.cjs`, then `require()` it in node (stub exports `{ getPreferenceValues: () => ({}), LocalStorage: <getItem/setItem/removeItem shim> }`). Standard way to validate adapter functions against the real tailnet before touching the UI. Write functions can be smoke-tested safely with Write Protection ON (they throw `write-blocked` before spawning).

Lint baseline: 0 errors. `owner` is deliberately **omitted** from package.json — `ray lint` validates a set owner only against `/api/v1/organizations/<handle>`, which 404s for personal accounts; an unset owner is valid. Publishing uses the personal GitHub-linked Raycast account via `ray publish` (attributes automatically). Do not add an owner field to "fix" anything.

## Project runbooks

Tool-agnostic plain-Markdown procedures in [`runbooks/`](runbooks/README.md) — readable by any AI tool or human, no tool-specific format. (Not Raycast AI skills: `skills/` is a reserved Raycast directory, so these live in `runbooks/`.) Load the one whose "When to use" matches the task; each is the *procedure* and points to the authoritative docs for facts (single source of truth):

- **verify-adapter** — smoke-test the tscli/surge adapter against the real tailnet (esbuild-stub recipe, read-only probes, WP-ON write-safety). Use after changing `src/api/*`.
- **cut-release** — SemVer release checklist (CHANGELOG promotion, `EXTENSION_VERSION` sync, verify, tag, push, GitHub Release). Builds on RELEASE.md.
- **tscli-upgrade** — ADR-0006 tracking inventory (command-tree diff, ground-truth re-probe, doc write-back, min-version bump via new ADR).

`AGENTS.md` is the cross-tool entry pointer to this file and the runbooks.

## Architecture

**Single data channel (ADR-0003, hard rule):** every Tailscale read/write goes through `src/api/tscli.ts`, which spawns the local `tscli` binary with `-o json`. Never call the Tailscale HTTP API from extension code, even if tscli lacks a capability — capability gaps are recorded in COMPARISON.md as ❌, not worked around. Commands import only from the adapter, never `child_process` directly.

The adapter owns: argv-array spawn (no shell interpolation), `-n <tailnet>` injection, TTL cache + in-flight dedup + stale-serving (NFR-1), the `TscliError` classification model (`binary-missing|auth|bad-request|not-found|rate-limit|network|parse|version|write-blocked|unknown`, with `toDiagnostic()` feeding Copy Error / doctor), and binary discovery (pref `tscliPath` → `which` → `/opt/homebrew/bin` → …). Minimum tscli version `0.12.0` (bump via ADR-0006). Reads use `runJson`/`cachedJson`; writes use `runText` (tscli write receipts are human text, no stable JSON — exit 0 = success).

**Surge data-plane channel (ADR-0007):** `src/api/surge.ts` is the *only* place allowed to spawn `surge-cli`, pinned to the single read-only query `proxy-runtime-status Tailnet --raw` (writes permanently banned). Behind the `surgeDataplaneEnabled` opt-in (default off — sealed at spawn level; off-gate `loadDataplane` throws `api-denied` without executing). Cross-source join: `SurgePeer.stableId` === API `Device.id` (nodeId), fallback FQDN then CGNAT addresses; badges render only for `online && handshakeCompleted` peers. Own `SurgeError` model mirrors `TscliError`'s diagnostic contract; views degrade via null-safe `getDataplane()`, doctor uses `loadDataplane(true)`. Raw output is sensitive (real FQDNs/node IDs/endpoints): memory-only, never logged or committed.

**Write Protection (FR-C5, fail-closed):** every adapter write function must `await assertWritable("<op>")` before spawning. Default ON (`writeProtection` preference, default true); runtime override in LocalStorage `writeProtectionOverride` ("on"/"off") toggled by the `write-protection` command (with "reset to preference"). Blocked writes throw `TscliError` kind `write-blocked`. UI surfaces state via keys/dns lock rows, menubar Status line, doctor check. Never add a write function without `assertWritable`. Destructive operations additionally use `confirmAlert` with `primaryAction: { style: Alert.ActionStyle.Destructive }` (FR-C3).

**Extension state** lives in Raycast `LocalStorage`, never in preferences or `~/.tscli.yaml` (ADR-0005). Keys: `activeTailnet`, `selfDeviceId`, `writeProtectionOverride`, `menuSnapshot` (`{at,state}`, 24h max age, error states never persisted), `policyBackup` (`{at,text}`, pre-edit policy archive for rollback), `feedbackError` (`{kind,command,hint?}`, safe error fields only, captured at the problem site for `report-issue`). Credentials are entirely tscli's business (env / `~/.tscli.yaml`); the extension never stores or reads key values.

**Self-device resolution** (`resolveSelfDevice`) is delicate. Priority: stored binding > `selfDeviceName` pref > local CGNAT (100.64/10) interface IP ∩ device addresses > exact normalized name > token-score fuzzy (possessive-normalized tokens, OS-family tiebreak, unique-winner only). Under Surge the CGNAT IP is *not* visible in `networkInterfaces()`, and admin-console renames break name matching — hence first-class binding UI (My Devices picker + "Set as This Machine" on every device row). Never guess and present as truth; ties degrade to explicit unresolved states (NFR-3).

**Write surfaces:** device writes (FR-B6), policy edit (with pre-edit archival + restore), users delete, webhooks/oauth-apps CRUD, settings/contacts writes. All inherit `assertWritable`. Policy edit archives the current text to `policyBackup` before applying a whole-file replace. Settings forms must not send fields absent from the loaded settings object (avoids zeroing toggles when settings failed to load).

**Feedback channel (N20 / FR-B10):** `report-issue` + the ErrorList "Report Issue / Feedback" action build a **privacy-safe** diagnostic context (`src/lib/feedback.ts`) for the user to copy into a GitHub issue/PR — never auto-uploaded (NFR-5). `sanitizeCommand` keeps only the leading tscli subcommand words (drops every flag value, so tailnet/device/email/entry never leak); `redactPath` maps home → `~`; the bundle excludes the tailnet value, device data, and raw error message/stderr (those stay in the local Copy Error / doctor diagnostics for manual redaction). Only safe error fields are stashed in `feedbackError`. GitHub issue forms + PR template live in `.github/`; keep them aligned with these rules.

## Ground truth: verified tscli 0.12.0 / Tailscale API behaviors

Re-verify with probes when tscli upgrades (ADR-0006):

- Device JSON is **lowerCamelCase** (`name`,`hostname`,`addresses`,`user`,`lastSeen`,`connectedToControl`,…). Online signal = `connectedToControl` (no `Online`/`Connected` field like the tailscale CLI status JSON).
- `name` is the FQDN (`host.tailnet.ts.net`); `hostname` can be a *uniform* value across devices. **`advertisesExitNode` is dropped by tscli** — its `pkg/apitype` Device struct defines no such field (Go unmarshal ignores it, re-marshal omits), so the exit-nodes view is an empty state (upstream issue). **`tags` is NOT dropped** — the struct defines `Tags []string json:"tags,omitempty"` and the adapter maps it (`normalizeDevice` → `d.tags`); absent output means the device is untagged (omitempty hides empty). The Mullvad filter (`isMullvad` via `d.tags.includes`) is functional but unverified against real Mullvad devices (none on the dev tailnet), so COMPARISON #1 stays 🟡. These are struct/command-level facts, independent of subscription plan.
- `get dns configuration` → `{preferences:{magicDNS:true}}`; `config profiles list` → `{active-tailnet, tailnets:[{name,tailnet,active,auth-type}]}`; `list services` → `{vipServices:[…]}`; `get policy` returns **HuJSON text**, not JSON (use `runText`).
- Empty-list shapes differ per endpoint: `list webhooks` and `list invites device` return bare `null`; `list oauth-apps` returns `{oauthApps:[…]}`; `list users` returns a bare array. Adapter unwraps defensively.
- `get device --name` matches the (uniform, useless) hostname field — prefer client-side matching over `list devices`.
- **Insufficient scope returns 404 `{"message":"not found"}`, never 403**, for tailnet-level OAuth credentials. Diagnose by control experiment (granted endpoint → 200, ungranted → 404); do not conclude "feature disabled" from a single 404. Org-level `tailnets:read` works on a tailnet OAuth client once granted. A **403** (e.g. `feature not available on current billing plan`) means the scope passed and a **plan gate** fired — a different failure class.
- The Admin Console OAuth scope picker lists human labels grouped by feature; a separate **Legacy group** maps to old endpoint names — never select those. The **Personal-plan** Logging group offers only Log Streaming (`log_streaming`) and Audit Logs (`logs:configuration`); **Network flow logs (`logs:network`) is absent** because network flow logs + log streaming are **paid-plan features**. The extension targets only the **Personal subscription** surface, so those are permanently out of scope. **`/user-invites` is under no OAuth scope** (`list invites user` always 404 with trust credentials; `device_invites:read` covers only `/device/{id}/device-invites` — probe with `list invites device`).
- Auth key creation depends on **credential type** (the extension must support both): a **full-access API key** (bound to its creator) creates **user-owned** keys by default; **trust credentials** (OAuth client, delegated scopes) have no user owner and can only create **tag-owned** keys — no tags → 400 `tailnet-owned auth key must have tags set`; a tag not preselected on the client → 400 `requested tags [...] are invalid or not permitted`. The extension is tag-name agnostic (validates non-emptiness only). tscli 0.12.0 lacks `--user`, which only blocks targeting another specific user as owner.
- tscli error text embeds "auth-key", which a loose `/auth/` pattern misreads as a credential failure; 400 detection (`bad-request`) must precede auth patterns.
- **Pairwise P2P/relay state is NOT in the SaaS API** (`client_connectivity` is device→control only). It is observable locally on Surge-managed machines via `surge-cli proxy-runtime-status Tailnet --raw` (per-peer `connectionType/directAddress/derpRegionCode/latencyMs`; local `state/derpOnly/homeDERP/netcheck/exitNode.status`). Path badges are three-state: `P2P · Nms` / `relay · P2P ready` / `relay · DERP xx`; direct↔relay flapping is activity-driven (NAT UDP mapping expiry), not measurement noise.
- `Toast.show` does not exist in `@raycast/api` — use **`showToast(options)`** (`Toast` is only the Style/Props namespace). Form error handlers must `await showToast(...)` so the pushed form stays open with the failure visible.
- tscli `--debug` dumps the `Authorization: Bearer` header in plaintext. Never enable it in a way that logs credentials (FR-C4); the `debugLogging` preference is a known exposure risk.

## Raycast platform gotchas (toolchain: @raycast/api 2.17.1, Node ≥ 22.22.2)

- Command entries must be `src/<command-name>.tsx` (manifest `name` = file name); `ray build` does not look in `src/commands/`. Widget entries must be `src/widgets/<name>.tsx`; widget manifest objects allow only `name/title/description/icon/interval/preferences` (interval = `\d+(s|m|h|d)`). `Widget.List.Item` requires `id`; `Action.LaunchCommand` and `Form.name` do not exist; `Widget` requires `isLoading`, no Push/Form actions. **Widget components must be sync client components** — fetch with `usePromise` and drive `isLoading` from the hook (an async default export logs an error in `ray develop`).
- Top-level `preferences` in package.json must be an **array** of objects; manifest `icon` paths resolve relative to `assets/` (e.g. `"icon": "command-icon.png"`).
- `usePromise` exposes `revalidate()` / `mutate()` — no `refresh`. Pass `[]` as the deps array for fetch-once detail components (a non-empty deps array triggers the paginated overload and mis-infers the return type).
- `List.Item` has no `onAction` — wire selection via `ActionPanel`. `Image.Asset = string` (plain filenames under `assets/`). Menu bar uses `MenuBarExtra` with `mode: "menu-bar"`.
- `Icon` is an enum in `types/index.d.ts`; several plausible names don't exist (`Icon.Hash`, `Icon.Server`, `Icon.Cross` → `Icon.XMarkCircle`; `Icon.InfoFilled` → `Icon.Info`). Grep the d.ts or let tsc tell you.
- Manifest `interval` (status/menubar 1m, widgets 5m) is a static platform wake-up tick, not preference-driven. The user-adjustable API cadence is the `refreshInterval` preference (10s–1h, default 1m): background callers pass `ttlMs: backgroundTtlMs()` so wake-ups inside the TTL are cache hits; the menubar process self-polls via `useEffect`+`setInterval`. Foreground views keep a short 15s list TTL (NFR-1).
- A `Form` returned from `Action.onAction` renders **nothing** (silent no-op). Push forms via `<Action.Push target={<MyForm/>} />`, call `popToRoot()` after submit, return results via callback props.
- `confirmAlert` options use `primaryAction` / `dismissAction` (not `confirmAction`); destructive style is `Alert.ActionStyle.Destructive`.
- **Preference values are not shell-expanded** — `~/bin/x` arrives literally. Path-type prefs go through `expandHome()` (`src/lib/path.ts`) before `existsSync` (`tscliPath`, `surgeCliPath`). surge-cli canonical location: `/Applications/Surge.app/Contents/Applications/surge-cli`.
- Manifest validation (owner/org, categories) hits live raycast.com APIs during `ray lint`; ESLint is flat-config `eslint.config.js` consuming `@raycast/eslint-config`.

## Privacy rule

Never commit real identifiers (tailnet DNS name, account emails, device lists, tokens from live probes). Docs use placeholders `<your-tailnet>.ts.net` / `<user-relay-email>`. Canonical remote: `https://github.com/skyjia/tscli-raycast`. Personal publish; owner field omitted.

## License & publishing

- **MIT** (`LICENSE`, `package.json` `"license": "MIT"`), Copyright (c) 2026 Sky Jia. Independent community extension — not affiliated with/endorsed by Tailscale Inc. or Raycast; "Tailscale" is Tailscale Inc.'s trademark. Icons are original (`scripts/make-icons.mjs`); never use official Tailscale/Raycast art assets (risk R6).
- **Versioning: SemVer, baseline `v1.0.0` (2026-12-18); process in [RELEASE.md](RELEASE.md).** Source of truth = git tag `vX.Y.Z` + the matching CHANGELOG section; bump `EXTENSION_VERSION` in `src/lib/feedback.ts` each release. Every behavior-changing iteration bumps the version (breaking → MAJOR, feature → MINOR, fix/docs/tooling → PATCH). Do **not** add a `version` field to package.json — the Raycast schema defines none, and the Store manages published build numbers.
- README.md serves both end users and contributors; README.zh-CN.md is the Chinese user-facing translation. AI/engineering-facing docs are English-only and normative.

## Deliberate non-goals (do not "fix")

- **Personal-subscription scope only:** paid-plan-only capabilities are permanently out of scope (not TODO) — network flow logs (`logs:network`) and log streaming (`log_streaming`). Do not chase them or add grants.
- **Local-daemon actions are impossible via the API and intentionally absent** (ADR-0004): Connect/Disconnect/Toggle/Toggle-DNS/Netcheck and exit-node *activation*. Not placeholder'd, not faked.
- **Keys is feature-parity/demo only:** do not add policy-side validation (tagOwners coverage, grants existence, OAuth-client tag-set probing) — ACL management belongs to the Admin Console.
- **Single-device delete** is a tscli 0.12 command-surface gap (API has `DELETE /device/{id}`); do not work around it (ADR-0003). Bulk `device-cleanup` exists.
