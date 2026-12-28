# init.Tasks

Add, find and finish your [init.Tasks](https://inittasks.com) to-dos from Raycast.

## Setup

1. In the init.Tasks app, open **settings → api keys** and make a key with read and write access to tasks.
2. Run any init.Tasks command in Raycast and paste the key when it asks.

The key is shown once in the app, so paste it straight in. To use one profile only, type its name in the extension's **Profile** setting.

## Commands

- **Add Task**: a task with a date, deadline, project, tags and priority. Type the title straight after the command name to start with it.
- **Add to Inbox**: capture a line or a link without opening a window. With nothing typed, it takes the files selected in Finder, or the text selected in the app in front.
- **Save Browser Tab to Inbox**: the page open in Safari, Chrome, Arc, Brave or Edge goes to the inbox, where init.Tasks recognises what kind of link it is. Other browsers work with the Raycast browser extension.
- **Add Note**: a note in Markdown, with a project and tags.
- **Today**: today's tasks, with anything overdue first.
- **Upcoming**: tasks with a date after today, by day, repeating ones included.
- **Inbox**: what you captured, to file in a project, move to anytime or someday, or archive. Voice notes play and files open from here.
- **Search Tasks**: tasks, projects and notes.
- **Search Notes**: your notes with a preview, to open, edit, pin, copy or move to the trash.
- **Projects**: your areas, projects and lists, and the open tasks in each.
- **Filters**: your filters from init.Tasks, and the tasks each one finds.
- **Today in Menu Bar**: how many tasks are left today. Click one to open it; hold ⌥ to complete it.

Every task has the same actions: open it in init.Tasks, complete it (⌘↵), edit it (⌘E), schedule it (⌘S), set a deadline (⇧⌘D), open it in the browser, copy it, or move it to the trash.

## Widget

**Today** shows up to twelve of today's tasks above Raycast's search. Click one to open it.

## AI

With Raycast AI, ask `@init-tasks` about your tasks: what's due today, what you planned for next week, what a note says, or to add a task or a note, or change or complete a task.

## Privacy

init.Tasks is end-to-end encrypted. The key you paste lets init.Tasks' server read and write your tasks on your behalf, for the length of each request. Revoke it in **settings → api keys** at any time.

The developer docs are at [devs.inittasks.com](https://devs.inittasks.com).
