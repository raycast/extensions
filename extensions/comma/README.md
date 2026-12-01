# Comma for Raycast

Ask Comma, find your Tasks, and open [Comma](https://comma.surf) from Raycast.

## Commands

| Command          | What it does                                                                                             |
| ---------------- | -------------------------------------------------------------------------------------------------------- |
| Ask Comma        | Sends your words to Comma's Home chat. Comma decides whether to answer or to start a Task.               |
| Search Tasks     | Lists your Tasks one page at a time. Type to search titles and messages. Return opens the Task in Comma. |
| Comma Menu Bar   | Shows your active Tasks in the menu bar (macOS only). It reads one page every 5 minutes.                 |
| Switch Workspace | Selects the Workspace that the other commands use.                                                       |
| Connect Comma    | Connects the extension to your Comma account.                                                            |

Search Tasks, Switch Workspace, and the menu bar also include **Open Comma** and **Disconnect Comma** actions.
Disconnect Comma signs the extension out while keeping the Comma desktop app signed in.

## Connect

You need the [Comma desktop app](https://comma.surf), signed in.

1. Run **Connect Comma** in Raycast.
2. Select **Connect** in the confirmation dialog shown by Comma.
3. Confirm the command that Raycast asks to run.

The extension receives its own Comma session. The session ends after 30 days, when you select **Disconnect Comma**, or
when the desktop app signs out. Run **Connect Comma** again after that.

Before you connect, **Ask Comma** asks whether to connect. If you select **Connect Comma**, it copies your text and
starts the connection. After you connect, **Ask Comma** sends your text directly. If the session has ended, it opens
Comma with your text in the composer.

## How it works

The extension opens these deep links handled by the Comma desktop app. Links never send a message directly.

| Link                                              | Result                                                        |
| ------------------------------------------------- | ------------------------------------------------------------- |
| `comma://home`                                    | Shows the Comma window.                                       |
| `comma://home/compose?text=…&entry=raycast`       | Puts the text in Home's draft. The limit is 8,000 characters. |
| `comma://task/<workspace>/<group>/<conversation>` | Opens the Task.                                               |
| `comma://connect/raycast?challenge=…`             | Asks you to connect the extension.                            |

To connect, the extension generates a random verifier and sends only its SHA-256 hash as the challenge. After you
confirm, Comma opens `raycast://extensions/afk-inc/comma/connect` with a one-time pairing token. The server issues a
session only for the verifier matching the challenge, and the extension ignores any unsolicited pairing link.

## Develop

```sh
npm install
npm run dev
```

Validate build, lint, and unit tests:

```sh
npm run build
npm run lint
npm test
```
