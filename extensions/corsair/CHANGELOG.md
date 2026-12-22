# Corsair Changelog

## [Fix Search, Browse Actions and Uploads] - {PR_MERGE_DATE}

- Search Corsair and the Search Records mention search work again. Corsair changed the shape of its results, and the extension failed whenever a search found something.
- Search shows where a record is, like a Slack channel or a GitHub repository, and whether an issue is open. Open in App and Copy Link fetch the link when you use them. Slack messages have no link, so Enter opens the full record.
- An app that needs you to sign in again shows up in Search as Reconnect.
- Browse Actions lists each app's actions again, with what they cost in Corsair credits.
- Upload Files works on every Corsair account and copies the file ID to give to your AI tools. It used to report a failure after a successful upload.
- Remove Search Memories and Save Memory, which almost no account could use.

## [Work With Corsair as It Is Today] - 2026-12-13

- Remove My Items, Add Item, Items Needing You, Search Routines and Create Routine. Corsair no longer offers to-dos and routines through these tools, so the commands had stopped working.
- Search Memories and Save Memory use Corsair's current `memory` tool. Memories are kept in a Corsair repo, which most accounts don't have yet; without one, the commands say so instead of failing.
- Upload Files sends files to your Corsair repo, and says so plainly when your link has none.
- Search no longer offers to turn a record into an item.
- The Daily Brief and Meeting Prep skills use only the tools Corsair serves today.
- New Corsair icon, and the count is now 1,000+ apps.

## [Publish Under the Corsair Team] - 2026-12-03

- The extension is now published under the Corsair team in the Raycast Store.

## [Remove Chat, Explain Connected Repos] - 2026-12-03

- Remove Chat with Corsair: Corsair's own assistant is gone. Use @corsair in Raycast AI, or add Corsair to another AI app with Connect AI Clients.
- My Items, Add Item, Items Needing You and Create Routine say to connect a GitHub repo when your link has none, with a link to do it.
- Upload Files names the files it saved in your connected repo, where it used to say it uploaded none.
- Count 850+ apps.

## [Initial Version] - 2026-12-03

- Search Corsair across every connected app, with full records, app filters and reconnect prompts.
- Chat with Corsair: Corsair's own assistant, on Corsair credits, with tool steps, approvals, file attachments, Try Again, and your recent chats from Raycast and Corsair.
- My Items, Add Item and the Items Needing You menu bar command.
- Manage Apps with credits, connect links and each app's actions.
- Search Routines and Create Routine.
- Search Memories and Save Memory.
- Upload Files from Finder to Corsair Files.
- Connect AI Clients for Claude, ChatGPT, Cursor, VS Code, Claude Code, Codex, Gemini CLI and Zed.
- Raycast AI through Corsair's MCP server, a Search Records mention search, and Daily Brief and Meeting Prep skills.
