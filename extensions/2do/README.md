# 2Do

Add, browse, and edit [2Do](https://www.2doapp.com) tasks from Raycast.

> **Note**: This is a community extension. It is not made, endorsed, or supported by Beehive Innovations, the developer of 2Do.

## Requirements

- macOS with the 2Do Mac app installed (direct download or Setapp).
- A 2Do version that includes the AppleScript Automation Suite. Tested with 2Do 2026.4.3. With an older 2Do, commands say to update it.

## Setup

The first time a command talks to 2Do, macOS asks whether Raycast may control 2Do. Click **Allow**.

If you clicked **Don't Allow**, turn it back on in **System Settings → Privacy & Security → Automation → Raycast → 2Do**.

## Commands

### Add Task

Create a task with a title, notes, action, list, start and due dates (with optional times), priority, star, and tags.

Check **Repeat** to make the task repeat: daily, on weekdays, weekly (optionally on chosen days), monthly (optionally on, say, the second Tuesday), yearly, or every so many days, weeks, months or years. Choose whether it repeats from the due date or from when you complete it, and whether it ends after a number of times or on a date. A repeating task with no start or due date starts today.

For tags not in 2Do yet, type their names in **New Tags**, separated by commas. Saving creates them in 2Do. A name that matches an existing tag, in any letter case, uses that tag instead of creating another.

A **Type** field makes the new task a project or checklist instead. If the list has projects or checklists, a **Project or Checklist** field puts the task inside one of them. In Edit Task, picking one moves the task in. Projects and checklists themselves aren't offered the field, because 2Do turns a project or checklist put inside another into a normal task.

The action is 2Do's one-tap task action: **Link** (a URL), **Call** or **Message** (a phone number), **Email** (an address), **Visit** (a place, opened in Maps), or **Google** (search terms). Edit Task changes or removes it.

### Add Link

Enter a web address and continue to the task form, with the address as the title. Check **Read page title and description** to read the page first: the task form then opens with the page title as the task title and the page's description (if it has one) in the notes. The checkbox remembers its last setting.

Some sites (Goodreads, for example) block automated reading. Keep a browser open with the [Raycast browser extension](https://www.raycast.com/browser-extension) (Raycast Companion) installed and enabled to get past those blocks. If reading fails, a toast says why.

Either way, the task form opens with the address as the task's Link action, so 2Do can open it. Saving returns to the cleared Link step for the next address.

### View Tasks

Jump straight to the work that matters: **Later Today**, **Today (Now)** (today’s tasks that have started or have no start time), **Tomorrow**, **Starred**, **Scheduled**, **Deadlines**, **Deadlines (Not Later)** (deadlines whose start has arrived or that have none), **Done**, any list, or any smart list. Each scope shows how many tasks it has, like **Later Today (2)**. Paused tags (Someday, Blocked, and the rest) appear as **Paused: {tag}**, so deferred work stays one pick away. Start and due dates show on each row; overdue dues are red. Type to filter by title, notes, tag, or link. **Refresh** (⌘R) reloads tasks, lists, and smart lists from 2Do.

Projects and checklists show progress at a glance. With a due date, the progress ring turns orange when your average pace (items done per day) would miss it, and an **N today** tag says how many to check off today to catch up; hover the ring, or open **Show Items**, for the rate and projected finish date. **Show Items** (⌘I) opens what's inside; **Add Item** (⌘N) adds another. Completing a project or checklist with open items (⌘D) asks whether to complete them too or cancel them, using your Cancel Task settings. Repeating tasks show their rule on hover.

⌘L runs the task's 2Do action—open a link, call or message, email, Maps, or Google—or the first link in the notes when there is no action. Choose Link lists every link on the task.

| Action                              | Shortcut |
| ----------------------------------- | -------- |
| Edit Task                           | ↵        |
| Run Action (or open the first link) | ⌘L       |
| Choose Link (2 or more)             | ⇧⌘L      |
| Complete / Mark as Not Done         | ⌘D       |
| Cancel Task                         | ⇧⌘D      |
| Show Items (projects, checklists)   | ⌘I       |
| Add Item (projects, checklists)     | ⌘N       |
| Star / Unstar                       | ⌘.       |
| Open in 2Do                         | ⌘O       |
| Refresh                             | ⌘R       |

### Ask 2Do with Raycast AI

Mention **@2do** in Raycast AI to ask about your tasks or add new ones in your own words:

- "What's overdue?"
- "Add a task to pay rent on the first Monday of every month, tagged Bills"
- "Create a project for the Lisbon trip with items for flights, hotel, and travel insurance"

AI can read and create tasks, projects, and checklists, and asks you to confirm each one before adding it. It can't change, complete, or delete existing ones. As in View Tasks, a list you've excluded from All, Today, or Done in 2Do is left out of that view; ask about the list by name to see its tasks. Tasks with a paused tag are left out unless you ask for that tag, and the items inside a project or checklist are looked up when you ask about it.

The tasks AI reads, including their titles and notes, are sent to the AI model you use in Raycast.

### Cancel Task

By default, Cancel Task follows this convention: it adds the **Cancelled** tag and completes the task, so it shows in Done with an ✕ instead of a check. Change what it does in the extension's preferences:

- **Cancel Task:** Complete and Tag (default), Tag Only, Move to List and Complete, or Delete. Delete always asks first.
- **Cancel Tag:** the tag to add (default "Cancelled"). It must already exist in 2Do; if it doesn't, Cancel Task says so. Add it in 2Do, or set this to the tag you use for cancelled tasks.
- **Cancel List:** the list to move cancelled tasks to, for Move to List and Complete.

Cancelling a project or checklist that still has open subtasks asks first, because completing it completes them too.

For a repeating task, Complete and Tag, Move to List and Complete, and Delete cancel only this occurrence. They complete the task, then tag, move or delete only the completed occurrence, so the next one is left as it was. Tag Only doesn't complete anything, so it tags the repeating task itself and leaves it at its current date.

**Mark as Not Done** (⌘D) on a cancelled task undoes the cancel: it removes the cancel tag. A task cancelled into the Cancel List asks which list it goes back to, since 2Do doesn't record where it came from.

On a done task, **Mark as Cancelled Instead** or **Mark as Complete Instead** (⇧⌘D) switches the cancel mark without reopening the task. Only one appears, matching how the task is marked now. Delete has no cancel mark, so Mark as Cancelled Instead is hidden for that preference.
