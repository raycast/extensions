<!-- BEGIN:opencode-rules -->
## OpenCode project rules

Project rules live in `.opencode/rules/` (`.md` / `.mdc`) and load automatically through the `opencode-mdc-rules` plugin. Follow the active rules for the files you touch.

- `alwaysApply: true` rules apply to every task.
- `globs` rules apply when matching files are in context.
- `description`-only rules are listed for the agent to load when relevant.
- Manual rules can be referenced with `@<rule-id>`.

When project conventions change, edit or add a rule in `.opencode/rules/`; do not duplicate rule bodies in `AGENTS.md`.
<!-- END:opencode-rules -->
