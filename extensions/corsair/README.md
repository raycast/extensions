# Corsair

[Corsair](https://corsair.dev) connects your AI tools to Gmail, Slack, GitHub, Notion, Linear and 1,000+ more apps through one MCP URL. This extension brings it into Raycast: search everything Corsair synced from your apps, connect new ones, and add Corsair to the AI apps you use. Every command works on the free plan of Raycast.

## Commands

| Command            | What it does                                                                                                                                                                                                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Search Corsair     | Ask in your own words, like "unread today", "what did Sam send about the launch" or "ENG-25". Corsair reads who, what and when out of the question itself, so this needs no AI plan. Empty, it shows what's new across your apps. Open a record in its app or read it in full. |
| Manage Apps        | Who you're signed in as, your credits, your connected apps and accounts, and every app you can add. Connect, reconnect or add another account, and browse what each app can do.                                                                                                |
| Upload Files       | Send files to Corsair, up to 25 MB each, and copy their file IDs. Give an ID to any AI tool or app connected to Corsair, like "email fil_… to Sam". Corsair holds a file for a day. On macOS, files selected in Finder are picked for you.                                     |
| Connect AI Clients | One-click setup for Claude, ChatGPT, Cursor, VS Code, Claude Code, Codex, Gemini CLI and Zed.                                                                                                                                                                                  |

## Raycast AI

These need Raycast AI, which comes with Raycast Pro. Without it, the commands above all work, and **Connect AI Clients** adds Corsair to the AI app you already use.

- Type **@corsair** in AI Chat or Quick AI and ask anything about your work, or ask it to act: "@corsair open a GitHub issue for the bug Sam reported in #support". Raycast AI uses Corsair's MCP server directly, so it has every tool Corsair has.
- Type **@corsair**, choose **Search Records** and pick an email, issue or doc to attach it to the chat as context.
- Two skills come with it: **Daily Brief** (what's new and what needs you) and **Meeting Prep** (everything about the people in your next meeting).

## Signing in

You need a Corsair account. It's free to start at [hub.corsair.dev](https://hub.corsair.dev).

The first command you open asks you to sign in to Corsair in your browser and pick which of your links Raycast uses. Raycast AI asks once more the first time you use @corsair, because Raycast keeps AI sign-ins separate from extension commands. To sign out, use **Sign Out of Corsair** in any command's actions.

The extension talks only to Corsair (`mcp.corsair.dev`, `hub.corsair.dev` and `auth.corsair.dev`). It sends nothing anywhere else and has no analytics.
