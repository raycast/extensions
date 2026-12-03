# Corsair

[Corsair](https://corsair.dev) connects your AI tools to Gmail, Slack, GitHub, Notion, Linear and 700+ more apps through one MCP URL. This extension brings it into Raycast: search everything Corsair synced from your apps, work through your to-dos, run routines and keep memories. Every command works on the free plan of Raycast.

## Commands

| Command | What it does |
| --- | --- |
| Search Corsair | Ask in your own words, like "unread today", "what did Sam send about the launch" or "ENG-25". Corsair reads who, what and when out of the question itself, so this needs no AI plan. Empty, it shows what's new across your apps. Open a record in its app, read it in full, or turn it into an item. |
| Chat with Corsair | Ask Corsair's own assistant about your work, or ask it to do something in your apps. It answers from your connected apps, shows each step it takes, and asks before anything your approval rules hold back. Attach images, PDFs and text files to a question (⌘⇧A, or select them in Finder first). Your recent chats, including ones you started in Corsair, show when the chat is empty; open one to pick it up where it stopped (⌘⇧R for all of them). It runs on your Corsair credits, so it needs no Raycast AI. |
| My Items | Your open to-dos, with what needs you first and the email, issue or doc each one links. Mark them done. |
| Add Item | Add a to-do in one line, from anywhere. |
| Manage Apps | Who you're signed in as, your credits, your connected apps and accounts, and every app you can add. Connect, reconnect or add another account, and browse what each app can do. |
| Search Routines | Routines and their recent runs. Pause, resume or remove one, or answer a question a new routine is waiting on. |
| Create Routine | Describe an automation in plain words ("every Friday at 5pm, post this week's merged PRs in #eng") and Corsair builds and tests it. Routines live in your GitHub repo, so connect one first on your Home page at [hub.corsair.dev/me](https://hub.corsair.dev/me). |
| Search Memories | The facts and preferences your AI tools can recall. Edit or delete them. |
| Save Memory | Save one in a line. |
| Upload Files | Send files to Corsair Files, so your apps and AI tools can use them. On macOS, files selected in Finder are picked for you. |
| Items Needing You | A menu bar count of the items waiting on you (macOS). |
| Connect AI Clients | One-click setup for Claude, ChatGPT, Cursor, VS Code, Claude Code, Codex, Gemini CLI and Zed. |

## Raycast AI

These need Raycast AI, which comes with Raycast Pro. Without it, Chat with Corsair gives you Corsair's own assistant.

- Type **@corsair** in AI Chat or Quick AI and ask anything about your work, or ask it to act: "@corsair open a GitHub issue for the bug Sam reported in #support". Raycast AI uses Corsair's MCP server directly, so it has every tool Corsair has.
- Type **@corsair**, choose **Search Records** and pick an email, issue or doc to attach it to the chat as context.
- Two skills come with it: **Daily Brief** (what's new and what needs you) and **Meeting Prep** (everything about the people in your next meeting).

## Signing in

You need a Corsair account. It's free to start at [hub.corsair.dev](https://hub.corsair.dev).

The first command you open asks you to sign in to Corsair in your browser and pick which of your links Raycast uses. Raycast AI asks once more the first time you use @corsair, because Raycast keeps AI sign-ins separate from extension commands. To sign out, use **Sign Out of Corsair** in any command's actions.

The extension talks only to Corsair (`mcp.corsair.dev`, `hub.corsair.dev` and `auth.corsair.dev`). It sends nothing anywhere else and has no analytics.
