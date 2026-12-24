# Ward — AI Agent Audit Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Added **Audit AI Agents** command to run `ward audit --days <7|30|90> --json` locally in read-only mode
- Displays session counts, combined Claude Code and Codex action total, secret file references, live-looking secrets in context, destructive commands, and network commands with unique host counts
- Supports 7-day, 30-day, and 90-day time windows plus quick clipboard copy for the full CLI command
