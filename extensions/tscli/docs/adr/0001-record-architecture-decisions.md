# 0001. Adopt Architecture Decision Records (ADRs)

- Status: Accepted
- Date: 2026-12-16

## Context

The project has several choices that are easily re-litigated and whose decision cost far exceeds their recording cost (deliverable form, data channel, capability-gap policy, credential model). It also has two long-term "benchmark lines" (the official extension, upstream tscli), so decisions must be traceable to the baseline facts of their time.

## Decision

Adopt lightweight MADR-style ADRs: `docs/adr/NNNN-title.md`, each with Status / Date / Context / Decision / Consequences / Alternatives. A decision change does not edit a historical ADR; instead a new ADR is written marking the old one Superseded, and `docs/COMPARISON.md` is updated in sync.

## Consequences

- Positive: any "why is there no Connect command" question has an authoritative answer to point at; new contributors can reconstruct context themselves.
- Negative: an extra layer of documentation maintenance; discipline is needed to keep ADRs and code in sync.

## Alternatives

- Design notes only in the README: cannot express the decision process or rejected alternatives — rejected.
- An RFC process (numbered per-item review): too heavy for a personal project — rejected.
