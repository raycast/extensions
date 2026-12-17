# 0006. Dual-baseline tracking alignment (official extension commit + tscli version)

- Status: Accepted
- Date: 2026-12-16

## Context

Two external dependency lines need long-term "tracking alignment":

1. **Benchmark line**: the official Raycast Tailscale extension (the feature-list reference);
2. **Capability line**: tscli (the definer of this project's capability ceiling, which the user explicitly requires tracking).

Without a mechanism, tracking degrades into "check when remembered", and the matrix quickly rots into a historical snapshot.

## Decision

1. **Fix dual baselines** (written into the README and matrix header):
   - Official baseline: commit `aac55db85d95e345886a7f5b331f9f36ff1fbcc3`;
   - tscli baseline: `v0.12.0`.
2. **The matrix is the sole authoritative carrier**: `docs/COMPARISON.md` records per-item status, underlying mapping, and the §4 trigger list; a code PR that adds/removes commands or changes implementation semantics **updates the matrix in the same PR** (NFR-7 enters the checklist).
3. **Upgrade inventory process** (manually triggered, quarterly cadence, alongside Raycast/tscli release news):
   - Official side: `git log <baseline>..HEAD -- extensions/tailscale` (raycast/extensions repo) → diff package.json commands/widgets/preferences and README → add rows / change statuses;
   - tscli side: `brew outdated tscli` / upstream release notes + `tscli --help` command-tree diff → update the §2 N table and §4 triggers (watch especially for netcheck/DERP/exit-node/local-control-type new commands, per ADR-0004 item 5);
   - on a baseline change, write the new commit/version into both docs, keeping the old baseline text.
4. **Degradation protection**: the adapter does not error when tscli is above the baseline (forward-compatible JSON is best-effort); it rejects only below the baseline (NFR-6).

## Consequences

- Positive: tracking alignment goes from slogan to executable process; "what each side implements" has a one-page answer at any time.
- Negative: the manual process depends on execution discipline; the Raycast Widget API itself also evolves (record the Raycast platform baseline when verifying FR-A10; not yet a separate third line, to avoid premature complexity).

## Alternatives

- CI scheduled upstream diff (cron + issue bot): for a personal repo the benefit is below the setup cost — left as a post-M4 enhancement, rejected for now.
- No locked baseline, only chase latest: the matrix loses comparability and a regression-judgment anchor — rejected.
