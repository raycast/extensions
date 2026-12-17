# Project runbooks

Tool-agnostic, plain-Markdown procedures (the project's portable "skills") for developing and maintaining this project. Readable by **any AI coding tool** (Claude Code, Cursor, Copilot, Windsurf, …) and by humans — no tool-specific format, frontmatter, or invocation required.

> Directory note: these live in `runbooks/`, **not** `skills/` — `skills/<name>/SKILL.md` is a reserved Raycast AI-skill layout that `ray build` validates, so a plain `skills/` directory breaks the build.

## How to use

- **Humans:** open the relevant runbook and follow the steps.
- **AI agents:** when a task matches a runbook's **"When to use"**, read that file and follow it. Discover them via [CLAUDE.md](../CLAUDE.md), [AGENTS.md](../AGENTS.md), or the README. Each runbook is the **procedure**; facts and rules live in the referenced docs (single source of truth) — do not duplicate them here.

## Index

| Runbook | When to use |
|---|---|
| [verify-adapter](verify-adapter.md) | changed `src/api/tscli.ts` or `src/api/surge.ts`; validate adapter functions / write-safety against the real tailnet |
| [cut-release](cut-release.md) | cutting a new SemVer release |
| [tscli-upgrade](tscli-upgrade.md) | tscli upgraded, or the quarterly ADR-0006 tracking inventory |

## Design principles

- **Portable:** plain Markdown, reconstructable from the repo alone across tools/models/sessions.
- **Point, don't copy:** CLAUDE.md / RELEASE.md / ADRs are authoritative for facts and rules; runbooks link to them.
- **Concise:** AI-friendly density — only the steps and safety notes needed to execute.
