# Ward — AI Agent Audit Changelog

## [Clearer First Run] - {PR_MERGE_DATE}

- Replaced the error screen when the `ward` CLI is not installed with a guided setup view featuring one-click Homebrew (Apple Silicon) and Cargo (Intel Mac) install commands, quick refresh, and a GitHub link
- Updated the extension description to clarify local Claude Code and Codex session log auditing and the `ward` CLI prerequisite
- Listed under Security instead of System

## [Initial Version] - 2026-12-28

- Added **Audit AI Agents** command to run `ward audit --days <7|30|90> --json` locally in read-only mode
- Displays session counts, combined Claude Code and Codex action total, secret file references, live-looking secrets in context, destructive commands, and network commands with unique host counts
- Supports 7-day, 30-day, and 90-day time windows plus quick clipboard copy for the full CLI command
