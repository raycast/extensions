# Kombine for Raycast

Tasks from [Kombine](https://kombine.dev) in Raycast. v1 covers tasks only; there are no timer or focus features.

## Setup

1. Open [app.kombine.dev](https://app.kombine.dev), go to **Settings > Account > Personal access tokens** and create a token with **Tasks read & write**.
2. Paste it into the extension's **Personal Access Token** preference. Leave **API URL** at `https://api.kombine.dev/v1` unless you run your own server.

## Commands

| Command        | What it does                                                                |
| -------------- | --------------------------------------------------------------------------- |
| Today          | Open tasks that are overdue or due today, sorted by due date then priority. |
| Search Tasks   | All open tasks with an All / Today / Upcoming / No date filter.             |
| Quick Add Task | Adds a task from one line.                                                  |
| Create Task    | Form with title, priority, energy, due date and tags.                       |

Task actions: Complete (⌘↵), Skip (only for tasks due today or overdue), Postpone to Tomorrow, Set Priority, Set Energy, Edit Task, Open in Kombine, Delete.

### Search

Matches title, description and tag names, ignoring case and accents (`zolw` finds `Żółw`). Several words must all match, in any order. A word starting with `#` matches tag names only.

### Quick Add syntax

`Buy milk #home !high tomorrow` creates "Buy milk" tagged `home`, priority High, due tomorrow.

- `#tag` adds a tag
- `!high` / `!med` / `!low` (or `!1` / `!2` / `!3`) sets priority
- `today` or `tomorrow` as the last word sets a due date

## Development

```sh
npm install
npm run dev    # ray develop
npm test       # unit tests for the pure modules
npm run lint
npm run build
```
