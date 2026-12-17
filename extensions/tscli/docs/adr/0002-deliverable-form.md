# 0002. Deliverable form: a single full-featured TypeScript extension

- Status: Accepted
- Date: 2026-12-16

## Context

Two candidate forms existed:

1. **Raycast Script Commands** (shell scripts calling tscli directly): lightweight, but cannot provide List/Detail views, action menus, `mode: "view"` interaction, menu-bar commands (`mode: "menu-bar"`), or widgets — which are the bulk of the official extension's feature list (6 of 14 commands in view mode + menubar + 2 widgets + the action system).
2. **A full Raycast Extension** (`@raycast/api` + React/TS, the official stack): can benchmark the official list item-by-item; the official package.json confirms all its data fetching is CLI spawning, which we replace isomorphically with spawning tscli.

"A set of extensions" also splits into single vs multiple: the official is a single extension (owner `tailscale`, name `tailscale`); multiple extensions would duplicate the adapter and preferences, and menu items/widgets would need aggregated fetching — the only benefit of splitting is Store naming isolation.

## Decision

- **Deliver a single extension from M1**, manifest `name: "tscli"`, with a distinguishable title such as "Tailscale via tscli" (avoiding the official name conflict and trademark issues).
- Command entries map one-to-one to the official commands (see COMPARISON.md); the stack aligns with the official: TypeScript + `@raycast/api` + the `ray build/develop/publish` toolchain.
- Script Commands are not a deliverable form; if a personal workflow needs zero-build scripts, they may be emitted as a **by-product** from the same adapter source (out of M0–M4 scope).
- If the M3 management increments (FR-B writes) grow too large, splitting out a second extension `tscli-admin` is permitted then (this ADR leaves the door open; the split itself needs a new ADR).

## Consequences

- Positive: 100% of the feature list is expressible; file-by-file comparison with the official implementation is possible; one adapter and preference set.
- Negative: requires a build chain (npm + ray CLI); extension name/icon publication compliance must be handled (R6).

## Alternatives

- Pure Script Commands (`tscli list devices -o json | jq` rendering text): cannot meet views/menubar/widgets parity, violating the primary "keep the feature list aligned" requirement — rejected.
- Splitting into multiple extensions by domain (devices / admin / dns…): unsupported by M0-scale; maintaining N manifests and duplicated adapters — deferred to M3, rejected for now.
