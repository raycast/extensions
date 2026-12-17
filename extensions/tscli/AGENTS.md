# AGENTS.md

Guidance for AI coding agents of **any tool** (Claude Code, Cursor, Copilot, Windsurf, …). The full onboarding anchor is [CLAUDE.md](CLAUDE.md) — read it first: architecture, commands, verified tscli/API behaviors ("Ground truth"), Raycast platform gotchas, and deliberate non-goals. Everything needed to work on the project is in CLAUDE.md plus the docs it links; no chat history is required, so context survives switching tools/models or restarting a session.

## Hard rules (detail in CLAUDE.md)

- **Single data channel (ADR-0003):** all Tailscale access goes through `src/api/tscli.ts` (spawn `tscli … -o json`); never call the Tailscale HTTP API directly. Surge access is read-only/opt-in in `src/api/surge.ts` (ADR-0007).
- **Write Protection (FR-C5):** every adapter write `await assertWritable()` before spawning (fail-closed, default ON); destructive ops use `confirmAlert`.
- **Privacy:** never commit real identifiers (tailnet DNS name, account emails, device lists, IPs, keys/tokens); never log credentials. Docs use placeholders.
- **Docs/comments are English** (`README.zh-CN.md` is the only Chinese user-facing doc). Any PR that changes a command or its semantics updates `docs/COMPARISON.md` in the same PR (ADR-0006).

## Task runbooks

Plain-Markdown, tool-agnostic procedures in [runbooks/](runbooks/README.md): **verify-adapter**, **cut-release**, **tscli-upgrade**. Read the one whose "When to use" matches your task.

## Verify

`npx tsc --noEmit` + `npm run build` + `npm run lint` (0 errors). No test framework; adapter smoke test per [runbooks/verify-adapter.md](runbooks/verify-adapter.md). Versioning per [RELEASE.md](RELEASE.md) (SemVer, baseline `v1.0.0`).
