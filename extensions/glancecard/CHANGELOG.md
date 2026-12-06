# Glancecard Changelog

## [Always the latest glancecard] - {PR_MERGE_DATE}

- From glancecard 1.0.0 the workflow is written with `gfazioli/glancecard@v1`, the tag glancecard moves to every 1.x release: the cards are drawn by the latest release from the next run on, with nothing to merge.
- A workflow on `@v1` counts as up to date. One on an older tag gets *Update to v1 for Me*; one pinned to a commit SHA keeps its pin, moved to the latest release's commit.

## [Set up for Me] - 2026-12-03

- Set up Glancecard can commit the setup for you: Set up for Me, Commit for Me, Update to … for Me and Set up Dependabot for Me commit the workflow, Dependabot and your profile card's embed to your profile repository, then run the workflow once and follow the run, after you confirm the list of files
- Writing asks for its own GitHub sign-in the first time you use it, or uses a personal access token from the preferences that can write; reading never needs it
- A workflow pinned by commit SHA stays pinned by SHA when it moves to a new release

## [Initial Version] - 2026-12-02
