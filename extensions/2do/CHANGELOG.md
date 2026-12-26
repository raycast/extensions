# 2Do Changelog

## [AI Tools] - {PR_MERGE_DATE}

- Ask Raycast AI about your 2Do tasks: by scope, list, smart list, or search, and the items inside a project or checklist
- Create tasks, projects, checklists, and their items by describing them, including dates, repeats, tags, and actions

## [Menu Bar] - 2026-12-19

- New Show Today in Menu Bar command: your Today (Now) task count, or the next task's title, in the menu bar
- Complete a task or open it in 2Do from the menu
- Open 2Do at Inbox, All, Starred, Today, Scheduled, Done, or any list or smart list, grouped as in 2Do's sidebar
- Add Task and Configure Command at the bottom of the menu
- Refreshes every 10 minutes and doesn't reopen 2Do while it is closed

## [Project and Checklist Pace] - 2026-12-02

- With a due date, a project or checklist's progress ring is colored by pace and shows how many items to check off today when behind
- The ring tooltip and Show Items header give the average rate per day and projected finish date
- A green "ahead by N days" tag shows how many days you could skip and still finish on time
- View Tasks shows an item's project or checklist after its list, such as {list} > {project}
- Editing an item from View Tasks keeps its project or checklist instead of moving it out

## [View Tasks Scope Filtering] - 2026-12-02

- Most scopes hide paused tasks and tasks that have not started yet; use a Paused: {tag} scope for deferred work
- Today is labeled Today (Now) and shows only tasks that have started; Later Today keeps the rest of today’s starts
- Deadlines (Not Later) shows deadlines whose start has arrived or that have none, with Overdue and Upcoming sections
- View Tasks refreshes at local midnight and when a start time arrives so scopes and counts stay current

## [Cancel Task] - 2026-11-30

- Cancel Task action (⇧⌘D), with preferences for Complete and Tag, Tag Only, Move to List and Complete, or Delete
- Mark as Not Done on a cancelled task removes the cancel tag, or asks which list to restore after Move to List and Complete
- On a done task, Mark as Cancelled Instead or Mark as Complete Instead (⇧⌘D) switches the cancel mark without reopening
- Completing a project or checklist with open items can complete them or cancel them using Cancel Task settings
- Cancelled tasks show a gray ✕ in Done; repeating tasks cancel only this occurrence, except with Tag Only, which tags the task without completing it

## [Refresh View Tasks] - 2026-11-27

- Refresh action (⌘R) in View Tasks to reload tasks, lists, and smart lists from 2Do

## [New View Tasks Scopes] - 2026-11-26

- New scopes in View Tasks: Now, Later Today, Tomorrow, and Deadlines (Overdue and Upcoming)
- Paused tags appear as their own scopes, labeled Paused: {tag}
- Scope options show how many tasks they contain, such as Today (2)
- Task rows show start and due dates when set; overdue dues stay red

## [Smart List Performance] - 2026-11-25

- Reuse the smart-list dropdown catalog for ten minutes to reduce 2Do calls when reopening View Tasks
- Refresh the catalog after task changes; selected smart-list tasks still load fresh

## [Tags Under List] - 2026-11-25

- Tags and New Tags now appear below List and Project or Checklist (when shown) in Add Task, Edit Task, and Add Link

## [Add Task Stays Open] - 2026-11-23

- Add Task now stays open and clears the form after saving a task (keeping the selected list), so you can add multiple tasks in a row
- Add Link returns to the cleared Link step after saving, ready for the next address

## [Projects and Checklists] - 2026-11-17

- Creating/Editing:
  - Put each task inside an existing project or checklist from its edit form
  - Create new tasks and allow to put in existing projects or checklists
  - Create new projects and checklists
- Show Items in Project or Checklist:
  - List a parent's items with Show Items on each parent
  - Add item to project or checklist with Add Item in Show Items
- View Tasks: show project or checklist completion progress as a ring calculated by percentage from `completed child tasks / total child tasks`
- If you complete a parent (project or checklist) with open tasks, it will ask if you want to complete the remaining open todos in the parent. You have a choice between "Not Now" and "Complete All".

## [Repeats and New Tags] - 2026-11-09

- Set how a task repeats in Add Task and Edit Task, and see the rule on repeating tasks in View Tasks
- New Tags field in Add Task and Edit Task, for tags not in 2Do yet
- A clear message when 2Do is too old for this extension, or not installed

## [Links and Actions] - 2026-11-07

- Add Link command that creates a task from a web address, optionally reading the page's title and description
- Set a task's 2Do action (link, call, message, email, visit, or Google search) when adding or editing it
- Run a task's action (⌘L), or choose from all of its links (⇧⌘L)

## [Initial Version] - 2026-11-01

- Add Task command with list, dates, priority, star, and tags
- View Tasks command with All, Today, Starred, Scheduled, Done, list, and smart list scopes
- Edit, complete, star, and open tasks from the list
