# Grok Build Agents Changelog

## [Rebrand to Grok Build] - {PR_MERGE_DATE}

- Rebranded the extension from Cursor Agents to Grok Build Agents. Existing API keys and the CLI/API integration keep working.

## [Maintenance] - 2026-01-28

- Fix the keyboard shortcut error.
- Bump all dependencies to the latest.

## [Windows Support] - 2025-10-30

- Added Windows platform support
- Updated keyboard shortcuts to be cross-platform compatible (cmd → cmd on macOS, ctrl on Windows)
- Updated dependencies to @raycast/api v1.103.0 for Windows support

## [AI Improvements] - 2025-09-03

- Added a new tool to get all available repositories

## [Improvements] - 2025-09-03

- Made `ref` optional in the agent launch form
- Updated form fields:
  - Replaced "Ref" with "Base branch" (stored in `ref`) and clarified help text
  - Added "Feature branch" field (previously "Branch name") for the working branch

## [Improvements] - 2025-09-03

- Made `ref` a required field in agent launch form
- Improved error handling for refreshing the menu bar

## [Initial Version] - 2025-09-03
