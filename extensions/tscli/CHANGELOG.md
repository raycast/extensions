# Changelog

All notable changes to this project are documented here. Format follows [Keep a Changelog](https://keepachangelog.com/); versions follow [SemVer](https://semver.org/). The release/versioning process is in [RELEASE.md](RELEASE.md). Detailed verification probes and incident forensics live in git history and [CLAUDE.md](CLAUDE.md) (Ground truth), not here.

## [Unreleased]

<!-- Accumulate changes here; move them into a dated [X.Y.Z] section when releasing (see RELEASE.md). -->

## [1.0.1] — 2026-12-18

Docs, verification, and tooling since v1.0.0 (no extension behavior change).

### Added
- **Tool-agnostic task runbooks** (`runbooks/`): `verify-adapter`, `cut-release`, `tscli-upgrade` — plain Markdown usable by any AI coding tool or human (no tool-specific format), each pointing to the authoritative docs for facts. `AGENTS.md` added as a cross-tool entry point; CLAUDE.md and README reference the runbooks; the CI doc-language guard now also covers `runbooks/` and `AGENTS.md`. (Directory is `runbooks/`, not `skills/` — the latter is a reserved Raycast AI-skill layout that `ray build` validates.)

### Changed
- **CI:** bumped `actions/checkout` and `actions/setup-node` to v5 (silences the Node 20 deprecation; v5 runs on Node 24). `dependency-review-action` stays v4.
- **Docs consistency:** REQUIREMENTS G4 now includes N20 (milestones M2–M4); corrected `isMullvadDevice` → `isMullvad` in COMPARISON #1 and CLAUDE.md to match the actual function (`src/types.ts`).

### Verified
- **report-issue (N20 / FR-B10) real-machine acceptance passed in Raycast (2026-12-18):** the privacy-safe diagnostic Detail (extension/tscli/Raycast/OS versions, Write Protection & Surge state, tailnet value redacted) and the Copy Diagnostic Context / Report a Bug / Request a Feature / Open Pull Requests actions render correctly; no real identifiers leaked. Recorded in COMPARISON N20.

## [1.0.0] — 2026-12-18

First public release and SemVer baseline (`v1.0.0`). A Raycast extension that manages Tailscale through the local `tscli` CLI (Tailscale SaaS API), benchmarking the official Raycast Tailscale extension while working where the `tailscale` CLI is unavailable (e.g. Surge-managed tunnels). Milestones M1–M3 feature-complete plus M4 release preparation.

### Added
- **Parity commands (M1):** `devices`, `my-devices`, `services`, `switch-tailnet`, `exit-nodes`, `admin-console`, `status` (menu bar), `doctor`, `menubar`; generic error view (Try Again / Copy Error / Run Doctor).
- **Management surface (M2/M3):** `device-detail`, `subnet-routes`, `dns` (MagicDNS toggle + nameservers/search-paths/split-dns editing), `keys` (list/create/revoke, credential-type aware), `policy-view` (HuJSON), `tailnet-info`, `contacts-view`, `users`, `webhooks`, `oauth-apps`.
- **Device writes (N2/N3):** rename/tags/authorize/expiry/ip/routes actions on every device row; bulk `device-cleanup` with native dry-run preview → typed `DELETE` confirmation → `--confirm` (triple gate).
- **Write surfaces (M3 batch B):** policy edit (with pre-edit archival + restore), users delete, webhooks/oauth-apps CRUD, settings/contacts editing. All gated by `assertWritable`; destructive ops use `confirmAlert`.
- **Write Protection (N19):** global fail-closed write guard, default ON; preference + `write-protection` command (LocalStorage override, reset-to-preference); state surfaced in keys/dns lock rows, menubar, doctor.
- **Surge data-plane (N18, [ADR-0007](docs/adr/0007-surge-local-dataplane-channel.md)):** opt-in read-only local channel (`surge-cli proxy-runtime-status Tailnet --raw`); per-peer three-state path badges (`P2P · Nms` / `relay · P2P ready` / `relay · DERP xx`), home DERP/netcheck observation; surfaced in device lists, detail, status, menubar, widgets. Sealed at spawn level when off.
- **Feedback & diagnostics channel (N20 / FR-B10):** `report-issue` command + an ErrorList "Report Issue / Feedback" action. Builds a **privacy-safe** diagnostic context (versions, OS, Write Protection & Surge state, error kind + sanitized tscli subcommand) to **copy** into a GitHub issue/PR; nothing is uploaded automatically (NFR-5), real identifiers excluded. Captured error context stashed in LocalStorage (`feedbackError`, safe fields only), clearable.
- **Widgets:** `widget-status`, `widget-devices` (sync components, `usePromise`).
- **Self-device binding:** My Devices picker + "Set as This Machine" on every row; resolution priority binding > preference > CGNAT IP > exact name > unique token-score (ties degrade to explicit unresolved, never guessed).
- **Background refresh preference:** `refreshInterval` (10s–1h, default 1m) via adapter cache TTL; menubar snapshot-first instant render with honest "cached" labeling.
- **Community infrastructure:** GitHub issue forms (bug/feature) + PR template + `config.yml` contact links; GitHub Actions (`ci.yml` typecheck/build/lint gate, `pr-conventions.yml` COMPARISON-sync/secret/doc-language guards, `dependency-review.yml`); English repository topics; original icon assets (`scripts/make-icons.mjs`, zero-dep PNG writer; no official art).

### Changed
- **M4 release preparation:** documentation restructured to English-default (Chinese kept only for the user-facing `README.zh-CN.md`); removed redundant iteration-history narration from docs/comments; added `LICENSE` (MIT). Inter-doc consistency aligned (CLAUDE.md / COMPARISON / API-SCOPES / REQUIREMENTS). README serves both end users and contributors ("For developers and AI agents" section + expanded MIT/trademark notice); CLAUDE.md records the documentation & comment authoring principles (AI-friendly density).

### Known gaps / pending (deliberate, see [COMPARISON.md](docs/COMPARISON.md))
- Local-daemon actions absent (Connect/Disconnect/Toggle/Toggle-DNS/Netcheck, exit-node activation) — unreachable via the API ([ADR-0004](docs/adr/0004-local-daemon-gap-policy.md)).
- `exit-nodes` is a guided empty state — tscli drops `advertisesExitNode` (upstream gap).
- Single-device delete not exposed by tscli 0.12 (bulk cleanup exists).
- Mullvad filter functional but unverified against real Mullvad devices (🟡).
- Paid-plan-only capabilities out of scope (network flow logs, log streaming) — Personal subscription boundary.
- Posture-integration CRUD (N12) deferred.
- Real-write acceptance of the batch-B write surfaces awaits the user granting the write scopes in the Admin Console ([API-SCOPES.md](docs/API-SCOPES.md)); code is complete and gated by Write Protection (default ON).

## [0.0.0] — 2026-12-16

### Added
- M0 documentation baseline: README, requirements, feature matrix, ADRs 0001–0006; git repository initialized.
