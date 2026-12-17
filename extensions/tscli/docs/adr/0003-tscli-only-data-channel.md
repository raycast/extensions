# 0003. Data channel: everything through the local tscli subprocess (JSON output)

- Status: Accepted (channel boundary revised by [ADR-0007](0007-surge-local-dataplane-channel.md) (Accepted): adds a read-only local data-plane state channel; the SaaS API channel remains tscli-only)
- Date: 2026-12-16

## Context

The project's narrative is "tscli replaces the tailscale CLI" (the Surge-managed scenario), and the user requires "keep tracking alignment with tscli's capabilities". If some commands called the Tailscale HTTP API directly while others went through tscli, then: the capability surface would no longer equal tscli's, tracking alignment would lose its single reference, and credential management, version compatibility, and rate-limit handling would all be implemented twice.

tscli provides structured output (`-o json`), tailnet selection (global `-n`), API key passing (global `-k`), and debugging (`--debug`) — suitable for machine consumption; the local v0.12.0 command tree is verified.

## Decision

- **All** Tailscale data and operations **must** be obtained by spawning the local `tscli`; calling the Tailscale API directly via `fetch` in extension code is forbidden. Capability gaps are handled as gaps (matrix ❌), never "patched" by direct API calls.
- The unified `src/api/tscli.ts` adapter owns:
  1. argv construction (array arguments, no shell interpolation);
  2. appending `-o json` by default, `--all` as commands require;
  3. injecting session tailnet context (`-n`, see ADR-0005) and `tscliPath`;
  4. exit code/stderr → a unified error model (kinds: binary-missing / auth / not-found / rate-limit / parse / network), with copyable diagnostic text on the error object (feeding Try Again / Copy Error / doctor);
  5. in-flight dedup and throttling (NFR-1).
- Type definitions (`src/types.ts`) follow tscli's verified JSON output; the field-verification checklist hangs off matrix §4.
- Minimum tscli version 0.12.0, probed at startup by doctor/the adapter.

## Consequences

- Positive: capability boundary = the tscli command tree, giving tracking alignment a single reference (ADR-0006); zero credential storage becomes a natural corollary (ADR-0005); error diagnosis points straight at upstream CLI behavior.
- Negative: subprocess overhead and latency exceed a local socket query (mitigated by NFR-2 caching); field parsing depends on tscli output stability (R3).

## Alternatives

- Call the Tailscale API directly (official ts-client-go / fetch): capabilities could exceed tscli, but this violates the "tscli wrapper + tracking alignment" founding constraint and forces the extension to manage credentials (larger security surface) — rejected.
- A hybrid channel (queries via API, management via tscli): double complexity and breaks the alignment reference — rejected.
