# Yandex Tracker Create Issue

Create Yandex Tracker issues from Raycast with a compact form, confirmation preview, component selection, and optional sprint assignment.

## What It Does

- Creates issues in a configured Yandex Tracker queue.
- Loads queue metadata, available components, and active sprints from the Tracker API.
- Shows a confirmation screen before submitting the issue.
- Opens the created issue in the browser and lets you copy the issue key.
- Keeps the last created issues on the form as Tracker links.

## Setup

This extension needs a Yandex Tracker OAuth token and a few Tracker identifiers.

### 1. Create an OAuth token

1. Open [Yandex OAuth](https://oauth.yandex.com/) and sign in.
2. Create an application and choose **For API access or debugging**.
3. Add the **Write to tracker** (`tracker:write`) permission. Add **Read from tracker** (`tracker:read`) as well if you want the form to load queue metadata, components, and sprints.
4. Copy the application **ClientID**.
5. Open this URL, replacing `YOUR_CLIENT_ID` with the copied value:

```text
https://oauth.yandex.com/authorize?response_type=token&client_id=YOUR_CLIENT_ID
```

6. Copy the OAuth token shown on the page.

Yandex documents this flow in [API access](https://yandex.ru/support/tracker/en/api/access).

### 2. Find the organization ID

1. Open Yandex Tracker.
2. Go to **Administration → Organizations**.
3. Copy the organization **ID**.

The extension sends this value in the `X-Org-ID` header.

### 3. Fill in Raycast preferences

- `Yandex Tracker API Token`: OAuth token from the steps above.
- `Yandex Tracker Organization ID`: organization identifier used in the `X-Org-ID` header.
- `Yandex Tracker Queue`: queue key where issues will be created, for example `TODO`.
- `Yandex Tracker API URL`: defaults to `https://api.tracker.yandex.net`.
- `Yandex Tracker Web URL`: defaults to `https://tracker.yandex.ru`.

### Optional preference

- `Yandex Tracker Board ID`: board identifier used to fetch sprints. If omitted, sprint selection is hidden. You can find the board ID in the board URL in Tracker.

## Development

This repository is set up to run through [devenv](https://devenv.sh/), which installs Node.js and helper tooling automatically.

```bash
devenv shell
```

Available commands:

- `task dev`: start Raycast development mode.
- `task build`: build the extension.
- `task lint`: run Raycast linting and formatting checks.
- `task test`: run the local unit tests.
- `task fix-lint`: run linting with fixes.
- `task publish`: publish the extension to the Raycast Store.

If you prefer direct npm commands inside `devenv shell`:

```bash
npm run dev
npm run build
npm run lint
npm run test
npm run publish
```

## Notes

- Metadata loading errors are surfaced in the form instead of failing silently.
- Sprint loading is optional; issue creation still works when the board is unavailable.
- Tests cover preference normalization, form helpers, and Tracker request helpers.
