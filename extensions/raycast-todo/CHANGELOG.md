# Changelog

## [Store metadata and Raycast API 2] - {PR_MERGE_DATE}

- Update the extension to Raycast API 2 and the latest Raycast utilities.
- Rename the extension and command to match Yandex Tracker issue creation.
- Add setup help for the OAuth token, organization ID, queue, and optional board ID.
- Format sprint dates in US English and align action titles and icons with Raycast UI guidelines.

## [Recent tickets and form improvements] - 2026-09-01

- Show links to the last created Tracker issues on the task form.
- Stop restoring the last selected components when creating the next task.
- Split the extension into focused modules for preferences, Tracker API, and reusable form state.
- Added preference validation with a dedicated Raycast error screen and quick access to extension settings.
- Improved metadata handling for queue, components, and sprint loading failures.
- Improved task creation feedback with clearer API error messages and quick copy/open actions after issue creation.
- Added local unit tests and development commands for running them through `npm`, `task`, and `devenv`.
- Migrated the local development environment from Devbox to [devenv](https://devenv.sh/).
