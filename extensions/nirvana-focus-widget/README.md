# Nirvana GTD for Raycast

Capture tasks in your Inbox, search across Nirvana, and pin your personal or work lists above Raycast search. This is a community extension for the Nirvana GTD service.

[中文说明](README.zh-CN.md)

## Connect your account

Open **Browse Nirvana** and choose **Sign in to Nirvana** to authorize the extension in your browser. If browser authorization is unavailable, sign in to the [Nirvana developer dashboard](https://mcp.nirvanahq.com/developers), create a personal access token, and enter it in Raycast under **Settings → Extensions → Nirvana GTD**. You can revoke access from Nirvana.

A free Nirvana account can browse, search, and create tasks or projects. Completing, reopening, editing, moving, trashing and restoring existing items require [Nirvana Pro](https://www.nirvanahq.com/mcp). Widgets require Raycast 2.16 or later on macOS.

## Commands

| Command | What it does |
| --- | --- |
| Quick Add | Sends a title directly to Inbox. Set **Default Capture Area** to assign an existing Area automatically. |
| New Task | Creates a task with a list, project, Area, or tags. Expand the extra fields for notes, deadline, and reminder. Use the action menu to create a project. |
| Quick Find | Searches open tasks, projects, and reference items across lists, including parked projects. |
| Browse Nirvana | Search lists, Areas, contexts and people. Open a project or reference list with Return. |
| Show Inbox List, Show Focus List, Show Next List | Jump straight into a daily list. |
| Show Waiting List, Show Scheduled List, Show Someday List | Review delegated, scheduled and possible future work. |
| Show Projects, New Project | Browse projects or create one directly. |
| Show Deadlines | See open tasks ordered by deadline. |

Open **Browse Nirvana** to see the directory immediately. Choose a list with Return, switch lists with **⌘P**, or press **Esc** to go back. Use **⇧⌘A** for Area and **⌘K** for tags. Open an Area from the directory to see all its open tasks, then switch lists within that Area. The direct Show commands, Quick Find and widget lists use **⌘P** for Area.

Use **⌘⌫** or **Move Task to Trash** to review the selected task and confirm deletion. Open **Browse Nirvana → Trash → Restore to Next** to recover a task. Restore moves it to Next. Manage project deletion, recurring templates and permanent removal in Nirvana.

 Press **Return** to open details, **⌘Return** to complete or reopen, **⌘E** to edit, and **⌘D** to manage dates and reminders.

## Ask Nirvana GTD

With [Raycast Pro](https://manual.raycast.com/ai/ai-extensions), search for **Ask Nirvana GTD** or type **@** and select **Nirvana GTD** in AI Chat. Connect your account in Browse Nirvana first.

- “Show my overdue tasks in the Work Area.”
- “Add a task to call the vet tomorrow in the Home Area.”
- “Mark the task called Book a checkup as complete.”

AI can look up Areas, search tasks and projects, create tasks and update or trash one open task at a time. It can also reopen completed tasks. Review the task and changes in Raycast’s confirmation prompt. Existing task updates require Nirvana Pro. A planned day sets a start date, while a deadline stays separate. Creation uses **Default Capture Area** unless you specify another Area or request an unassigned task.

## Widgets

Run **Manage Widgets** in Raycast and add Nirvana Focus, Next, Waiting, or Custom. Each widget can use a different list, Area, and tag. Choose filters with **⌘K**. Click **View More** to continue in the full filtered list. Use **⇧⌘↓** and **⇧⌘↑** to page through the card. Completion is available from the card's action menu with Nirvana Pro.

In **Configure Widget → Open With**, choose what Return and task clicks do for each card.

- **Raycast List** (default) keeps your filters, sort order and selected task.
- **Nirvana for Mac** opens the installed app and falls back to the web app if unavailable.
- **Nirvana Web** opens the web app in your default browser.

The two external options open Nirvana itself. They do not transfer filters or select a task. Use **⌘K** for the other destinations. **View More** always continues in Raycast.

## Data and artwork

The extension connects directly to [Nirvana MCP](https://www.nirvanahq.com/mcp). It uses Raycast's credential storage and keeps preferences and a change signal locally. Lists can show a recent encrypted preview from Raycast’s local cache while refreshing. Previews omit note text, are scoped to your current credential and list, and are ignored after ten minutes. Signing out or making a change through the extension invalidates them. Raycast may also cache widget display data. The extension has no analytics. When you use Ask, Raycast AI receives your prompts and tool results, including matching task titles, IDs, dates and Areas. Search results exclude note text.

Nirvana's app icon comes from the [Nirvana press kit](https://www.nirvanahq.com/press) and belongs to Nirvanahq, Inc. The MIT license covers the extension code.
