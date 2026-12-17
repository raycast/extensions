# Release & Versioning

This project uses [Semantic Versioning](https://semver.org/) (`MAJOR.MINOR.PATCH`). **Baseline: `v1.0.0` (2026-12-18).** Every iteration that changes the extension's behavior bumps the version.

## Source of truth

- **Git tag `vX.Y.Z`** + the matching `## [X.Y.Z] — YYYY-MM-DD` section in [CHANGELOG.md](CHANGELOG.md) define a release.
- The Raycast extension schema defines **no `version` field**, so none is added to `package.json`; the Raycast Store manages its own published build numbers. `ray publish` is separate from the git-tag version.
- `EXTENSION_VERSION` in `src/lib/feedback.ts` mirrors the current version for the diagnostic context — **bump it with each release** (kept in sync manually; it is the only in-code version string).

## Bump rules

| Change | Bump | Examples |
|---|---|---|
| **MAJOR** | breaking | a command removed/renamed, or semantics changed so existing user workflow/preferences break |
| **MINOR** | backward-compatible feature | a new command/view/action, a new preference, a new capability (e.g. N# delivery) |
| **PATCH** | backward-compatible fix | bug fix, doc/comment cleanup, CI/tooling, internal refactor with no behavior change |

Pre-1.0 used `0.0.0` for the M0 docs baseline. From `v1.0.0` onward, apply the rules above. Batch related changes into one release rather than tagging every commit.

## Release steps

1. Move the accumulated `## [Unreleased]` entries in CHANGELOG.md into a new `## [X.Y.Z] — YYYY-MM-DD` section (Added / Changed / Fixed / Known gaps). Leave `[Unreleased]` empty for the next cycle.
2. Bump `EXTENSION_VERSION` in `src/lib/feedback.ts` to `X.Y.Z`.
3. Verify: `npx tsc --noEmit` + `npm run build` + `npm run lint` (0 errors). For UI changes, manual acceptance via `npm run dev`.
4. Commit the release prep (e.g. `chore(release): vX.Y.Z`).
5. Tag and push: `git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin main --follow-tags`.
6. Create a GitHub Release from the tag (paste the CHANGELOG section as the body): `gh release create vX.Y.Z --title "vX.Y.Z" --notes-file <section>`.
7. Optional: publish to the Raycast Store via `ray publish` (personal account; original assets; owner omitted).

## Privacy gate (before any public release/tag)

Never tag/publish with real identifiers in the tree or history (tailnet DNS name, account emails, device lists, IPs, keys/tokens). The `pr-conventions.yml` secret guard and the [privacy rule](CLAUDE.md#privacy-rule) apply; scan before going public. (The maintainer has accepted the git author email being public.)
