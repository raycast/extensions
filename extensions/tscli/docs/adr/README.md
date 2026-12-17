# ADR Index

| # | Decision | Status |
|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Adopt Architecture Decision Records (ADRs) | Accepted |
| [0002](0002-deliverable-form.md) | Deliverable form: a single full-featured TypeScript extension (not Script Commands, not multiple extensions) | Accepted |
| [0003](0003-tscli-only-data-channel.md) | Data channel: everything through the local `tscli` subprocess (JSON output) + a single adapter | Accepted |
| [0004](0004-local-daemon-gap-policy.md) | Local-daemon capability gaps: no faking, explicit degradation and exclusion | Accepted |
| [0005](0005-credentials-and-tailnet-context.md) | Credentials and multi-tailnet context: reuse tscli config, never write back user global state | Accepted |
| [0006](0006-tracking-alignment-baseline.md) | Dual-baseline tracking alignment (official extension commit + tscli version) | Accepted |
| [0007](0007-surge-local-dataplane-channel.md) | Surge local data-plane state channel (read-only, explicit opt-in, degradation; revises 0003's boundary, partially supersedes 0004) | Accepted |

> "Accepted" means the M0 baseline review passed. Changing a decision requires a new ADR that supersedes the old one (MADR convention) — never rewrite historical text (a superseded annotation may be added).
