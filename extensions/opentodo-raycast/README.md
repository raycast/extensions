# OpenTodo Tasks for Raycast

Capture and manage tasks in an OpenTodo server from Raycast on macOS and Windows. Quick Add sends each entry to OpenTodo's `POST /api/v1/quick-add/parse` endpoint and creates the task with the fields returned by that parser. Task content and API credentials are sent only to the OpenTodo server URL configured by the user.

## Requirements

- Raycast on macOS or Windows
- Node.js 22.14 or newer and npm 7 or newer for development
- An OpenTodo server and a regular API token with write access

## Install for local development

```sh
npm install
npm run dev
```

Open the extension preferences in Raycast and set the OpenTodo server origin and API token. All commands use this same token, stored securely by Raycast.

For a self-hosted server, enter its origin, for example `https://todo.example.com`, without `/api/v1`.

## Commands

- **Quick Add Task** — preview and create tasks using OpenTodo's server-side natural-language parser; select a project and labels, and optionally add Markdown notes.
- **Tasks** — list open tasks; filter the loaded results; complete, edit, or move a task to Trash.
- **Projects** — search loaded projects; create, archive, or move a project to Trash.
- **Notes** — list and create Markdown notes, append selected text, or move a note to Trash.
- **Time Tracking** — find a task, start tracking it, see elapsed time, and stop the active timer. Switching tasks asks before stopping the previous timer.

## Distribution checks

```sh
npm run build
npx eslint .
npx prettier --check .
```

The build compiles all commands and performs TypeScript validation. `npm run lint` also runs Raycast's online manifest and author checks, so it requires access to `raycast.com`. Before requesting Store review, install and exercise the distribution build in Raycast on each platform being claimed, including first-run preferences, server errors, task parsing, notes, and destructive actions.

## Publishing

The Store submission workflow opens a pull request against `raycast/extensions`; it does not publish directly. Once the Raycast team reviews and merges that PR, the extension appears in the Store. See [Raycast's publishing guide](https://developers.raycast.com/basics/publish-an-extension) and the [Store preparation checklist](https://developers.raycast.com/basics/prepare-an-extension-for-store).

## Troubleshooting the extension icon

The manifest references `extension-icon.png`, which Raycast resolves inside `assets/`. If a previously loaded development install still shows an old or blank image, run Raycast's **Clear Local Assets Cache** development action, then reload the development extension. The distribution build copies the icon to `dist/assets/extension-icon.png`.
