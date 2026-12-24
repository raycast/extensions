# Orca Changelog

## [Open Bot Chats] - {PR_MERGE_DATE}

- Fixed opening a bot's chat from List All Agents and the Waiting Agents widget: it failed because Orca cannot activate a bot's folder. The action is now Open Chat in Orca and goes straight to the chat.

## [Waiting Agents Widget] - 2026-12-24

- New Waiting Agents widget: see which agents wait for your input at the top of Root Search, then the ones that finished unseen, and jump to any of them in Orca. Add it with Manage Widgets.
- Mark as Read is no longer offered for chat agents: it left the chat unread and cleared the dot of the other agents in its worktree.

## [List Chat Agents] - 2026-12-19

- List All Agents and Show Waiting Agents now include agents that run as Orca chats. Before, only agents in a terminal pane were listed, so with only chats the list was empty.
- A chat agent has Open Worktree in Orca in place of Switch to Terminal, which works only for terminal panes.

## [Wait for Agent Queries] - 2026-12-16

- Show Waiting Agents waits for both Orca CLI commands to finish when one fails.

## [Ask Orca Bots, Automations, Projects and Session Search] - 2026-12-03

- Ask Bot: pick one of your Orca bots, send it a prompt and read its reply, without Orca coming to the front
- Ask Default Bot: the same in one step, with the bot set in the new Default Bot preference
- List Automations: browse your scheduled automations with their schedule and last run, inspect one and run it now
- List Projects: browse Orca projects and their worktrees, and focus one in Orca
- Search Sessions: full-text search over the conversations of every agent Orca has indexed
- Show Conversation: read what an agent said, right from List All Agents
- Orca 1.4.265 or later is now required, for the bot commands and Show Conversation

## [Reliable Prompt Delivery] - 2026-10-28

- A saved prompt that starts a new agent is now submitted by Orca once the agent is up, instead of being typed in while it starts — it no longer sits in the input without Enter, or lands in the shell
- Errors from Orca show what Orca said, not the command line with the whole prompt in it
- An Orca too old for a command asks you to update it; the extension now needs Orca 1.4.229 or later

## [Finished Agents and Grouping by Status] - 2026-10-22

- Agents that finished but you have not looked at yet get their own section under the waiting ones
- Mark an agent's worktree as read right from the list
- The counts subtitle in the root search now includes agents that finished unseen
- New Group List By preference: group the list by project or by status
- The icon on the left of each row now shows its state; the project moves next to the branch
- With nobody waiting, the root search subtitle shows the counts instead of going blank

## [Initial Version] - 2026-10-02

- List every agent running in Orca, grouped by project, with the ones waiting for input on top
- Show what each agent is blocked on, how long it has been waiting, its task and its last reply
- Keep a live count of waiting agents in the root search, refreshed in the background
- Save a prompt as a named command that starts an agent in Orca, optionally in a fresh worktree
- Append clipboard, selected text, browser tab or typed text to a saved prompt at launch
