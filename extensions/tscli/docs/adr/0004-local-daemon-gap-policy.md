# 0004. Local-daemon capability gaps: no faking, explicit degradation and exclusion

- Status: Accepted (partially superseded by [ADR-0007](0007-surge-local-dataplane-channel.md) (Accepted): "local live state" and "read-only netcheck observation" are filled via the Surge channel (opt-in), and the blanket rejection of Surge interfaces in Alternatives is withdrawn — limited to read-only; the other ❌ items stand)
- Date: 2026-12-16

## Context

Five official capabilities physically depend on the local tailscale daemon/network surface; the Tailscale SaaS API (tscli's entire capability surface) **provides no corresponding endpoint**:

| Official capability | Dependency | API substitute feasibility |
|---|---|---|
| Connect / Disconnect / Toggle (`tailscale up/down`) | local daemon | none |
| Toggle Tailscale DNS (`--accept-dns`) | local DNS takeover | none (MagicDNS is tailnet-level, different semantics) |
| Netcheck (NAT/DERP probing) | local network probe | none |
| Exit Node "enable/disable (incl. LAN access)" | local routing decision | none (can only list devices advertising exit node in the tailnet) |
| Status "is this machine connected" live state | local daemon | weak substitute (API `connectedToControl`/`lastSeen`, minute-granular lag) |

Possible "patch" paths: drive Surge's UI/interface, or fall back to calling the `tailscale` CLI — the former couples the project to another product's private interface, the latter precisely fails in the target scenario (CLI unavailable).

## Decision

1. **No placeholder fake commands, no coupling to Surge's private interface, no calling the `tailscale` CLI within this project**: the five items above do not appear in the v1 manifest (matrix #8–#12 marked ❌); reasons and alternative paths (go to Surge/client UI) go into doctor guidance and the README.
2. **Degrade where possible**: `status` / `connection-status` widget / `menubar` present an "API view" — show data when available, and label the semantic difference somewhere perceivable in the UI (NFR-3), e.g. stale timestamps, "LastSeen 5 minutes ago" wording.
3. **Exit Node stays a read-only view** (matrix #5 🟡): list devices, copy IP, open Admin; copy makes clear "enable in the client/Surge".
4. **Relaxed menubar/status refresh cadence**: official menubar is fixed 10s, status 1m; this project defaults ≥60s and is configurable (P8), because of the quota and power cost of cross-network API polling (NFR-1).
5. If tscli later gains relevant capabilities (e.g. DERP-map-type commands), reassess per the matrix §4 triggers — this ADR's ❌ list may then be partially superseded by a new ADR.

## Consequences

- Positive: clear expectations, avoiding the "looks usable but isn't actually connected" misdirection; no Surge coupling, project boundary = Raycast + tscli.
- Negative: five hard gaps versus the official list — "parity" is incomplete parity, which is exactly why the matrix exists; some users still switch between UIs for local connection operations (R7).

## Alternatives

- Placeholder commands (error on trigger, pointing to Surge): adds noise to Raycast global search and cannot actually execute; rejected unless the user explicitly asks (REQUIREMENTS Q2).
- Driving Surge via AppleScript/URL Scheme: not a public stable interface, risk and maintenance cost exceed the benefit — rejected (left as a personal external workflow).
