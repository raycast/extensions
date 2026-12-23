# Orca

Raycast extension for the [Orca](https://orca.stably.ai) agent orchestrator.

> Unofficial and community-maintained. Not affiliated with, endorsed by or
> supported by Stably, the makers of Orca. The icon is Orca's own app icon,
> used to make the extension recognisable.

Its job is to answer one question fast: **which agent is stuck waiting on me?**

## Commands

### List All Agents

Agents that stopped for input lead the list in their own **Waiting for input**
section, longest wait first — the one blocked for 40 minutes sits above the one
blocked for two. Right under them, **Finished, not seen** holds the agents
that are done but still carry Orca's unread dot, most recently finished first.
Everything else is grouped by project below — or, with **Group List By** set to
*Status*, into *Working*, *Finished* and *Other terminals*. Outside a project
section each row names its project next to the branch, in grey after the title:
Raycast puts nothing but the icon before it. With the details pane open, which
hides that grey text, the project goes back in front of the title. The list re-reads Orca every 5 seconds while open, so a wait
time never goes stale.

The icon on the left is the row's state — red question mark waiting, green
check finished unseen, blue circle working, grey check finished, terminal for
the rest — and the agent gets its own coloured tag on the right. Each row also
shows how long it has been waiting, and — in the details pane (`⌘D`) — the task, the agent's last reply and
the raw terminal, plus what it is blocked on, e.g. `AskUserQuestion` or a `Bash`
command awaiting permission.

**Row titles.** Orca names a pane from its first prompt, but gives up on things
like a bare slash command and leaves the agent's own name behind — several panes
all reading `Claude Code`. When the title is one of those, the row shows the
prompt instead, with URLs cut down to their tail: `/review work_items/450 (leave
the automation…)` rather than `Claude Code`. Titles Orca did generate are left
alone.

Actions:

| Action | Shortcut |
| --- | --- |
| Switch to terminal in Orca (focuses the app) | `↵` |
| Show/hide details (last output + metadata) | `⌘D` |
| Mark as read (clears Orca's unread dot for the whole worktree; not for chats, whose own dot only Orca clears) | `⌘⇧R` |
| Show conversation (reads the agent's transcript) | `⌘⇧M` |
| Copy terminal handle | `⌘C` |
| Copy worktree path | `⌘⇧C` |
| Show worktree in Finder | — |
| Refresh | `⌘R` |

### Show Waiting Agents

A background command that keeps a live status in the root search, refreshed
every minute even while Raycast is closed.

What it writes depends on **Root Search Subtitle**. Set to *Blocked sessions*
— the default — it lists them inline and gives up detail only as the row runs
out of space:

```
❓ checkout: Fix the VAT rou… · ❓ api: refactor the pa…   project and session
❓ checkout: Fix the… · ❓ api: refactor…                  names trimmed to fit
❓ checkout · ❓ api                                       projects alone
❓ checkout +1                                             what fits, plus a count
```

The project is never dropped before the session name is: it is what tells two
panes in different checkouts apart.

Set to *Counts only* it reports the mix instead, `2 waiting · 1 working · 3 done`,
where *done* counts only the agents that finished unseen. *Blocked sessions*
switches to these counts while nobody is blocked. With nothing to report at all
it falls back to the plain extension name rather than leave a number behind — `null` would clear the subtitle outright, and the
row would stop matching a search for "orca".

This preference reaches only this command. **List All Agents** has its own
dropdown and is not affected by it.

Pressing `↵` opens **List All Agents** showing *all* agents regardless of the
preference, with the blocked ones on top: arriving from a count of who is
stuck, the useful view is the full picture, not a list filtered down to them.

Pin this command (`⌘K` → Pin Command) to keep it at the top of the root search
without typing.

It exists as a separate command out of necessity: only `no-view` and `menu-bar`
commands can run on an `interval`, and `updateCommandMetadata` writes only its
own command's subtitle. Folding it into **List All Agents** would mean a count
that freezes at whatever it was the last time the list was opened.

### Waiting Agents (widget)

A card at the top of Root Search, added with Raycast's **Manage Widgets**. It
lists the agents waiting for input, longest wait first, then the ones that
finished unseen; with nobody waiting it shows the counts. `↵` opens **List All
Agents**, and a click on a row or `⌘1`–`⌘9` shows that agent in Orca. It follows
**Agent Types**, re-reads Orca every 5 seconds while visible and every minute
while Raycast is hidden.

### Add Prompt

A builder: pick a project, an agent and whether to branch off a worktree, write
the prompt, give it a name — saved commands are all prefixed `Orca / `, so
typing "orca" in the root search turns up the extension and every saved prompt
together — and save it as a **Quicklink**, a named entry that
lives in the root search next to commands. Typing its name and pressing `↵`
starts the agent in Orca with that prompt.

An extension cannot add commands to itself at runtime — the manifest is fixed —
so the named entry is a Quicklink pointing at **Run Prompt** with the whole
spec carried in its deeplink. Raycast stores, lists and searches it; the
extension keeps no state of its own, and the entry is renamed or deleted in
Raycast's own Quicklinks manager.

The form ends with a live preview — what the command will be called, what gets
appended at launch and which agent runs where. It is three labelled lines
rather than one block: `Form.Description` collapses newlines into a paragraph.

The agent list is every agent Orca supports, not only the ones installed here:
Raycast hands extensions a trimmed `PATH`, so probing for installed binaries
would lie more often than it helped. Each agent carries its own icon and colour
from `src/agents.ts`, used in the dropdown, in the saved command's icon and in
**List All Agents**. They are built-in Raycast icons rather than vendor logos:
Raycast ships none, Orca bundles art for only two agents, and a Quicklink's
`icon` is typed as `Icon`, so a custom image cannot go there at all.

### Run Prompt

What a saved prompt points at. With a worktree it is one call —
`worktree create --repo id:… --name … --agent … --prompt …` — and Orca does the
rest.

Without one, **Run In** decides where the prompt lands. *A new agent* starts a
fresh one in the project folder (`agent launch --agent … --prompt …`), leaving
working agents alone; Orca submits the prompt once the agent is up, so a slow
shell profile cannot swallow it. *The agent already running* sends it to the
pane of the project's most recently active agent instead — skipping panes that
cannot take input (detached, orphaned or read-only) and falling back to a fresh
agent when that project has none, so the prompt is never dropped.

**Orca is never brought to the front.** The agent starts in the background and
its pane is waiting whenever you get to it; Raycast just flashes a HUD.

**Adding text at launch.** If the saved command was built with *Add extra text
when run*, something is appended to the stored prompt after a blank line each
time it runs. Where that text comes from is chosen when saving:

| Source | Placeholder | Behaviour |
| --- | --- | --- |
| Ask, prefilled with clipboard | `{argument name="Extra" default="{clipboard}"}` | Inline field, clipboard pre-filled; clear it and nothing is appended |
| Ask, empty | `{argument name="Extra"}` | Inline field, starts empty |
| Clipboard | `{clipboard}` | Last copied text, no prompt |
| Selected text | `{selection}` | Selection in the frontmost app |
| Browser tab | `{browser-tab}` | The focused tab as Markdown; needs Raycast's browser extension |

Every placeholder is piped through `| json-stringify` so Raycast escapes the
value: quotes and newlines in the text cannot break the JSON the link carries.
And should Raycast hand a placeholder over unexpanded, the command resolves the
clipboard or selection itself, so the behaviour holds either way.

Started on its own it has no prompt to run, so it opens **Add Prompt** instead.

### Ask Bot

Lists the bots Orca knows (`orca bot list`): the default bot first, then the one
you used last, and the paused ones at the end. Pick one, type a prompt, and the extension starts a chat
with that bot in its own folder and waits for the reply, which it shows as
Markdown.

Orca is not brought to the front: the prompt is launched without `--focus`, and
the reply is read back from the chat every second and a half for up to ten
minutes. If the bot comes up in a terminal instead of a chat there is nothing to
read back, and the view says so. A prompt that starts with `--` is sent as
`--prompt=<text>`, one argument, so Orca does not take it for a flag.

| Action | Shortcut |
| --- | --- |
| Open Orca | `↵` |
| Copy the reply | `⌘↵` |
| Paste the reply | none |
| New question for the same bot | `⌘N` |
| Copy session ID | `⌘⇧C` |

A bot needs its folder to be launched: the extension finds it through the
`bot.json` files in `~/.orca/bots`, matched on the bot's id, and refuses to
guess a path when none matches.

### Ask Default Bot

The same, in one step: type the question as the command's argument and it goes
straight to the bot set in the **Default Bot** preference. With no default bot
the argument waits while you pick one from the list. A **Default Bot** that is
not a bot folder (no `bot.json` with an `id` and an `agent`) gets an empty
view with a shortcut to the preferences rather than a failed launch.

### List Automations

The scheduled automations of Orca, enabled ones first, then disabled, each group
by name. A row shows the target, the schedule in words (`Daily at 9:30 AM`,
`Weekdays at 8:00 AM`, `Event-triggered`), the status of the last run and how
long until the next one. `⌘D` opens the details pane: the prompt, the precheck
command and the metadata.

**Inspect Automation** reads the full record with `orca automations show`, with
the schedule in its own time zone, the model, the effort and the session mode.
**Run Now** (`⌘⇧R`) starts a run straight away without bringing Orca to the
front.

### List Projects

The projects Orca knows, with their folder, repository and number of worktrees.
**Focus in Orca** activates the project's first worktree and brings Orca forward;
**Show Worktrees** (`⌘↵`) lists them all, main checkout first, then the pinned
ones, and focuses any of them. A folder project cannot be activated from the CLI
yet, so it only offers to open Orca. Other actions: open the folder in Finder, the
repository in the browser, copy the path or the project id.

### Search Sessions

Full-text search over the conversations of every agent Orca has indexed
(`orca search`), Claude, Codex and the rest. Results show the matching passage
with the match in bold, the project, the branch and when the session was last
updated. A dropdown narrows the search to one agent, and `⌘S` flips between
relevance and newest first. From a result: copy or paste the command that
resumes the session, reveal the project folder or the transcript in Finder.

The search needs session indexing, which Orca can turn off in its settings; when
it is off the view says so and offers to open Orca. The text typed is passed as
`--query=<text>`, so a search that starts with `--` works too.

## Preferences

| Preference | Default | What it does |
| --- | --- | --- |
| Root Search Subtitle | Blocked Sessions | What **Show Waiting Agents** writes under its name in the root search: the blocked sessions by project and name, or plain counts. Affects that command only. |
| Group List By | Project | How **List All Agents** groups the rows below the waiting and unseen ones: by project, or by state. |
| Agent Types | All agents | Which panes count as agents, in **List All Agents** and in the root search subtitle alike: all, Claude only, Codex only, or every pane including plain shells. |
| Default Bot | none | The bot folder, inside `~/.orca/bots`, that **Ask Default Bot** sends its question to. |
| Orca CLI Path | bundled binary | Where the `orca` executable lives. |

**List All Agents** takes no preference for which states it shows. It opens on
all of them — the blocked ones lead the list anyway — and its dropdown narrows
the view to *Waiting for Input* or *Waiting & Finished* for that session.

## How state is detected

Two calls, run in parallel:

- `orca terminal list --limit 100 --json` — the live panes.
- `orca worktree ps --json` — what each agent is doing, as `agents[].state`.

They are joined on `paneKey`, which equals `tabId:leafId` from the terminal list.
`state` comes straight from Orca — no guessing from terminal output. `waiting`
means the agent asked something and is blocked on the answer; it was verified
against a live session sitting on `AskUserQuestion`.

**Show Conversation** needs the agent's Orca session ID, which `worktree ps`
reports as `agents[].orcaSessionId`. It is matched like the state, on `paneKey`,
and when that misses, on the agent's `address`, which is the terminal handle: a
pane Orca restored is listed under a `pty:` tab and leaf id and has no `paneKey`
to match. A terminal agent has no session ID until it first reports to Orca, and
until then the action is not offered. Orca cannot read every transcript (an
Antigravity agent has none), and says so in a toast.

Whether a finished agent has been seen comes from the same `worktree ps` call:
`worktrees[].unread` is Orca's unread dot. Orca keeps it per worktree, not per
pane, so every agent in an unread worktree counts as unseen, and **Mark as
Read** (`orca worktree set --worktree id:… --read`) clears it for all of them.

## Requirements

Orca.app 1.4.265 or later, installed and running. **List All Agents**, **Show
Waiting Agents**, **Add Prompt** and **Run Prompt** only need 1.4.229; the bot
commands and **Show Conversation** use `orca bot list` and `orca agent read`, which
arrived in 1.4.265 and 1.4.262. The extension shells out to
the CLI bundled with the app at `/Applications/Orca.app/Contents/Resources/bin/orca`;
override the path in extension preferences if yours lives elsewhere.

An older Orca answers a command it does not know with an error of its own, and
the extension turns that into "update Orca" rather than a failed command line.
Any other error shows what Orca said — never the command, which would carry the
whole prompt.

## Development

```bash
npm install
npm run dev     # registers the extension in Raycast and hot-reloads
npm run build
npm run lint
npm test        # node --test over tests/, no runner to install
```

Tests cover the pure functions of `src/`. For `src/orca.ts` that is the join, the
filters, the section order and the summary, run against fixtures in
`tests/fixtures/` that are real snapshots of a running Orca captured while an
agent was blocked. The parsers of the other commands (bots, conversations,
automations, projects, sessions) run against fixtures shaped like what the CLI
prints, with the names and paths replaced.

The icon is Orca's own app icon, taken from
`Orca.app/Contents/Resources/icon.icns`, the way other community extensions use
the icon of the app they drive.
