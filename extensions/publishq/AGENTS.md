# AGENTS.md

PublishQ's Raycast extension. It is published to the Raycast Store from here with `npm run publish`, which opens a PR in [raycast/extensions](https://github.com/raycast/extensions) under the Raycast user `alexand.ro`.

## Commands

- `npm run dev`: run the extension in Raycast (needs the Raycast app, macOS or Windows).
- `npx ray build -e dist -o dist`: the Store's distribution build, including the type check.
- `npm run lint` / `npm run fix-lint`: manifest, icons, ESLint and Prettier.
- `npm test`: unit tests (Vitest) for everything in `src/lib`.

CI (`.github/workflows/ci.yml`) runs build, lint and tests on every push and PR.

## Conventions

- Auth is a PublishQ API key (`pq_live_…`) in the required `apiKey` password preference. Raycast's setup form shows `help.md` (how to get a key) beside the field. `src/components/api-key-required.tsx` is the screen for a key the API refuses (expired, missing scope).
- The API goes through `@publishq/sdk` (types included). `unwrap()` in `src/lib/api.ts` turns its `{ data, error }` results into thrown `PublishQApiError`s for Raycast's data hooks. Never redeclare API types locally.
- TikTok: never preselect privacy or interactions (TikTok's Direct Post rules); options come from `GET /accounts/{id}/tiktok-creator-info`.
- Logic that can be tested without Raycast lives in `src/lib` without importing `@raycast/api` and gets a test next to it. Components stay thin.
- Use npm and commit `package-lock.json` (the Store builds with npm). License stays MIT.
- Shortcuts use `Keyboard.Shortcut.Common.*` so they work on macOS and Windows.
- Add user-facing changes to `CHANGELOG.md` under a `## [Title] - {PR_MERGE_DATE}` heading.
- Conventional Commits (`feat(posts): …`, `fix(api): …`).
