# Contributing

## Run locally on macOS

Install Raycast 2, sign in, and run these commands from the repository root:

```sh
nvm install
nvm use
npm ci
npm run dev
```

Keep the development watcher running. **Azure DevOps Menu Bar** adds the macOS menu item. **Pull Requests** and **Pipelines** open searchable views. The commands share the same extension preferences. Nothing is published by `npm run dev`.

## Smoke-test against Azure DevOps

For a Services URL such as `https://dev.azure.com/contoso/Platform%20Tools`, select **Azure DevOps Services**, enter `contoso` as **Organization or Collection**, enter `Platform Tools` as **Project**, and leave **Server Base URL** blank. Use the project name with spaces, not `%20` or the full URL. For Server, follow the [installation instructions](README.md#install).

Paste a short-lived PAT into Raycast's **Personal Access Token** password field only. Use **Code (Read)**, **Identity (Read)**, and **Build (Read)**; add **Release (Read)** only to test classic releases. Leave **Preferred Repository** and **REST API Version Overrides** blank for the first test.

1. Launch **Azure DevOps Menu Bar**, open the menu, and wait for a **Synced** timestamp. The first sync should not show a notification.
2. Compare a known active reviewer assignment in **Pull Requests** and a known run in **Pipelines** with Azure DevOps. Verify that opening an actionable item takes you to Azure DevOps without making a change.
3. In a test project, add a new reviewer assignment, open the menu to sync, and check that the HUD appears once. Reopen the menu to check deduplication.

For screenshots or UI-only development without a PAT, use the [isolated demo](metadata/README.md).

## Before opening a pull request

Run `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` before opening a PR. Update tests for API changes using documented, sanitized payloads, and include the scope/platform implications. Do not add mutation endpoints, background listeners, third-party telemetry, broad PAT scopes, or runtime helper binaries. Report security concerns privately using [SECURITY.md](SECURITY.md).
