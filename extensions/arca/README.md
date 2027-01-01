# Arca

Manage your Arca tasks without leaving Raycast. Create tasks, review everything assigned to you, see what's coming up, and keep an eye on your day through Root Search widgets.

## Commands

- **Create Task**: Fill a quick form to create a task in any workspace and list, with status, priority, assignees, start date, and due date.
- **My Tasks**: See all tasks assigned to you across every workspace, grouped by priority. Filter by workspace or toggle completed tasks on and off.
- **Planned Tasks**: See tasks that have a due or start date, grouped into Overdue, Today, Tomorrow, and upcoming dates. Filter by workspace.

## Widgets

Add Arca widgets from **Manage Widgets** in Raycast:

- **Planned Tasks**: A date-sorted list of overdue, today, and upcoming tasks. Configure the upcoming window and choose whether to show dates, status, and task IDs.
- **My Tasks**: A focused queue of actionable assigned tasks, ordered by urgency and priority. Optionally enable Focus Mode for urgent and high-priority tasks only.
- **Task Pulse**: Counts for overdue, due today, in progress, and high-priority tasks.
- **Today**: A one-line summary of overdue and due-today work, plus what's coming next.
- **Upcoming Load**: Weekly charts of task volume from due or start dates over the next four weeks.
- **Task Breakdown**: Ring gauges showing overdue, today's progress, in progress, and high-priority shares.
- **Next Deadline**: A live countdown to your next upcoming due or starting task.

### Filtering Widgets

Each widget can show a different slice of your work. Select a widget in Root Search, open its action panel with `⌘K`, and choose **Choose Widget Filters…** to pick:

- Workspaces
- Lists (including their folder path)
- Statuses
- Priorities
- Labels

Each widget stores its own selection. Leave a scope set to **All** to show everything.

## Setup

This extension requires an **Arca API key**.

> **Arca plan:** Arca API access is available without a paid plan — no paid subscription is required to generate an API key.

1. Open the [Arca web app](https://web.getarca.app) or the desktop app.
2. Go to **Settings → API**.
3. Generate a new API key and copy it.
4. Open Raycast, run any Arca command, and paste the key into the **Arca API key** preference field.

## Preferences

| Preference               | Description                                                                                               |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| **Arca API key**         | Required. Your personal API key for authenticating with the Arca API.                                     |
| **Show Completed Tasks** | When enabled, completed and cancelled tasks are shown in My Tasks and Planned Tasks. Disabled by default. |
