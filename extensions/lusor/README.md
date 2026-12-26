# Lusor for Raycast

Run tasks on connected Lusor phones, view live phone screenshots, browse recent task results, and mention `@lusor` in Raycast AI Chat on macOS.

## Requirements

- macOS with Raycast installed.
- A Lusor account at [app.lusor.ai](https://app.lusor.ai) with at least one connected, unpaused phone in your workspace. This extension uses existing phones and does not pair new ones.
- A workspace API key from **Settings** and **API keys** in [app.lusor.ai](https://app.lusor.ai).

## Setup

1. Install **Lusor** from the Raycast Store and open **Control Phone**.
2. Enter your workspace API key in the **Workspace API Key** password preference.

## Usage

### Control Phone

1. Choose a connected phone to start a **New Task** or select **View Screen** to capture an inline screenshot of the phone's current screen (`Command+R` refreshes).
2. Wait for the task ID before closing Raycast. While a task runs, the task view streams its plan, numbered steps, and live status every two seconds, then renders formatted result cards and the latest replay frame when available.
3. Reopen **Control Phone** to browse **Recent tasks** from your workspace or open **Last Task**.
4. From any task, refresh with `Command+R`, copy redacted results with **Copy Output** (`Command+Shift+C`), run **Repeat Task on This Phone** or **New Task on This Phone**, open **View Phone Screen**, open watch-only live view, open the task or a confirmed replay in Lusor, or stop a running task.

### Raycast AI Chat (`@lusor`)

Mention `@lusor` in Raycast AI Chat to use four native tools backed by the same **Workspace API Key** preference:

- **List Phones (`list-phones`):** List phones in your workspace with their IDs, platforms, and online status.
- **View Phone Screen (`view-screen`):** Capture a screenshot, read visible screen elements and text, and return a Lusor session link on a connected phone without acting on it.
- **Run Phone Task (`run-task`):** Run a natural-language task on a phone. Raycast asks you to confirm the target phone and task prompt before sending the request.
- **Check Phone Task (`check-task`):** Check the status, completed steps, and formatted output of an existing task by task ID.

## Credits, stopping, and privacy

Starting a task uses workspace credits, and tasks keep running after you close Raycast. Selecting **Stop Task** only stops a task once it is running or waiting for you, and does not undo actions already taken on the phone. A task queued behind another task on the same phone cannot be cancelled from Raycast and may still start or run and use credits. If stop is not confirmed, wait until the task starts and retry **Stop Task**, or check it in Lusor.

**Open Live View (Watch Only)** refreshes the task before opening a watch-only link and reports if live view is unavailable. **Open Replay in Lusor** appears for finished tasks only after Lusor confirms a playable recording, while **Open Task in Lusor** stays available. Opening a task or replay in your browser requires signing into the same Lusor organization as your workspace API key, and replays can take time to appear or be unavailable.

The extension stores only the last task ID in Raycast local storage. Inline phone screenshots in **View Screen** are written to temporary files inside Raycast's extension support directory while the view is open and removed automatically on refresh or close. In `@lusor` AI Chat, `view-screen` prefers Lusor HTTPS screenshot links and only writes temporary files in a bounded `chat-screenshots` cache inside Raycast's extension support directory (0600 permissions, pruned automatically) when a fallback data URL is returned. The extension does not store prompt drafts, results, live view links, or recording links. Keep live view links private and do not enter passwords or API keys in task prompts.
