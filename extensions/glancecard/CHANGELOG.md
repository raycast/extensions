# Glancecard Changelog

## [Year in Review] - {PR_MERGE_DATE}

- **Year in Review**, a new command: a year on GitHub on one card, yours or any user's by login, in all 25 looks, with the same preview, Quick Look, copy and save actions as a profile's card. From 1 December the year so far, before it the year just ended.
- Set up Glancecard puts it in your README when you choose it, never by default: *My year in review* in the form, or *Add Year in Review* with a workflow already, which adds one line, `year: true`, beside your profile card's and the year card's embed after your profile card's.
- Raycast AI answers questions about a year with *Get Year in Review*: contributions, pull requests, reviews, releases, stars earned, the longest streak, the busiest day and month, the top repositories.
- Every card is drawn by glancecard 1.1.1, so it ends with a short credit line, as in a README.
- When glancecard's latest release cannot be read, the setup writes `@v1` rather than an old release, and no longer calls a workflow on `@v1` behind.

## [Always the latest glancecard] - 2026-12-06

- From glancecard 1.0.0 the workflow is written with `gfazioli/glancecard@v1`, the tag glancecard moves to every 1.x release: the cards are drawn by the latest release from the next run on, with nothing to merge.
- A workflow on `@v1` counts as up to date. One on an older tag gets *Update to v1 for Me*; one pinned to a commit SHA keeps its pin, moved to the latest release's commit.

## [Set up for Me] - 2026-12-03

- Set up Glancecard can commit the setup for you: Set up for Me, Commit for Me, Update to … for Me and Set up Dependabot for Me commit the workflow, Dependabot and your profile card's embed to your profile repository, then run the workflow once and follow the run, after you confirm the list of files
- Writing asks for its own GitHub sign-in the first time you use it, or uses a personal access token from the preferences that can write; reading never needs it
- A workflow pinned by commit SHA stays pinned by SHA when it moves to a new release

## [Initial Version] - 2026-12-02
