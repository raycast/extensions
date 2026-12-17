# Cut a release (SemVer)

**When to use:** when releasing a new version ("cut a release").

**Source of truth:** [RELEASE.md](../RELEASE.md) (bump rules + process), [CHANGELOG.md](../CHANGELOG.md). This runbook is the executable checklist; defer to RELEASE.md for the rules.

## Steps

1. Pick the bump: breaking → MAJOR; backward-compatible feature → MINOR; fix/docs/tooling → PATCH.
2. `CHANGELOG.md`: move the accumulated `[Unreleased]` entries into a new `## [X.Y.Z] — YYYY-MM-DD` section (Added / Changed / Fixed / Known gaps). Leave `[Unreleased]` empty for the next cycle.
3. Bump `EXTENSION_VERSION` in `src/lib/feedback.ts` to `X.Y.Z` (the only in-code version string; keep it in sync).
4. Verify: `npx tsc --noEmit` + `npm run build` + `npm run lint` (0 errors). For UI changes, manual acceptance via `npm run dev`.
5. Commit: `chore(release): vX.Y.Z`.
6. Tag and push: `git tag -a vX.Y.Z -m "vX.Y.Z"` then `git push origin main --follow-tags`.
7. GitHub Release: `gh release create vX.Y.Z --title "vX.Y.Z" --notes-file <file with the CHANGELOG section>`.
8. Confirm the CI run on `main` succeeded (`gh run list`).
9. Optional: `ray publish` to the Raycast Store (personal account; original assets; `owner` omitted).

## Gates

- **Privacy:** no real identifiers in the tree or history before tagging/publishing (CLAUDE.md privacy rule; the `pr-conventions` secret guard).
- Do **not** add a `version` field to `package.json` (the Raycast schema defines none; the Store manages published build numbers).
- Batch related changes into one release rather than tagging every commit.
