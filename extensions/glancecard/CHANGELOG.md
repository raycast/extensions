# Glancecard Changelog

## [Year in Review on Its Own] - {PR_MERGE_DATE}

- **The year in review on its own**: in Set up Glancecard, *Year in review* is a choice of three: off, after your profile card, or on its own, in place of your profile card in your README. *Add Year in Review on Its Own* turns it on that way, and *Use Year in Review on Its Own* or *Use Year in Review After Your Profile Card* moves it from one to the other in your README; the workflow is the same either way.
- Set up Glancecard reads a workflow edited by hand as the Action does: `theme`, `calendar` and `stars-chart` in any case (`Aurora`, `GRID`, `BARS`), and a list written as a block (`sections: |`). *Add Year in Review* no longer stops at `stars-chart: BARS` or an expression such as `${{ vars.CHART }}`, and keeps that expression, quoted, when the year card moves to a step of its own. A repository card no longer joins a step whose `repos` is an expression such as `${{ vars.REPOS }}`.
- Starting over with a new workflow names what it does not keep of yours, such as an expression (`repos: ${{ vars.REPOS }}` included) or a `commit-message`; a setup glancecard cannot write is shown as an error, no longer Raycast's error screen.
- *Commit for Me* updates your year in review card where your README already shows it, in a block of its own or without your profile card, instead of adding a second one beside your profile card or at the end.
- *Commit for Me* names the cards it writes in your README (your profile card, the year in review after it or on its own), and says the new cards show once the run that draws them ends.

## [Year in Review] - 2026-12-16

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
