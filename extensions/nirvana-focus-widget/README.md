# Nirvana GTD for Raycast

Capture tasks in your Inbox, search across Nirvana, and pin your personal or work lists above Raycast search. This is a community extension for the Nirvana GTD service.

[中文说明](README.zh-CN.md)

## Connect your account

Open **Browse Nirvana** and choose **Sign in to Nirvana** to authorize the extension in your browser. If browser authorization is unavailable, sign in to the [Nirvana developer dashboard](https://mcp.nirvanahq.com/developers), create a personal access token, and enter it in Raycast under **Settings → Extensions → Nirvana GTD**. You can revoke access from Nirvana.

A free Nirvana account can browse, search, and create tasks or projects. Completing, reopening, editing, moving, and rescheduling existing items require [Nirvana Pro](https://www.nirvanahq.com/mcp). Widgets require Raycast 2.16 or later on macOS.

## Commands

| Command | What it does |
| --- | --- |
| Quick Add | Sends a title directly to Inbox. Set **Default Capture Area** to assign an existing Area automatically. |
| New Task | Creates a task with a list, project, Area, or tags. Expand the extra fields for notes, deadline, and reminder. Use the action menu to create a project. |
| Quick Find | Searches open tasks, projects, and reference items across lists, including parked projects. |
| Browse Nirvana | Browse GTD lists, open task details or project tasks, and revisit recently completed tasks. |

In Browse, press **⌘P** to pick an Area or **⌘K** to change the list or filter by tag. Press **Return** to open details, **⌘Return** to complete or reopen, **⌘E** to edit, and **⌘D** to manage dates and reminders.

## Widgets

Run **Manage Widgets** in Raycast and add Nirvana Focus, Next, Waiting, or Custom. Each widget can use a different list, Area, and tag. Choose filters with **⌘K**. Click **View More** to continue in the full filtered list. Use **⇧⌘↓** and **⇧⌘↑** to page through the card. Completion is available from the card's action menu with Nirvana Pro.

## Data and artwork

The extension connects directly to [Nirvana MCP](https://www.nirvanahq.com/mcp). It uses Raycast's credential storage and keeps preferences and a change signal locally. Raycast may cache widget display data. The extension does not include analytics or send task content to any separate service.

Nirvana's app icon comes from the [Nirvana press kit](https://www.nirvanahq.com/press) and belongs to Nirvanahq, Inc. The MIT license covers the extension code.
