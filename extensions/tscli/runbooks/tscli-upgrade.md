# tscli upgrade tracking (ADR-0006)

**When to use:** when tscli upgrades (`brew outdated tscli` shows a new version), or the quarterly tracking inventory.

**Source of truth:** [ADR-0006](../docs/adr/0006-tracking-alignment-baseline.md) (process), [ADR-0004](../docs/adr/0004-local-daemon-gap-policy.md) (gap triggers), [CLAUDE.md](../CLAUDE.md) Ground truth, [COMPARISON.md](../docs/COMPARISON.md) §4 triggers, [API-SCOPES.md](../docs/API-SCOPES.md). This runbook is the procedure.

## Steps

1. **Detect:** `brew outdated tscli`; `tscli version`; read upstream release notes.
2. **Command-tree diff:** `tscli --help` and each subcommand `--help` vs the baseline (0.12.0). Note added/removed/changed commands. Watch especially netcheck / DERP / exit-node / local-control commands (ADR-0004 §5 triggers).
3. **Re-probe ground truth** (read-only, redacted — use the [verify-adapter](verify-adapter.md) runbook): device JSON shape (lowerCamelCase; `tags` present; `advertisesExitNode` still dropped?), DNS config, services `{vipServices}`, policy HuJSON text, empty-list shapes (`null` vs wrapper), scope-404 vs plan-403 behavior.
4. **Update docs in the same change:** COMPARISON (§2 N table, §4 triggers, per-row status), API-SCOPES (new endpoints/scopes), CLAUDE.md Ground truth (changed facts).
5. **If the minimum supported version changes:** write a **new ADR** (never rewrite an existing decision) and bump `MIN_TSCLI_VERSION` in `src/api/tscli.ts`.
6. Update the tscli baseline in README + the COMPARISON header (keep the old baseline text).
7. **Re-verify:** adapter smoke (verify-adapter) + `tsc` / `build` / `lint`.

## Notes

- Capability ceiling = the tscli command tree; gaps stay ❌ in COMPARISON, never worked around (ADR-0003).
- Forward compatibility: the adapter tolerates tscli above baseline (best-effort JSON) and rejects below (NFR-6).
