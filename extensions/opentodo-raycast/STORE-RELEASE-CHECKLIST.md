# Raycast Store release checklist

## Manifest and package

- [x] Raycast Store handle is set as `author` (`giba0`).
- [x] MIT license is declared.
- [x] macOS and Windows are declared as supported platforms.
- [x] At least one Store category is set.
- [x] Extension and command descriptions state implemented behavior.
- [x] `package-lock.json` is committed with the source.
- [x] Update and lock the Raycast API dependency. The project now declares and installs `@raycast/api` 2.14.1.

## Product and review

- [x] User reports the upgraded API migration, Raycast lint, ESLint, Prettier, build, and development checks all pass in their local environment.
- [x] Distribution build passes in this checkout (`npm run build`) with API 2.14.1.
- [x] ESLint and Prettier checks pass in this checkout (`npx eslint .` and `npx prettier --check .`).
- [ ] Re-run Raycast metadata lint in an online environment. This isolated shell still cannot reach `raycast.com` (`ENOTFOUND`); the user reports the check passed locally.
- [x] User confirms the extension icon is now visible in Raycast after reload.
- [ ] Exercise the full distribution build in Raycast, including each command and its API actions.
- [ ] Verify first-run server URL and secure token preferences are shared and persist across commands.
- [x] Verify parser preview and task payload against a test OpenTodo account: `today at 1pm +30m` created a 13:00 task with a 30-minute estimate. The disposable task was then moved to Trash.
- [ ] Verify parser response variations for project, labels, notes, and API error responses.
- [ ] Verify Notes append/create/delete and task/project edits on both macOS and Windows.
- [ ] Confirm platform support in Raycast on Windows; avoid platform-specific APIs without guards.
- [x] Screenshots omitted at the user's request to avoid exposing private task data; Raycast recommends screenshots but allows up to six rather than requiring them.
- [x] Confirm the 512×512 PNG is packaged in the distribution build and the manifest uses the asset-relative file name.
- [ ] Confirm the icon in Store metadata after submission; the user confirmed it is visible in the local Raycast install.
- [x] Verify README setup instructions and document API-token/server setup.
- [ ] Confirm third-party service terms.

## Repository and submission

- [ ] Create/push the source repository under `giba0` and ensure the default branch contains the reviewed build. No remote is configured, and the available GitHub connector cannot create repositories.
- [ ] Set the release version and confirm the changelog once the Store submission is ready.
- [ ] Run `npm run publish` while authenticated to Raycast/GitHub. This opens a PR against `raycast/extensions`.
- [ ] Address automated checks and reviewer feedback; Store publication happens after the PR is merged.

## Current limitations to disclose or address before Store submission

- Task and project lists fetch one collection response and filter locally; pagination is not implemented.
- The Notes “append” action appends selected text from the current app, not an inline editor.
- The command suite does not yet expose every OpenTodo API resource or operation (for example saved views, sections, label management, reminders, recurring-task actions, comments, sharing, history, import/export, and objectives). A Time Tracking command now covers start, stop, and current-entry visibility.
- Live distribution-build verification on both macOS and Windows remains outstanding. Screenshots are intentionally omitted.
