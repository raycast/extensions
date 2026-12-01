# Orbit Desktop for Raycast

Search your Orbit workspace and capture tasks and notes from Raycast.

## Setup

Install [Orbit Desktop](https://orbitdesktop.com/) for macOS and open it once to create your workspace. The extension detects the installed app automatically; no MCP configuration or API key is required. Tested with Orbit Desktop 0.7.1.

## Commands

| Command | What it does |
| --- | --- |
| Search Projects | Find projects using their names, descriptions, and statuses, with their Orbit icons. Open a project or use Project Actions to open folders, an editor, a terminal, repositories, and saved links. |
| Quick Add Task | Choose a project and board column, then create a task with a title and optional description. |
| Search Tasks & Documents | Search titles, content, tags, and project names. Preview content and open the matching task or document in Orbit. |
| Append to Scratchpad | Review selected text or enter a note, then append it to a project's existing scratchpad. |
| Needs Attention | Review saved security findings, outdated packages, and incomplete dependency checks. Open Orbit to run or refresh checks. |

Task and scratchpad forms support Raycast drafts. If Orbit changes while you are editing, refresh the project before submitting again. If a write cannot be confirmed, check Orbit before retrying to avoid duplicates.

## Data access

The extension starts Orbit's bundled MCP server locally and reads your existing workspace. Task creation and scratchpad submission write through that server. Selected text is read only when you open Append to Scratchpad, and you can edit it before submitting. The extension does not send workspace content to an external service. Opening repositories, saved links, or project resources hands them to the corresponding app.

## Troubleshooting

- **Orbit is not installed:** install the macOS app, open it once, then use Refresh in Raycast.
- **Workspace unavailable:** open Orbit to finish its first launch. If Raycast reports a permissions error, check its access to Orbit's workspace files.
- **Runtime unavailable:** update or reinstall Orbit, then refresh.
- **Incomplete dependency checks:** run or refresh the affected checks in Orbit. Needs Attention reads saved results and does not start scans.

## Development

Use Node.js 22.22.2 or later and npm. Install Raycast and Orbit on macOS, then run:

```sh
npm ci
npm run dev
```

Validate changes with:

```sh
npm test
npm run lint
npm run build
```

`npm run bundle` creates a local `.rayext` package. `npm run publish` starts the Raycast Store submission flow and creates an upstream pull request; use it only when ready to submit for review. See Raycast's [publishing instructions](https://developers.raycast.com/basics/publish-an-extension).
