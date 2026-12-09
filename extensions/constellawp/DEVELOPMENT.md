# Development

Node 22.22 or later (`@raycast/api` 2.15 refuses older versions).

```bash
npm install
npm run dev     # loads the extension in Raycast
npm run lint
npm run build
```

The extension calls the [ConstellaWP API](https://docs.constellawp.com/developers/api/) (`/api/v1`), described in OpenAPI at <https://docs.constellawp.com/api/openapi-v1.yaml>.

## Demo mode

To try the extension without a ConstellaWP account, and for screenshots: set `DEMO_MODE` to `true` in `src/mock-data.ts`, then `npm run dev`. It only works in development: a build installed from the Store ignores it. Every name in `mock-data.ts` is fictional; keep it that way. Set it back to `false` before publishing.

## Against a development instance

Set `DEVELOPMENT_API_URL` in `src/development.ts` to the instance's address, such as `http://localhost:8000`, then `npm run dev`. Create a "Read and maintenance" token on the instance under Settings > API tokens and paste it in the API Token preference. HTTPS is required for any host other than localhost. Only `npm run dev` reads that constant: a Store build ignores it, and each account calls the region written in its token. Leave it empty in commits.

## Layout

- `src/api/`: HTTP client, routes and types. No import from `@raycast/api`: the token, the host and the User-Agent arrive as parameters. The ConstellaWP CLI (`constellawp` on npm) uses the same client.
- `src/host.ts`: host from the token prefix (`cwp_<region>_` → `https://<region>.constellawp.com`, `cwp_` alone → `ca`). Also free of Raycast imports.
- `src/accounts.ts`: the preference account plus those of Manage Accounts, each with its own host. API calls receive the account they act for. Abilities are read again from `/me` every 12 hours.
- `src/auth.ts`: `withAccessToken` around every command, fed by the API Token preference, so OAuth can replace it later.
- `src/data.ts`: the reads and actions the commands make; demo mode answers there.
- `src/actions.ts`: what action panels start. One `Idempotency-Key` per gesture, reused by "Try Again" after a network failure; a `site_busy` refusal hands over to the job holding the site.
- `src/jobs.ts`: follows a job in a toast at `poll_after_seconds` (never under 3 s) until it ends, then says how it went. A pre-update backup is followed first, then the update.
- `src/components/UpdateConfirmation.tsx`: the backup question before any update (below).

## The backup question

The API requires `backup_first` and never decides for the person whether their site is backed up before an update. The question is a screen, not `confirmAlert`: an alert has one primary and one dismiss button, and Escape triggers the dismiss one, so "Update Without Backup" as the dismiss button would start an update on Escape. The screen says when the last full backup was taken and holds the two choices as ↵ and ⌘↵, both destructive: "Update Without Backup" first when that backup is under an hour old, "Update with Backup" first otherwise. With no storage (`backup_possible` false), only "Update Without Backup" and "Open Storage Settings". Escape goes back without doing anything.

## Platforms

The manifest cannot declare a command for one platform. Fleet Status is a menu-bar command, which Raycast doesn't offer on Windows; the extension never launches it there. Shortcuts use ⌘ on macOS and Ctrl on Windows (`src/shortcuts.ts`).

## Publishing

The extension is published under the `constellawp` Raycast organization (`"owner": "constellawp"`). Without `"access": "public"`, an extension with an `owner` stays private to the organization.

`ray lint` checks the owner against Raycast's API with the CLI's own login. Until a member of the organization has run `npx ray login` (it opens the browser), it answers `Invalid owner "constellawp". error: 404`: the organization has no public extension yet, so the API only shows it to its members.

Before `npm run publish`:

1. `DEMO_MODE` is `false` and `DEVELOPMENT_API_URL` is empty.
2. `metadata/` holds three to six screenshots, 2000 × 1250 PNG, taken with Raycast's **Capture Window** command (**Save to Metadata** ticked) in demo mode, all on the same wallpaper.
3. `npm run lint` and `npm run build` pass.
4. `CHANGELOG.md` has a new `## [Title] - {PR_MERGE_DATE}` entry for anything a user would notice.
