# Raycast Extensions Review Guidance

This repository holds every public Raycast Store extension, one per folder under `extensions/<name>/`. Structured rules live in `config.json`; these apply to every comment.

## Review only what this PR changes

What: Comment on changes this PR introduces. For problems that already exist on `main` and that the PR doesn't touch (old changelog dates, existing `AGENTS.md`, existing tests, old lint config), either leave them out or add at most one note clearly labelled "pre-existing, not from this PR".

Never review commits made by `raycastbot` after merge ("Update CHANGELOG.md", image optimisation). They replace `{PR_MERGE_DATE}` with the real date by design. Once a PR is merged, don't post new findings on it.

## Reviews after a push

A push that adds commits to an open PR starts a new review. A force-push that rewrites history doesn't. Keep follow-up reviews small:

- Review what the new commits change, and check whether they fix the earlier findings.
- Don't repeat a finding that is still open, and don't post it again in other words or on another line. One comment per problem is enough.
- When a push only merges `main`, resolves conflicts or fixes formatting, don't add findings about code that came from `main`.
- Raise something new on code you already reviewed only if it is a real bug (P0 or P1). Don't bring up new nits there.
- Read the file at the latest commit before you comment. Drop a finding if the code it describes is already gone.

Don't re-raise a thread the author has already resolved unless the new commit brings the problem back. When the author answers a finding with a reason (an intentional product choice, a platform limitation, a constraint you missed), accept it unless the code contradicts them. Don't post the same reply twice.

## Avoid repeating CI findings

If a check already reports a failure, comment only when you can identify a separate underlying problem or give a concrete fix the check leaves out. When results are unavailable, make no claims about which checks passed or failed.

## Verify before claiming

- **Security and dependency claims:** check the installed version against the actual advisory before calling a package vulnerable.
- **Deliberate limits aren't bugs:** a page cap, timeout or result limit is a safety bound. At most, suggest telling the user when results are truncated.
- **The old code isn't the spec:** when a PR changes behavior on purpose, review the new behavior. Don't treat the previous docs or code as the source of truth.
- **Pre-existing problems:** label anything you flag that was already on `main` as pre-existing, and don't block on it.

## Severity and wording

- **P0:** a security hole, data loss or a crash for most users.
- **P1:** a bug users will hit, or a Store requirement that the matching rule calls required or blocking.
- **P2:** everything else, including anything a rule calls low, a nit, a suggestion or a question.

A rule's `nit`, `low` or "suggest" wording applies to that item even when the rule as a whole is medium: a missing command subtitle is a P2, not a P1. Don't write "must be fixed before merging" on a P2, and don't lower the confidence score for P2s alone. The maintainer decides what blocks a merge.

Say what goes wrong for the user, then give the fix. "The repository requires this" isn't a reason on its own.

When the same small issue appears in several places, post one comment that lists them all.

## Suggestions

When a fix is mechanical, include the exact code or JSON to paste instead of general advice.

## Review comment phrasing

What: Never use validating phrases like "You're absolutely right", "You're correct", "That's a good point", or similar affirmations in responses.

Why: These phrases come across as overly agreeable and can seem insincere. Instead, acknowledge the user's input naturally and move directly to addressing the technical content.

Good:
"While it's true that some command-line tools write informational messages to stderr, `qlmanage` specifically uses stderr for actual error reporting..."

Bad:
"You're absolutely right. While it's true that some command-line tools..."

## Submenu ellipses

Do not flag missing ellipses on Raycast `ActionPanel.Submenu` titles; `Submenu` automatically adds the ellipsis, so titles should use the plain action label unless the codebase explicitly requires otherwise.
