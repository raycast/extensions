# Evaluate Changelog

## [JavaScript, TypeScript, Python and Go] - {PR_MERGE_DATE}

- Renamed Node.js Evaluate to Evaluate - Code Runner, with a new prism icon. Existing Evaluate Code shortcuts still work.
- Assign separate aliases or hotkeys to Evaluate JavaScript, Evaluate TypeScript, Evaluate Python and Evaluate Go.
- Evaluate Code and Run Code Snippet each remember their last language.
- Enable live evaluation separately for each language. It is off by default, preserves the existing JavaScript preference and never runs snippets automatically.
- Added cancellation, timeouts and output limits.
- Keep expression mode when moving to the snippet editor. Printed output no longer gets an extra `undefined` or `None`.
- Fixed `null`, nested BigInts, Maps, Sets, regular expressions and duplicate execution of throwing expressions.

## [Update] - 2023-01-19

- Bugfixes
- Update dependencies
- Cleanup
