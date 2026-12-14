# PerspecTask

Manage your [PerspecTask](https://perspectask.com) tasks from Raycast: add a task in a few keystrokes, find it by its deadline, move it along, and track your time from the menu bar.

## Setup

1. Sign in at [app.perspectask.com](https://app.perspectask.com).
2. Open **Account**, go to **API Keys**, create a key and select all scopes.
3. Copy the key (it starts with `pt_live_`) and paste it into the **API Key** field when Raycast asks for it.

## Commands

- **Create Task**: a title, a description, a deadline (today, this week, next quarter, lifetime and more, or any specific day, week, month, quarter or year from a date picker), a priority and an optional parent task. The new task opens in PerspecTask, and unsent text is kept as a draft when you close the form.
- **Search Tasks**: your open tasks grouped by day, week, month, quarter, year and lifetime, with filters for all tasks, scheduled, overdue, done or a status. From a task you can mark it completed, change its status, priority or deadline, start or stop a timer, edit it, add a subtask, add it under a parent task or take it out of one, see its subtasks and history, add KPI targets and readings, link or unlink GitHub pull requests, or cancel it.
- **Timer** (macOS menu bar): the running task's total tracked time as a clock (00:22, 01:21:03), refreshed every minute and every second while the menu is open, and today's tracked time, with Stop Timer (click the task to open it in PerspecTask) and a quick start for the last 8 tasks you timed.

  ![The Timer in the macOS menu bar](media/menu-bar-timer.png)

- **Search Timers**: your recent timers by day, with the time tracked today, and a form to correct a timer's start or end.
- **Recent Changes**: what changed in your tasks over the last 7 days.

## Encrypted tasks

End-to-end encrypted tasks stay private: the extension can't read their title or description, so it hides them. Decrypt a task in the web app to use it from Raycast.

## Privacy

The API key is stored by Raycast and only sent to PerspecTask.
