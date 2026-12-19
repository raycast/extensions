# OpenTodo Tasks for Raycast

Capture and manage tasks, projects, and Markdown notes in OpenTodo from Raycast on macOS and Windows, and track time spent on tasks. Quick Add uses OpenTodo's natural-language parser for dates, times, priorities, and estimates. Task content and API credentials are sent only to the OpenTodo server URL configured in your preferences.

## Requirements

- Raycast on macOS or Windows
- An OpenTodo server and a regular API token with write access

Open the extension preferences in Raycast and set the OpenTodo server origin and API token. All commands use this same token, stored securely by Raycast.

For a self-hosted server, enter its origin, for example `https://todo.example.com`, without `/api/v1`.

## Commands

- **Quick Add Task** — preview and create tasks using OpenTodo's server-side natural-language parser; select a project and labels, and optionally add Markdown notes.
- **Tasks** — list open tasks; filter the loaded results; complete, edit, or move a task to Trash.
- **Projects** — search loaded projects; create, archive, or move a project to Trash.
- **Notes** — list and create Markdown notes, append selected text, or move a note to Trash.
- **Time Tracking** — find a task, start tracking it, see elapsed time, and stop the active timer. Switching tasks asks before stopping the previous timer.
