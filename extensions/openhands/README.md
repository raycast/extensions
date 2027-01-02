# OpenHands for Raycast

Find conversations on an [OpenHands Agent Server](https://github.com/OpenHands/software-agent-sdk) and jump to them in [Agent Canvas](https://github.com/OpenHands/OpenHands).

## Setup

1. Start the local Agent Canvas stack or connect to a self-hosted Agent Server. Finish Agent Canvas onboarding in your browser and select the matching backend.
2. In Raycast, open **OpenHands** preferences. **Agent Server URL** defaults to `http://127.0.0.1:8000`. Use the base URL without `/api`. Remote servers require HTTPS.
3. For an authenticated server, enter the **Session API Key** in the password field. The [local Agent Canvas launcher](https://github.com/OpenHands/OpenHands/blob/main/scripts/dev-safe.mjs) normally stores this in `~/.openhands/agent-canvas/api-key.txt`. A custom launcher or deployment can use a different key. Leave it empty for a local server with authentication disabled.
4. Open **Agent Server URL** in a browser. If it opens Agent Canvas, leave **Agent Canvas URL** blank. If it shows server details or the UI runs elsewhere, enter the web app's base URL in **Agent Canvas URL**. Include any base path, such as `http://localhost:8000/canvas` for the [Docker quickstart](https://github.com/OpenHands/OpenHands#quickstart). For multiple backends, select the same server in Agent Canvas.
5. Run **Manage Widgets** in Raycast and select **OpenHands Agents**.

This integration targets the Agent Server conversations API. It was tested with Agent Server 1.69.0 and 1.73.1. Conversation links were checked with Agent Canvas 1.54.0 and 1.60.0. OpenHands Cloud uses a separate API.

## Commands

| Command | What it shows |
| --- | --- |
| Search Conversations | Active conversations, most recently updated first. Search by title, working folder name or ID, with or without hyphens. |
| Needs Approval | Conversations in `waiting_for_confirmation`. Idle, paused and finished chats are excluded. |
| Running Agents | Conversations in `running`. |

Use ⌘P to change the filter, ⌘R to refresh, Return to open a chat, or ⇧⌘C to copy its link. The action menu can also copy the ID. Search runs locally and loads additional pages when needed. The search text stays on your Mac.

Choose **Archived** to browse the server archive and conversations that Agent Canvas marks as archived. This includes missing runtimes that cannot resume. The extension never changes archive status. The **Needs Approval** and **Running** filters follow the same execution statuses as the widget, even if a Canvas tag hides a conversation from the sidebar.

## Widget

![OpenHands Agents Widget showing pending approvals and running agents](media/openhands-widget.png)

The widget queries the two server counts independently. A dash means one count was unavailable. If both calls fail, open the command to check configuration. Click a metric to open its filtered list. On narrow cards, scroll to change the visible metric. Raycast refreshes every minute in the background and every 15 seconds while the widget is visible.

## Privacy and troubleshooting

The extension uses read-only requests to `/api/conversations/search` and `/api/conversations/count`. It never sends prompts, approves actions or reads the message history. The session key goes in the `X-Session-API-Key` header. It is omitted from browser links and copied URLs. Redirects are disabled on API requests.

If the list loads but opening a conversation returns a 404, check **Agent Canvas URL**. A standalone Agent Server can answer API requests without serving the web app. If the browser opens the wrong backend, check the active backend in Agent Canvas.

The [icon](https://github.com/OpenHands/OpenHands/blob/main/public/android-chrome-512x512.png) comes from OpenHands.
