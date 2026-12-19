# AWX Deploy

Browse, launch, and monitor [AWX](https://github.com/ansible/awx) job templates straight from Raycast.

## Commands

- **Search Templates** — Server-side paginated list of workflows and job templates together, searchable across both. Filter by type with ⌘P, or switch directly with ⌘1 (all), ⌘2 (workflows) and ⌘3 (job templates). Launch a selected template directly, launch it with custom extra variables (survey-aware), view a workflow's stages, or add it to your favorites with ⌘⇧P.
- **Favorite Templates** — The templates you favorited, with the same launch actions and type filter as Search Templates. Favorites are stored locally in Raycast, separately for each AWX URL.
- **Running Jobs** — Live view of currently running jobs (pending / waiting / running), auto-refreshing every few seconds. Open a job's output in AWX or cancel it.
- **Workflow History** — Workflow templates run in the last 7 days, grouped by template, with per-workflow and per-stage timing stats, success rates, and usage breakdowns.

## Setup

On first run Raycast will ask for two preferences:

| Preference | Description |
| ---------- | ----------- |
| **AWX URL** | Base URL of your AWX instance, e.g. `https://awx.example.com` |
| **API Token** | An AWX OAuth2 / personal access token, sent as a `Bearer` token |

Create a token in AWX under **Users → (your user) → Tokens**, with at least *read* scope (and *write* if you want to launch/cancel jobs).

## Development

```sh
pnpm install
pnpm dev      # ray develop
pnpm lint     # ray lint
pnpm build    # ray build
```

## Disclaimer

This is an unofficial, community-built extension. It is **not affiliated with, endorsed by, or sponsored by** AWX, the Ansible project, or Red Hat, Inc. "AWX" and "Ansible" are trademarks of Red Hat, Inc., used here only to describe what the extension interacts with.
