# OpenTodo for Raycast

Search open tasks, create a task, or complete an occurrence from Raycast on macOS. **Due Tasks** and **Inbox Tasks** are native Root Search widgets included in the extension.

## Connect your server

1. Open **OpenTodo → Check Connection** in Raycast. Choose **Open Extension Settings**.
2. Enter the origin of your OpenTodo server, such as `https://todo.example.com`. Include its port if needed. For a server running on this Mac, you can also use `http://127.0.0.1:8080`.
3. Paste a token from **OpenTodo → Settings → Integrations → API tokens**. A `read` token enables search and widgets. A `full` token also enables task creation and completion. Choose the connection mode your server uses.
4. Run **Check Connection** again. It shows the server version, account, and token scope.

| How you reach OpenTodo                                | Raycast connection mode             | What you need                                                                                                                                                                                |
| ----------------------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Direct HTTPS or Cloudflare Tunnel with no Access gate | Direct, Tunnel, or Tailscale        | The HTTPS origin and OpenTodo token.                                                                                                                                                         |
| Tailscale                                             | Direct, Tunnel, or Tailscale        | Connect the Mac to the tailnet and enter its reachable HTTPS origin, for example `https://todo.example-tailnet.ts.net` with Tailscale Serve.                                                 |
| Cloudflare Access with an identity provider           | Cloudflare Access · Browser Sign-In | Install `cloudflared` with Homebrew or MacPorts. In **Check Connection**, choose **Sign in to Cloudflare Access** and finish in the browser. Run that action again when the session expires. |
| Cloudflare Access with a service token                | Cloudflare Access · Service Token   | Enter the Access Client ID and Client Secret for an application with a matching Service Auth policy.                                                                                         |

The extension sends the OpenTodo bearer token to your configured origin. Requests through Access also carry the selected Access credential. Redirects stop the request. Interactive sign-in only runs when you select it. Widget refreshes can reuse an existing session without opening a browser. [OpenTodo developer guide](https://open-todo.app/developers/build/) · [Cloudflare CLI sign-in](https://developers.cloudflare.com/cloudflare-one/tutorials/cli/) · [Cloudflare service tokens](https://developers.cloudflare.com/cloudflare-one/access-controls/service-credentials/service-tokens/) · [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve)

## Use the widgets

![Due Tasks and Inbox Tasks with sample tasks in the Raycast widget gallery](media/root-search-widgets.png)

On a widget-enabled Raycast build, open **Manage Widgets**, find the OpenTodo cards and add **Due Tasks** or **Inbox Tasks** to Root Search. Both use the settings above. Each card shows up to 12 tasks and refreshes every five minutes. Select a task to read its details in Raycast. The action menu can open it in OpenTodo, ask AI about it, or browse the full list. The Due Tasks card shows a time for timed tasks and a date for overdue tasks.

**Due Tasks** shows open tasks due by today's date on the Mac. It omits tasks parked for someday or deferred to a future date. Floating due dates keep their calendar day. Times fixed to another zone convert to the Mac's zone. **Inbox Tasks** shows open tasks without a project across the workspaces your token can read.

Raycast 2.15.1.0 provides the widget runtime through its developer beta. Widget availability depends on the Raycast host. The public npm SDK builds this extension from a clean checkout. The small widget renderer uses JSX because the public 2.15.1 SDK omits widget types.

## Commands

| Command          | Actions                                                                                                                                                                                                                                                                                            |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Search Tasks     | Browse by date, Inbox or project. Jump between date groups with ⌘↓ or ⌘↑. Press Return for notes and scheduling details, Command-O for the web app, or Command-Return to complete the displayed occurrence. Command-N opens a new task in the current project or preselects today in the due view. |
| Create Task      | Enter a title and optional notes, choose a project or Inbox, and set priority or a due date. Retrying the same submission in the open form reuses its idempotency key.                                                                                                                             |
| Ask AI           | Choose a task view, enter a question and submit it to Raycast AI. From a task, press Command-Shift-A to ask about that task alone.                                                                                                                                                                 |
| Check Connection | Check the server and account or sign in to Cloudflare Access.                                                                                                                                                                                                                                      |

With Raycast AI enabled, you can also mention **@OpenTodo** in Raycast AI Chat, for example “@OpenTodo what is due today?” The read-only tool and Ask AI share up to 40 matching task titles with project, priority and local due date. Both honor the server's AI project exclusions. Notes and credentials stay out of the model context. Encrypted accounts use the OpenTodo app for task content.

This is an online client. To change encrypted task content, use the OpenTodo app. Raycast displays a placeholder for encrypted titles.

## Install from source

With Raycast and Node.js 22.22.2 or a supported newer LTS release installed, run the following in this directory.

```sh
npm ci
npm run dev
```

For a distribution build, run `npm run build -- --environment dist --output dist`. Run `npm test`, `npm run typecheck`, and `npm run lint` to check the source.

## API reference

The reference server for this implementation is OpenTodo v1.17.2, commit `3e627c78`. It serves JSON over REST, with the Go server applying writes through its sync engine. Raycast uses the REST routes for health, account, projects, tasks, and occurrence completion. The native mobile bridge, offline sync, and MCP are separate interfaces. [OpenTodo source](https://github.com/OpenTodoApp/OpenTodo/tree/3e627c7865341bb4361f71cee3c61be1213b22fb) · [Versioned client guide](https://github.com/OpenTodoApp/OpenTodo/blob/v1.17.2/docs/build-a-client.md)
