# OmniFocus

> [!IMPORTANT]
> You need an OmniFocus Pro subscription for this extension to work.
> See [the OmniFocus feature overview](https://www.omnigroup.com/omnifocus/features#Automation)

## Commands

### Quick Add to Inbox

Quickly add a task to your OmniFocus inbox directly from Raycast. Type your task and press Enter.

### Add Task

Add a task to OmniFocus with additional options:

- Project
- Defer, planned and due dates (planned dates need OmniFocus 4.7 or later)
- Tags, including new tags created on the fly
- Flagged status
- Note

### Capture Tasks with AI

Select or copy a message, then run **Capture Tasks with AI**. Review the suggested tasks and dates, uncheck any tasks you want to skip, and add optional notes. Press **⌘↩** to save or **Esc** to cancel before saving. The command checks for similar unfinished tasks locally. If a batch stops partway through, check OmniFocus before retrying.

- Use OmniFocus Pro 4.7 or later with a database that supports planned dates. Automatic planning prefers 9 am two days before a deadline or the next daytime hour. Date-only deadlines use 5 pm. Check inferred dates before saving.
- Default reminders are 48 hours before the deadline or at a fixed offset before the planned date. Past reminders are skipped. Explicit timing in the source takes precedence.
- In this command’s preferences, choose Raycast AI (requires AI access) or an OpenAI-compatible Chat Completions endpoint. Set the custom base URL, model and optional API key. Use HTTPS or a local server such as `http://127.0.0.1:11434/v1`.
- **Privacy** — Only this command uses AI. It asks before the first request. It reads the selection, falling back to the current clipboard by default. The selected provider receives that text, the time and time zone, extraction rules and, with AI matching enabled, project and tag names. Choose **Match Names Locally** or **Inbox Only** to keep those names local. Task titles used for duplicate checks and notes added during review stay out of the request. Each task retains the source text unless you turn this off.

### Search Tasks

Search all your remaining tasks (in the inbox and every project), or the tasks of any built-in or custom perspective. Pick All Tasks or a perspective from the dropdown next to the search bar, and group the tasks by project, tag or priority with Group by (⌘G). From this view you can:

- See task details such as dates, tags, project and note
- Complete or delete tasks
- Clean up the perspective
- Open tasks in OmniFocus (⌘O)

Note: listing a perspective switches the front OmniFocus window to it (All Tasks doesn't). This is a limitation of OmniFocus scripting.

## Preferences

Search Tasks has three preferences:

- **Show Details by Default**: show the details panel next to the list
- **Default Perspective**: the perspective to open with, such as Inbox (All Tasks if empty)
- **Default Grouping**: none, by project, by tags or by priority
