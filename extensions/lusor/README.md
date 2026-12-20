# Lusor for Raycast

Run tasks on connected Lusor phones from Raycast on macOS and check their results later.

## Requirements

- macOS with Raycast installed.
- A Lusor account at [app.lusor.ai](https://app.lusor.ai) with at least one connected, unpaused phone in your workspace. This extension uses existing phones and does not pair new ones.
- A workspace API key from **Settings** and **API keys** in [app.lusor.ai](https://app.lusor.ai).

## Setup and usage

1. Open **Control Phone** in Raycast.
2. Enter your workspace API key in the **Workspace API Key** password preference.
3. Choose a connected phone, describe the task, and select **Start Task**.
4. Wait for the task ID before closing Raycast. If you close Raycast before Lusor confirms the start, check Lusor before sending the task again.
5. Reopen **Control Phone** and choose **Last Task** to view status, refresh with `Command+R`, open watch-only live view, open the task or a confirmed replay in Lusor, or stop a running task.

Starting a task uses workspace credits, and tasks keep running after you close Raycast. Selecting **Stop Task** only stops a task once it is running or waiting for you, and does not undo actions already taken on the phone. A task queued behind another task on the same phone cannot be cancelled from Raycast and may still start or run and use credits. If stop is not confirmed, wait until the task starts and retry **Stop Task**, or check it in Lusor.

**Open Live View (Watch Only)** refreshes the task before opening a watch-only link and reports if live view is unavailable. **Open Replay in Lusor** appears for finished tasks only after Lusor confirms a playable recording, while **Open Task in Lusor** stays available. Task and replay pages require signing in to the workspace in your browser, and replays can take time to appear or be unavailable.

The extension stores only the last task ID in Raycast local storage. It does not store prompt drafts, results, live view links, or recording links. Keep live view links private and do not enter passwords or API keys in task prompts.

## Local development and packaging

Requires Node.js 22.22.2 or newer. Run commands from the extension folder:

```sh
npm ci --workspaces=false
npm run dev --workspaces=false
```

Validate, lint, build, and bundle without publishing:

```sh
npm run typecheck --workspaces=false
npm run lint --workspaces=false
npm run build --workspaces=false -- --exit-on-error -e dist -o "$(mktemp -d)"
npm run bundle --workspaces=false -- -o "$(mktemp -d)/lusor.rayext"
```
