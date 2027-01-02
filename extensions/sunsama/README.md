# Sunsama for Raycast

Create, view, and manage your Sunsama tasks without leaving Raycast.

## FYI

This is an unofficial extension and isn't affiliated with Sunsama. It runs on
Sunsama's official MCP server, so everything it does is something Sunsama
supports on purpose.

Sunsama is a paid service. You'll need a Sunsama subscription to keep using this
extension once their 14-day free trial ends.

## Setup

There isn't any. The first time you run a command, Raycast opens Sunsama in your
browser and asks you to authorize the extension. Approve it and you're done —
access refreshes itself after that, so you shouldn't ever have to think about it
again.

If you do need to disconnect, run **View Today's Tasks** and pick **Sign Out of
Sunsama** from the actions. That also clears your saved tasks and default channel.
The same goes for a sign-in that expires, since the next one may be another account.
The next command you run will ask you to sign in again.

## Commands

### Add Task

Adds a task to today, or whatever day you pick.

The Task field takes three shapes. You can type a plain title, paste a link, or
paste a link followed by a title:

| What you type              | What you get                                  |
| -------------------------- | --------------------------------------------- |
| `Fix the contact form`     | A task with that title                        |
| `<link>`                   | A linked task, titled from the item itself    |
| `<link> Fix the form`      | A linked task titled "Fix the form"           |

Paste a link from anything Sunsama connects to — Trello, GitHub, Todoist,
ClickUp, Jira, Linear, Asana, Notion, Gmail, Slack — and it comes through as a
proper linked task with the provider's icon and a click-through to the original,
not just a URL sitting in the notes. Sunsama does the lookup on its end, so
there's no API key for you to go dig up.

You can also set notes, a channel, a time estimate, Focused or Parallel mode, a
priority, a due date, a weekly objective, subtasks, and whether the task lands at
the top or bottom of the day.

### View Today's Tasks

Today's tasks in Sunsama's own order. From here you can start and stop timers,
mark things complete, edit a task, set planned time, snooze to another day, move
tasks around, open the linked item, manage subtasks, and delete.

Turn on **Show Task Details** in the preferences of this command or View This
Week to open a side pane with the selected task's notes, subtasks, channel,
objective, priority, due date, focus mode, planned and tracked time, calendar
slots, the linked item (Trello, Google Tasks, ...), and where a calendar event
came from.

Timers work on subtasks too. If a subtask timer is running — even one you started
in the Sunsama web app — hitting Stop Timer on the parent task stops the right
one.

You can also set a task to **Focused** or **Parallel**, give it a priority or a
due date, link it to one of the week's objectives, and add time you worked
without a timer. Two Parallel tasks can have timers running together, and Sunsama
splits the time between them.

### View This Week

The week's objectives, then its tasks day by day, with the same actions as
View Today's Tasks. Add and complete objectives from here too.

If your week in Sunsama doesn't start on Monday, change **Week Starts On** in the
extension's preferences.

### Set Default Channel

Picks the channel new tasks default to. Sunsama has no "list all channels"
endpoint, only search, so this list is search-driven — start typing and it
narrows.

## Widgets

Add these to the top of Raycast's Root Search from Manage Widgets:

- **Tasks** — what's left this week, with running timers and today's tasks
  first. Its settings can narrow it to today.
- **Weekly Objectives** — the week's objectives and which ones are done.

If you add a widget before signing in, use its **Sign in to Sunsama** action.

Click a task to open it in Sunsama, or use its actions to start a timer, complete
it, or switch it between Focused and Parallel. Without a workspace URL or deep
links set up in the extension's preferences, clicking opens View This Week
instead.

## Ask Raycast AI

The extension is also an AI Extension. Mention it in Raycast AI Chat with
`@sunsama` and ask in plain words:

- `@sunsama what's on my plate today?`
- `@sunsama add a task to call the dentist tomorrow, 15 minutes`
- `@sunsama mark 'Write release notes' as done`
- `@sunsama start the timer on Write release notes`
- `@sunsama push Write release notes to Monday`
- `@sunsama run Write release notes in parallel`
- `@sunsama what are my objectives this week?`

The AI can list a day's tasks and channels, add tasks (with notes, a channel,
planned time, subtasks, Focused or Parallel mode, a priority, a due date, an
objective, or a pasted link), edit, complete, reschedule, and
delete tasks, add subtasks, start or stop timers, log time, and list, add, or
complete weekly objectives. Editing, completing, rescheduling, or deleting a
task, logging time, or adding or completing an objective asks you to confirm
first, and deleting is marked as destructive. Adding tasks or subtasks and
starting or stopping a timer run straight away.

## Time input

Anywhere you type a duration, all of these work:

| Input    | Meaning       |
| -------- | ------------- |
| `90`     | 90 minutes    |
| `45m`    | 45 minutes    |
| `1h`     | 1 hour        |
| `1h 30m` | 90 minutes    |
| `1:15`   | 1 hour 15 min |

One thing worth knowing: if a task has subtasks with their own planned times,
Sunsama adds those up to get the task's time. So setting a time on the parent
means clearing the subtask times first. The extension asks you before it does
that.
