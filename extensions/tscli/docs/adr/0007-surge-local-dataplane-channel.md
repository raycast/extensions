# 0007. Surge local data-plane state channel (read-only, optional, degradable)

- Status: Accepted (user acceptance passed 2026-12-17)
- Date: 2026-12-17
- Related: revises [ADR-0003](0003-tscli-only-data-channel.md)'s channel boundary; partially supersedes [ADR-0004](0004-local-daemon-gap-policy.md) decisions 1/5 and its ❌ list; extends [ADR-0006](0006-tracking-alignment-baseline.md)'s baseline set

## Context

ADR-0004 listed "driving Surge's UI/interface" as a rejected alternative, on the grounds of coupling to another product's private interface. New evidence on 2026-12-17 overturned the "unavailable" premise:

1. **The local Surge (macOS 6.13.0, measured) embeds a Tailscale runtime**; `surge-cli proxy-runtime-status Tailnet --raw` returns structured JSON containing **this-machine ↔ each-peer data-plane path state**:
   - Per peer: `connectionType` (`direct`/`relay`, the current actual path), `directAddress` (the established direct address, i.e. P2P capability), `derpRegionID/Code` (relay region), `handshakeCompleted`, `online/status`, `latencyMs`, `candidateEndpoints`;
   - Local global: `state` (e.g. `ready`), `derpOnly`, `homeDERPRegionID/Code`, `derpConnections[]`, `reportedEndpoints/localEndpoints`, `netcheck` (STUN probe stats, per-DERP-region latency, `lastNetcheckAgo`), `exitNode.status/enabled/selector` (the local Surge-side exit-node selection state, read-only observation).
2. **The SaaS API has no such information**: `client_connectivity` describes only a single device → control plane; pairwise data-plane paths are knowable only to the local runtimes at the two ends of a connection. tscli will never grow this capability (its role is an API wrapper); the "wait for tscli to add it" trigger reserved in ADR-0004 §5 will never fire.
3. The project's founding motivation is precisely "a Mac with Surge-managed Tailscale" — for the target user (including the developer), `surge-cli` is **the only available** local data-plane state source in that environment; the official extension's `tailscale status --json` peer direct/relay display has no substitute here (a parity gap).

The reverse reasons must also be faced (ADR-0004's concerns still partly hold): the interface is not official Tailscale, sparsely documented, fields drift across Surge versions, and **not every user has Surge installed**.

## Decision

1. **Channel boundary revision** (to ADR-0003):
   - Tailscale **SaaS API data and operations still go only through tscli** — unchanged;
   - Add an **orthogonal, read-only "local data-plane state channel"**: spawn the local `surge-cli` (argv array, no shell interpolation, same discipline as ADR-0003), with the command surface **permanently limited to the single read-only query `proxy-runtime-status Tailnet --raw`**; **forbidden** to call any surge-cli write/control subcommand or touch Surge's configuration interface.
   - Implementation belongs exclusively to the adapter: a new module `src/api/surge.ts` (alongside `tscli.ts`; commands still import only `src/api/*`), reusing TTL caching (same `refreshInterval` preference source) and the error-classification pattern; **any spawn must first pass the `surgeDataplaneEnabled` gate (decision 3)**; new error kinds: `surge-cli-missing` (binary undiscoverable: preference `surgeCliPath` → `which` → common install paths), `api-denied` (Surge external control not enabled), `parse`.
2. **Capability scope (strictly limited to the "this machine ↔ peer" view)**:
   - Fill two items from ADR-0004's ❌ list: **"is this machine connected" live state** (`state=ready` is a true local signal, replacing the weak API lastSeen substitute) and **read-only netcheck observation** (`netcheck`/`homeDERP` are results of Surge's periodic probes, not actively triggered);
   - New capability (N18 ➕): **per-peer P2P/relay path badges** (direct/relay/directAddress/region/latency) — benchmarking the official `tailscale status` peer path display;
   - **Still ❌ (not filled)**: Connect/Disconnect/Toggle, Toggle-DNS, exit-node **activation** (read-only observation of `exitNode.status` is not an activation capability); `peerRelay` (configuring this machine to relay for other devices) is out of v1 scope.
   - Semantic red lines: the UI always labels the source "**local (Surge)**"; never extrapolate "A↔B direct" from "this↔A direct, this↔B direct"; an offline peer's `directAddress`/`derpRegion` are last-session residue, gated by `online/handshakeCompleted` when displayed.
3. **Explicit opt-in feature (user ruling, 2026-12-17)**: the whole capability hangs under a new global preference **`surgeDataplaneEnabled` (checkbox, default false)** — an optional feature for the user, with three-state semantics:
   - **Unchecked**: the adapter does **zero probing, zero spawning** of surge-cli; all data-plane UI (local live state, P2P/relay badges, netcheck observation) is not rendered; the doctor item shows "not enabled (enable in preferences)". I.e. unchecked = the feature does not exist.
   - **Checked, detection fails** (no Surge / CLI not on PATH / external control not enabled / tailnet module off): existing command behavior is unchanged; the data-plane UI block shows a clear empty state + enablement guidance (including the Surge version requirement and where the external-control toggle is).
   - **Checked, detection succeeds**: N18 capabilities fully enabled.
   `surgeCliPath` (optional, overrides auto-discovery) and the probe chain go into global preferences; doctor adds a "Surge local channel" check item (same diagnostic surface as A6).
4. **Privacy discipline**: `--raw` output contains real FQDNs, node IDs (`n…CNTRL`), internal/external endpoints, and traffic counts — **raw samples never enter the repo**; docs/COMPARISON §4 record only redacted field shapes; the UI displays locally only, and Copy actions do not copy the whole peers list by default (per-field copy suffices, to avoid information overload on screenshot leaks).
5. **Baseline tracking (to ADR-0006)**: `Surge Mac + surge-cli` is recorded as a **conditional third baseline** — tracked only when the channel exists; verified baseline 6.13.0 (2026-12-17). Field additions/removals/renames in `proxy-runtime-status Tailnet` are measured per the §4 trigger process and backfilled into the adapter, with no silent compatibility guessing.
6. **UI landing points (implemented in M3, no code changed within this ADR)** — all gated by decision 3's opt-in:
   - `status`/`menubar`: local live connection state (local source preferred, API source annotated alongside, NFR-3 dual-semantic labels);
   - `my-devices`/`device-detail`/`devices`: P2P/relay + region + latency badges for **online** peers;
   - No new commands approved — avoid manifest bloat; everything folds into existing views and doctor.

## Consequences

- Positive: the largest experience gap in the target environment (local live state, P2P/relay visibility) is filled at zero credential cost; the channel is read-only with a pinned command surface, compressing coupling risk to a single JSON parsing point; the default-off opt-in guarantees zero disturbance for non-users (unchecked = no probing = no UI trace).
- Negative: a third external dependency, a private interface with no stability promise (field drift absorbed by the baseline process); UI copy complexity rises with "local view" and "tailnet view" coexisting (offset by forced source labels); the capability is available only on the macOS subset (the project is platform: macOS anyway).
- Documentation obligations (completed in the implementation PR): COMPARISON adds **N18** (➕ Surge local data-plane state, graded per milestone), §4.2 backfills redacted field shapes, #7/#14 notes add "local live-state source", ADR-0004's ❌ table gets a "partially filled by ADR-0007" pointer; REQUIREMENTS adds the corresponding FR.

## Alternatives

- **Wait for tscli to add local-state capability**: conflicts with its role (API wrapper), will never arrive — rejected.
- **Fall back to calling the `tailscale` CLI**: precisely fails in the target scenario (Surge-managed, CLI path invalid) — i.e. ADR-0004's founding premise — rejected.
- **Stay pure-API, no local state** (keep ❌): the founding motivation (the Surge-scenario experience) is precisely local connection visibility, and measurement proved a reliable local source exists at very low cost — rejected.
- **Promote surge-cli to a general second channel** (writes too): violates decision 1's read-only pinning and introduces an uncontrollable Surge-side permission/automation surface — rejected.
