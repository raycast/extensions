# Raycast Extension for OpenTodo

An **unofficial OpenTodo client** for Raycast. Manage tasks, people, notes, habits and time in your self-hosted **[OpenTodo](https://open-todo.app)** workspaces.

> This extension is an independent community project for OpenTodo and is not made by or affiliated with the OpenTodo project.

## Highlights

- Switch workspaces with `⌘⇧W`. The extension respects workspace feature settings and token permissions.
- Prepare for a call in **People**, append a thought to a pinned note, or split one task across several afternoons in **My Tasks**.
- Open saved lists and preview live filters with the same evaluator OpenTodo uses. OpenTodo also determines which workspace a task belongs to, whether it is available and what it blocks.
- Create tasks with Quick Add or the task form, including a start date and time. Manage notes, habits, timers, objectives and routines from Raycast.
- Cached data is separated by server and token. Lists refresh in the background, and failed actions roll back. The extension refuses redirects when sending credentials and hides encrypted text.

## Setup

The extension supports macOS and Windows. The menu bar and its configuration are available on macOS only. For the shortcuts below, use `Ctrl` for `⌘`, `Shift` for `⇧` and `Alt` for `⌥` on Windows.

Use [OpenTodo v1.29.0](https://github.com/OpenTodoApp/OpenTodo/releases/tag/v1.29.0) or later, or a development build that includes [the task query API](https://github.com/OpenTodoApp/OpenTodo/pull/2962). If Raycast asks you to update, upgrade your server and choose **Retry**.

| Feature | First supported OpenTodo release | Access |
| --- | --- | --- |
| Work blocks | v1.31 | Calendar enabled in the workspace. Planning accepts a workspace-scoped write token. Starting Focus also needs Time Tracking, Focus and an account-wide Full token. |
| Pinned notes | v1.32 | Notes enabled. Workspace tokens can see your pins. Changing pins and appending require an account-wide Full token. |
| People and Keep in Touch | v1.34 | Account-wide Full token, even for browsing. |

1. In OpenTodo, open **Settings → Integrations → API tokens → New token**. Start with a **workspace-scoped token** (`otw_…`). Choose **Workspaces → Only these** and select the workspaces Raycast needs. Use **Read** if you only browse.
2. Open an OpenTodo command in Raycast. Enter the final HTTPS URL of your server (for example `https://todo.example.com`) and paste the token into **API Token**. HTTP is allowed only for a server on the same machine (`localhost`, `127.0.0.0/8` or `[::1]`).
3. Optionally enter a workspace name or ID in **Default Workspace**. Leave it blank to use your last selection or OpenTodo’s default workspace. Exact IDs take precedence over names. Use an ID if two workspaces have the same name.

Quick Add and Quick Capture Note check the current workspace list before saving. If you lose access to the selected workspace, switch to another one and try again.

OpenTodo keeps one [daily note per day](https://github.com/OpenTodoApp/OpenTodo/blob/main/docs/api.md#daily-notes) across all workspaces. When you open a missing day, confirm to create or restore it using your OpenTodo project and template settings. Raycast only appends text if the note belongs to the selected workspace. Creating a daily note or appending to a note requires an account-wide token with write access.

The active workspace, pinned task and menu bar sections are saved separately for each server and token. Changing either starts with fresh settings. Switching back restores your previous settings.

Use an account-wide token (`ot_…`) only for routes that require it. Workspace-scoped tokens can read preferences, saved lists and task queries. Quick Add parsing, habits, timer controls, objectives, activity and Away mode need an account-wide token. Choose **Read** for account-wide browsing and **Full** only for account-wide actions that need write access. See [OpenTodo’s token scopes](https://github.com/OpenTodoApp/OpenTodo/blob/main/docs/api.md#token-scopes).

## People and conversation briefs

Open **People**, type a name, nickname or circle, then press **Enter**. The conversation brief shows the person's local time when available, last contact, five recent interactions and open tasks grouped by **Talk About**, **Waiting For** and **About**. Use `⌘⇧W` to change which workspace's tasks you see. Contacts and history are personal across workspaces.

- From an open task, choose **Link to Person** (`⌘⌥L`). Press **Enter** for **Talk About**, or choose another group in Actions. The person needs no account and receives no invitation or notification. **Waiting For** also clears assignees and puts the person's name on the task, where project members may see it. Raycast asks before doing this.
- After a call, choose **Log Interaction** (`⌘L`) for a date, contact method and optional summary. **Log Contact Today** (`⌘⇧L`) records just the date.
- Use **Keep in Touch** for catch-ups due today or overdue and birthdays in the next 30 days. OpenTodo uses the person's own rhythm or the shortest rhythm of their circles. Zero turns off catch-ups. **Snooze** (`⌘S`) hides both reminders until tomorrow, next week or next month. Choose **Snoozed** to resume early.

The directory stays out of menu bar items, widgets, the extension's persistent cache and Raycast AI tools. Use OpenTodo for encrypted contacts.

## Pinned notes

Choose **Pin Note** or **Unpin Note** (`⌘⇧P`) in **Notes & Daily Note**. Your OpenTodo pins appear above recent notes. Pinning a shared note is private. Text you append to it is visible to anyone who can read the note.

In **Quick Capture Note**, use `pin:` as the title to choose a pin and review your text. Use `pin:Session Log` and a body to append directly to a pinned note named *Session Log*. The title must match exactly, ignoring case, in the chosen workspace. A missing or ambiguous match leaves your notes unchanged. Ordinary titles create notes and `daily` still opens or appends to today's daily note.

## Work blocks

Choose **Plan a Work Block** (`⌘⌥B`) on an open, non-repeating task without a fixed time zone. Pick **30**, **60** or **90 minutes** and a start time. Repeat to add another block. OpenTodo stores the last block as the task's do-on date and estimate. The hard deadline stays unchanged. Raycast checks for schedule changes before saving and warns about overlaps in the same workspace.

For a **Someday** task or a block before the task’s start, Raycast asks before moving **Start** to the block’s day and clearing the start time. Cancel to keep editing without saving. If you defer a task elsewhere, its blocks stay off earlier days. Today and today’s blocks both wait for any start time you set.

**My Tasks → Work Blocks** shows the plan by day. Use Actions to edit a block, add another or remove one from a split task. To clear the last do-on time, use **Edit Task**. Completing a task releases future extra blocks. OpenTodo keeps the do-on date and blocks that have started.

**Today** shows the daily total beside the first open group. A report with 30 minutes this morning and an hour tomorrow contributes 30 minutes to today’s plan. A deadline today won’t pull tomorrow’s scheduled time into that total. **Upcoming** shows the task once, on its first scheduled day in the range. Use **Work Blocks** to see individual slots.

Choose **Start Focus** on today's blocks in either **My Tasks → Work Blocks** or **Time Tracking & Focus**. Scheduling alone records no time. The countdown starts when you choose Start Focus, for the block's full length. Use **Finish Focus** when it ends to stop the server timer and cap the entry at the planned duration.

## Saved views and filters

**My Tasks** and the menu bar load [saved lists](https://github.com/OpenTodoApp/OpenTodo/blob/main/docs/api.md#a-views-tasks) from OpenTodo. **Search Everywhere → Live Filter Query**, custom menu bar filters and the Get Tasks AI tool send unsaved queries to the same server evaluator. The server returns matches in order and explains unknown names. Trying a query never creates a view.

Single-workspace task lists ask OpenTodo for that workspace’s [task state](https://github.com/OpenTodoApp/OpenTodo/blob/main/docs/api.md#task-queries). Dependencies outside the selected workspace are excluded. **All Workspaces** includes dependencies visible to your token. Server-side query evaluation is unavailable on end-to-end encrypted accounts.

Encrypted titles and bodies appear as `[Encrypted]`. Use OpenTodo to edit that text. Raycast checks account encryption before sending text, including habit notes and live filters. You can still change a task’s priority, complete a task or check in on a habit without a note.

**Edit Task** sends only the fields you change. If another device edits the description while you are editing it, Raycast keeps your draft open. If a new search result has no confirmed workspace yet, choose **Refresh to Resolve Task Workspace** to load its move actions.

Raycast checks the server’s public `/api/v1/openapi.json` before the first authenticated request. Make sure your reverse proxy serves that path. If required operations or task state are missing, the extension asks you to update the server.

## Root Search widgets

Run **Manage Widgets** in Raycast and add **Open Tasks**, **Focus**, and **Habits**. Set each to one third of the row for three side-by-side columns. Raycast allows one instance of each widget.

| Widget | What it shows | How to use it |
| --- | --- | --- |
| **Open Tasks** | Today and overdue by default, or Tomorrow, Next 7 Days, or All Open Tasks | Click a task to open it. Open the full list from the card to see all matches. |
| **Focus** | A suggested task, countdown or running timer | Click the suggestion or press **Enter** to start. Press **⌘K** to choose another task, change the duration, pause, extend or finish. |
| **Habits** | Pending Today or All Active, with pending habits first | Click a pending habit to log it. For an amount goal, a click adds one step. |

Use **Configure Widget** on each card to set independent filters. Leave **Workspace** blank to follow the active workspace, enter `*` for all accessible workspaces, or enter a workspace name or ID. **Project** takes a name or ID within that scope. If names repeat, use the ID. Opening a widget’s list keeps the filters for that view without changing your saved workspace.

In **Open Tasks**, **Next 7 Days** covers the seven days starting tomorrow. It checks start dates, due dates, deadlines and scheduled work blocks. A task that starts tomorrow with no due date appears in both **Tomorrow** and **Next 7 Days**. Split tasks appear once per list, even if they have several blocks that day.

At one-third width, each list page shows three rows. Use **⌘⇧↓** and **⌘⇧↑** to page through up to 12 items. Raycast refreshes the cards when shown and every five minutes in the background.

### Starting a focus block

Focus first looks for a task pinned with **Pin as Focus Task** in My Tasks. With suggestions enabled, it then checks today’s OpenTodo focus list and finally picks the highest-priority available task in Today. You can turn off suggestions in **Configure Widget** and set a default of 15, 25, 45 or 60 minutes, or choose an open-ended timer. The initial setting is 25 minutes.

Raycast manages the countdown. OpenTodo syncs each work period as a time entry on the task. Pausing closes the entry and resuming starts a new one, so breaks are excluded. **Choose Finish Focus when the countdown reaches zero.** The server timer keeps running until you finish. Stopping through this extension on the same connection caps the entry at the planned end, including any five-minute extensions.

If a paused task was deleted or moved out of view, choose **Finish Paused Focus** in **Work Blocks**, **Time Tracking & Focus** or the Focus widget. This clears the pause without logging more time. If the task is in another workspace, you can switch there to resume it instead.

OpenTodo’s API exposes native Focus sessions as read-only. The widget shows their live countdown or elapsed time and opens OpenTodo to manage them.

Starting a timer from a task, the menu bar or **Time Tracking & Focus** checks for a running timer across workspaces. Finish a running Focus countdown before switching tasks. For ordinary timers, Raycast asks before switching and checks again after you confirm. **Stop Running Timer** checks the selected entry before stopping it. If you switched tasks on another device, refresh **Time Tracking & Focus** to see the current task.

## Commands (16)

| Command | Mode | Description |
| --- | --- | --- |
| **My Tasks** | View | Today (Focus, Overdue, Day Parts, Blocked, Capacity & Today Limit, Done Today + Log a Win), Inbox, Upcoming, Anytime (Available), Time Sectors, Someday, Completed, Trash (Restore/Purge), Projects, Labels, Saved Views (evaluated by OpenTodo), Urgency sorting, Quicklinks |
| **Quick Add Task** | No-View | Native 10-language NLP (`POST /api/v1/quick-add/parse`): dates, times, `#project`, `@label` (auto-created in active workspace), `p1–p4`, `+estimate`, `spent/estimate`, `~energy`, recurrence, reminders, inline links, and `reuse: true` on reusable lists |
| **Create Task** | View | Task form with separate start and due times, OpenTodo API defaults (`workspace.default`, `/me` opt-in features, `project.billable`, `default_reminder`), optional clipboard/selection title prefill, and draft preservation until saved |
| **Projects & Reusable Lists** | View | Nested projects, Flow Modes (`parallel`, `sequential`, `area`), Reusable Lists with batch auto-reopen, Sections, Project Notes, Archive |
| **People** | View | Conversation briefs, linked tasks, interaction history, catch-ups and birthdays |
| **Notes & Daily Note** | View | Pinned and recent notes, Today's Daily Note (`⌘D`), Note Templates (`{{date}}`, `{{weekday}}`, `{{time}}`, `{{title}}`), Markdown preview, outgoing links & Backlinks, safe concurrent append (`⌘⇧A`), Convert Note to Task |
| **Quick Capture Note** | No-View | Create a standalone note, append to today's note with `daily`, or target a pinned note with `pin:` or `pin:Title` |
| **Habits** | View | Scheduled, Target (`N/week` or `N/month`), and Amount (`+step` / `set_amount`) habits; Done (`Enter`), Tiny (`⌘T`), Skip (`⌘⌥S`), Check-in note / past-day fix (`⌘L`), 28-day visual strip, Strength, Streaks, At-Risk badges, Graduate/Resume |
| **Time Tracking & Focus** | View | Today's work blocks, active timer or Focus session, manual entries and daily totals |
| **Stop / Start Timer** | No-View | Immediately stops the running timer, or opens Time Tracking if none is running |
| **Objectives, Review & Away** | View | Quarterly & Weekly Objectives (5-open cap), Workspace Activity feed, Quick Stats, and Away Mode (vacation/sick skip + pause reminders) |
| **Routines & Automations** | View | Run workspace/global routines, dry-run tests, apply/dismiss AI Proposals, and Undo recent runs |
| **Search Everywhere** | View | Search across Tasks, Notes, Projects, Labels, and Saved Views — plus **Live Filter Query** mode (`p1 & !blocked & energy: deep`) |
| **Menu Bar Tasks & Timer** | Menu Bar | Live running timer, pinned Focus task, customizable task/project/saved-view/filter sections, pending Habits, inline Quick Switch View, and Workspace Switcher |
| **Customize Menu Bar Sections** | View | Enable/disable (`Enter`), reorder with Move Up and Move Down, set title-count source (`⌘T`), set max items (`⌘E`), and add any Project, Saved View, Label, or Custom Filter (`⌘N`) to the Menu Bar |
| **Switch Workspace** | View | Switch active workspace (or **All Workspaces** for Today/Upcoming/Search/Menu Bar), inspect per-workspace stats, toggle the 8 workspace feature flags, or create a workspace |

## Raycast AI Tools (12)

Mention `@opentodo` in Raycast AI with full workspace awareness:
`get-workspaces`, `get-tasks`, `create-task`, `update-task`, `complete-task`, `get-projects`, `get-notes`, `create-note`, `get-habits`, `log-habit`, `manage-timer`, `get-objectives`.

## Key Shortcuts

- `⌘⇧W` — Switch Workspace from any view
- `⌘⇧E` — Complete / Reopen task
- `⌘D` — Quick Reschedule (in Tasks) / Today's Daily Note (in Notes)
- `⌘T` — Start / Stop Time Tracker (in Tasks) / Log Tiny Version (in Habits) / Set Menu Bar Count Source (in Customize Menu Bar)
- `⌘⌥S` — Change Sort Order (in Tasks) / Skip Today (in Habits)

## License & Brand Attribution

The extension source code is licensed under the MIT License.

The app icon and both menu bar marks are unmodified images from the [OpenTodo brand kit](https://github.com/OpenTodoApp/OpenTodo/tree/main/brand). The OpenTodo mark is licensed under [AGPL-3.0](https://github.com/OpenTodoApp/OpenTodo/blob/main/LICENSE). See [NOTICE](NOTICE) and the [press kit](https://open-todo.app/press-kit/) for attribution and usage guidance.
