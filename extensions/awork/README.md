# awork for Raycast

This is a Raycast extension with commands for the work management platform [awork](https://www.awork.com/).

## Installation & Authorization

To use this extension you need to add an API client to awork. You can add this under "(Workspace) Settings / Integrations / API clients" and you may need admin rights. However, the users of the extension will only be able to see/access the projects that they are individually allowed to see in your workspace.

Please enter something like:

- Name: `awork Extension for Raycast`
- Client ID: `raycast-awork-extension`
- Redirect URI: `https://raycast.com/redirect?packageName=Extension` (hit the "+")

Then copy/save the generated new client secret.

After installing the extension from the Raycast store, you'll need to enter your _client ID_ and _client secret_. You will be prompted to login on an awork login page, which will then redirect you back to Raycast. That's it.

## Widgets

Open **Manage Widgets** in Raycast to add any of the three awork widgets. Configure each card in
**Settings → Extensions → awork**. Widgets refresh every five minutes and have a **Refresh** action.
When you save a time entry or create or edit a task in this extension, running widgets refresh the affected
views. Stopped widgets fetch updates when Raycast next runs them. If a refresh fails, the widget can show
a marked, cached result from the same account and local day.

- **Tracked Time Today** adds up your booked time for the local day. Set **Daily Goal** in hours
  (default 8, range 0.5–24). The ring fills at 100%, while the time and percentage keep increasing.
  Click the card to **Log Time**, or choose **Open Time Tracking in awork** to see your day in the browser.
- **Task Count** shows open tasks in three views. **New Tasks** includes assignments from today and the previous six local calendar days
  and is a subset of **My Tasks**. Both exclude closed projects. **Private Tasks** counts your open private
  tasks. Click a row or press `⌘ 1`, `⌘ 2`, or `⌘ 3` on Mac with the widget selected to open its list in Raycast.
  The combined widget's action panel offers the three browser views and **Refresh**. Each row and each
  single-count widget opens in Raycast first and offers the browser as the second action.
- **Recent Projects and Tasks** shows up to 3, 6 (default), 9 or 12 distinct items. Choose projects, tasks
  or both. Completed tasks and closed projects are hidden by default. Click an item to open it in awork.
  Item actions let you copy its URL or log time. Projects also offer **Create Task** and **Show Project Tasks**.

The **Activity Source** setting determines the order of recent items.

- **Recently Tracked** (default) checks up to 200 recent time entries across awork. A booking on a project task
  can surface both the task and its project.
- **Recently Used** uses this extension's local history of items opened, created, edited or booked against.
  It keeps up to 60 item IDs per user on this device and looks up their current details in awork.
- **Recently Updated** shows changes by anyone in your workspace for items you can access.

## Commands

### Search Projects

<img width="800" alt="Search Projects Command" src="metadata/awork-3.png" />

Browse/search your projects by project or client name.

The following actions are available:

- Open in Browser `⏎`
- Copy URL to Clipboard `⌘⏎`
- Copy Project Mail Address `⌃E`
- Log Time `⌃⌘⏎`
- Create Task `⌃C`
- Show Project Tasks `⌃⏎`

### Search Tasks

<img width="800" alt="Search Tasks Command" src="metadata/awork-1.png" />

Browse/search your tasks and optionally filter them by project.

Use the dropdown next to the search field to choose **All**, a specific project, or one of the three views below.
Each view is also a standalone Raycast command, so you can assign it a hotkey or alias.

- **New Tasks** shows open tasks assigned to you since local midnight six days ago, including today.
- **My Tasks** shows all open tasks assigned to you, including new ones.
- **Private Tasks** shows your open private tasks.

These views match the **Task Count** widget and exclude completed tasks even when **Show done tasks** is on.
The two assigned views also exclude closed projects. **All** includes both project and private tasks.

The following actions are available:

- Open in Browser `⏎`
- Copy URL to Clipboard `⌘⏎`
- Edit Task `⌃E`
- Create Subtask (if available) `⌃C`
- Copy Task ID `⌃I`
- Log Time `⌃⌘⏎`

### Create Task / Edit Task

<img width="800" alt="Log Time Command" src="metadata/awork-4.png" />

Create project or private tasks without leaving Raycast, either with the Create Task command or with `⌃C` in the
project search, which prefills the selected project. In the task search, `⌃C` creates a subtask of the selected task
and `⌃E` opens it prefilled for editing.

Tasks without a project are created as private tasks. Selecting a project enables parent-task and task-list selection,
workflow-specific statuses, and assignees. All tasks support type of work, description, start and due dates, planned
effort, and priority.

Press `⌘⏎` to save the task or `⌘⇧⏎` to save it and open it in the browser.

### Log Time

<img width="800" alt="Log Time Command" src="metadata/awork-2.png" />

Log time for a task or project right in Raycast. Press `⌘⏎` to submit.

Time can also be logged on private tasks. If **Prevent tracking time without a project selected** is enabled in your
workspace's workday settings, only admins can do so.

### New AI Thread

Open your workspace's awork AI page in the browser directly from Raycast. Select **New AI Thread** and press `⏎`
to open it, or fill in the optional **Prompt** argument first — for example, `Plan my week`.

The prompt is prefilled in awork's AI chat so you can review and send it there. Leave the argument empty to open
the AI page without a prompt.

### Raycast AI

Use `@awork` to search projects and tasks, log time, or create and edit project and private tasks in natural language.
Raycast AI can resolve project task statuses, task lists, assignable project members, and other task details. Creating
or editing a task always shows a confirmation with the requested details before anything is written to awork.

## Credits

The awork Extension for Raycast was developed by [Hypercode](https://hypercode.de/), a digital product studio based in Cologne, Germany.

## Disclaimer

This project is not affiliated with, associated with, authorized by, endorsed by, or in any way officially related to awork. The official awork website can be found at https://www.awork.com/. "awork" and related names, marks, emblems and images are registered trademarks of their respective owners.
