# Ikuna

Switch between your saved Ikuna workspaces, keep them up to date, and check how today's focus is going, all from Raycast. Get back to a task without rebuilding your setup by hand.

## Before You Start

1. Install [Ikuna](https://ikuna.app) and keep it running. The extension works with the Ikuna app on your Mac and does not open it for you. If Ikuna is closed, commands ask you to start it first.
2. In Ikuna, open **Settings > AI Connections** and turn **AI Connections** on. While it's off, Raycast can still find Ikuna and the connection test can pass, but Ikuna turns down every workspace and data request, so none of the commands will work.
3. Allow the capabilities your commands need:

| Capability in AI Connections | Needed for |
| --- | --- |
| List saved Ikunas | Switch Ikuna, Edit Ikuna, and the active workspace in Ikuna Today |
| Control Ikunas | Switch Ikuna, Edit Ikuna, Exit Ikuna, Open Last Ikuna |
| Save the active Ikuna | Save Active Ikuna |
| Activity summaries and patterns | Ikuna Today, Open Focus Intelligence, and the Focus Score in Switch Ikuna |

Some features need Ikuna Pro, such as history older than 7 days. On the free plan, these requests return "Ikuna denied this capability" even when the capability is turned on in Settings.

**Test connection** checks that Ikuna's connector can reach the app. It doesn't check Raycast itself, so if a command still fails, run it again in Raycast to see the error.
If the test fails, check that AI Connections is turned on in Ikuna, or quit and reopen Ikuna.

## Commands

### Switch Ikuna

Pick a saved Ikuna and switch to it. After you confirm, Ikuna applies that workspace. The active Ikuna is marked, and you can press ⌘E to open the selected one in the editor instead. When activity summaries are allowed, the list also shows today's Focus Score.

### Edit Ikuna

Pick a saved Ikuna and open it in Ikuna's editor.

### Exit Ikuna

Leave the active Ikuna after you confirm.

### Open Last Ikuna

Go back to the Ikuna you most recently left using Raycast or another app connected through AI Connections. Ikunas you leave from the menu bar or the Ikuna panel aren't counted. This command runs without asking for confirmation. If another Ikuna is active, Ikuna tries to save it first, then switches.

### Ikuna Today

See today's Focus Score, Deep Work, context switches, and Active Time, plus the Ikuna you're working in right now. With a few days of history, it also shows your best Deep Work day, your average switches, and a 7-day trend. Use **Open Dashboard** to see more in Ikuna.

### Save Active Ikuna

After you confirm, save your current desktop to the active Ikuna. This replaces its previously saved workspace.

### Open Focus Intelligence

After you confirm, open Ikuna's Focus Intelligence dashboard.

## Requirements

- macOS
- Ikuna, running, with AI Connections turned on

## Development

Use Node 24 and run `npm ci`, `npm test`, `npm run lint` and `npm run build`. Run `npm run dev` to test the commands in Raycast. See NOTICE for the bundled connector and its license.
