# Things Changelog

## [Default to Today] - {PR_MERGE_DATE}

- Enable Default to Today in Add New To-Do preferences to schedule new tasks for today while keeping dates from drafts and list shortcuts.

## [Repeat Descriptions] - 2026-12-14

- Repeating to-dos and projects now say how they repeat in the same words Things uses, for example "Repeat every week on Tuesday and Thursday" or "Repeat 1 day after the previous to-do has been completed".
- Fixed repeating to-dos showing a plain "repeating" and relative deadlines being missed when reading from the Things database.

## [Smarter AI Tools] - 2026-12-14

- Merged the 18 AI tools into 8 so Raycast AI picks the right one more often. Search, details, overview, add, update and delete each have one tool now, and the old tool names are gone. `get-todos` also searches and filters by tag, deadline and completion date.
- Every to-do the AI gets back now says which list it is in (Inbox, Today, Upcoming, ...), whether it is overdue, how it repeats (for example "every week on Monday"), and its tags, project, heading, area and checklist progress. Before, the AI had to guess this or make extra calls.
- The AI used to see a repeating to-do twice, once as the template and once as the next occurrence, and took them for duplicates. It now sees it once.
- Fixed the deadline of a repeating to-do that starts days before it's due (for example a bill that starts 5 days early). Reading from the Things database counted the days in the wrong direction.
- To-dos under a project heading now show their project and appear in that project's to-dos when reading from the Things database. Before, they had no project.
- Adding or updating to-dos and projects through AI now asks for confirmation, like deleting already did.
- If the auth token is missing, the AI now gets an error it can explain, instead of nothing happening.
- AI instructions and evals now live in `ai.yaml`. The instructions explain how Things is organized (areas, projects, headings, to-dos) and the difference between `when` and `deadline`.
- Raycast AI is much faster without the database preference: it reads each property for all to-dos at once instead of one to-do at a time (about 20x faster with 136 open to-dos in testing).
- The Move to menu and the project and area pickers no longer load every open to-do, so they have less to read.

## [Things Today Widget Titles] - 2026-12-11

- The Things Today widget shows full to-do titles. Hover a to-do's icon to see the first line of its notes.

## [Things Today Widget] - 2026-12-10

- Added the Things Today widget to Manage Widgets. See today's to-dos and projects in Root Search, with note previews and color-coded deadline flags.
- Click an item to open it in Things, or open the full Today list from the card.

## [Show Deadlines List] - 2026-12-10

- Added Show Deadlines List: open to-dos with a real deadline (JXA; skips Trash and Things’ recurring-deadline placeholder), grouped by due date

## [Manage Tags] - 2026-12-07

- Added Show Tags: lists every tag with its parent chain, child tag count and item count (direct items, plus items reached via child tags); filter by All, Used, Unused, Root Level or No Children; sort by Name, Things Order or Usage (⌥⌘S)
- Added Show Child Tags (⌘→) to scope the list to a tag's child tags; ⌘← or Esc goes back
- Added Edit Tag (↵) to rename a tag or move it under another parent, including back to the top level
- Added Add New Tag to create a tag, optionally under a parent; Create Tag and Create Child Tag are also available from Show Tags
- Added Merge into… (⇧⌘M) to move a tag's items and child tags to another tag, then delete it
- Added Delete Tag (⌃X), which confirms how many items lose the tag and lists the child tags that are deleted with it
- Added Open in Things (⌘↵) for a tag
- Show Tags explains how to grant Raycast permission to control Things when the tags can't be read

## [Fix Ordering] - 2026-10-30

- Fixed to-dos, projects and areas showing up in the wrong order when the Unofficial API preference is enabled. They now follow the order you set in Things.
- Fixed areas missing from lists and Quick Find when the Unofficial API preference is enabled.

## [Tag Pills] - 2026-10-21

- Show each to-do tag as its own tag pill in list rows instead of a single comma-separated label.
- Fixed the build failing to extract AI tool schemas for `get-projects` and `get-areas`, whose return types referenced each other recursively.

## [Things 3.23 Compatibility] - 2026-08-29

- Fixed Today and Anytime missing to-dos whose scheduled date had arrived when the Unofficial API preference is enabled. Things 3.23 leaves such a to-do marked as scheduled, so the extension has to decide list membership by date.
- Fixed Upcoming dropping repeating to-dos while an occurrence was pending. They now appear as dateless entries after the dated ones, matching Things, which computes the next date internally and does not expose it.
- Fixed to-dos inside trashed projects leaking into every Unofficial API list, into Quick Find, and into search results. Trashing a project leaves its to-dos untouched in the database, so each query has to check the parent.
- Marking a repeating to-do's template as completed or canceled now shows an error instead of a false success toast. Things silently ignores the write, so complete or cancel the scheduled occurrence instead.

## [Fix Marking To-Dos Completed] - 2026-07-22

- Restore marking to-dos completed or canceled from list rows and the Today menu bar. The previous release's writable-key allowlist in the property setter rejected `status`, so those actions threw an error.

## [Expanded AI Tools and Optional Database Reading] - 2026-07-10

- Added AI tools: `get-todos` (replaces `get-list-todos`, supports list/project/area filters), `search-todos` (keyword search in title and notes), `get-todo-details`, `get-todos-details` (batch), `get-project-details`, `get-area-details`, and `add-json` (create projects with headings and nested to-dos in one call).
- Added an optional "Unofficial API" preference that reads lists directly from the Things database instead of using Apple Events. It requires Full Disk Access and is off by default.
- When the Unofficial API is enabled, recurring tasks now show the correct upcoming deadline instead of a placeholder value, and a `dueDateIsRecurring` field signals when a due date shifts with each recurrence.
- Fixed `set-todo-property` crashing Things when setting date fields — date values are now passed as JS Date objects instead of plain strings.

## [Bug Fixes] - 2026-06-04

- Restore ⌘↵ to "Mark as Completed" on list rows. The Detail view made "Open in Things" the second action, which Raycast also binds to ⌘↵; "Open in Things" stays reachable via ⌘O.

## [Detail View for To-Dos] - 2026-05-25

- Added a Detail view, accessible from any list command by pressing Enter on a row. Renders the to-do's notes as markdown with a metadata sidebar (Status, Created, Start Date, color-coded Deadline, Tags, Project, Area).
- "Open in Things" remains the secondary action (⌘O) on list rows and becomes the primary action inside the Detail view.
- Added the to-do's creation date to the data model so it can be shown in the Detail sidebar.
- Switched date formatting in list-row accessories to US English per the Raycast extension guidelines.

## [Bug Fixes] - 2026-05-20

- Fix due date accessory not showing for to-dos due in 8–14 days
- Fix moving a project using the wrong URL scheme parameter (`list-id` instead of `area-id`)
- Fix "Move To" submenu showing projects when moving a project (only areas should appear)
- Fix missing `await` on async calls (`showToast`, `toast.hide`, `refreshTodos`, `handleError`)
- Fix success toast showing no message when adding a to-do via AI in Quick Add
- Fix duplicate `capitalize` function — now imported from shared `utils`
- Unify type icons across todo list, Quick Find, and Move To menu
- Update packages

## [Quick Find] - 2026-03-17

- Added a new command "Quick Find" to search across all areas, projects, and to-dos.

## [Tag Filtering and Grouping] - 2026-02-23

- Added tag filter dropdown to list views (matches Things native behavior)
- Tag filtering supports full inheritance: todo → project → area tags
- Tag filtering supports hierarchy: selecting a parent tag matches all descendants
- Tags display with hierarchy indicator (e.g., "Work › Design")
- Added "No Tag" filter option for untagged todos
- Area tags and tag hierarchy are fetched inline with existing JXA calls, deferred until the list renders
- Added preference to toggle grouping by project or area

## [Reduce JXA Latency for List Fetching] - 2026-02-09

- Todo list views and the menu bar command now fetch tags and lists in a single JXA call instead of two
- The menu bar command and `get-lists` tool no longer fetch tags unnecessarily
- The "Add New Project" form fetches tags and areas in a single JXA call instead of two
- Consolidated collection-fetching functions into a single `getCollections` API

## [JXA Performance Optimization] - 2026-01-12

- Reduced JXA fetch times by ~75% using `properties()` batching to minimize Apple Event overhead
- Removed nested area tags from todo data (tags on containing areas are no longer fetched)

## [Improved Query String Creation] - 2026-01-08

- Replaced the `⁠qs` package with `⁠query-string` to automatically exclude empty strings and null values when generating Things URLs

## [Timeout increasing in AppleScript] - 2025-10-30

- Increased timeout to 60 seconds in AppleScript

## [Fix Timeout on macOS Tahoe] - 2025-10-15

- Fixed timeout errors when opening "Add New To-Do" command on macOS Tahoe (26.x)
- Consolidated concurrent JXA queries into single execution to prevent race conditions
- Improved error reporting to show which operation timed out
- Added operation context to all error messages for better debugging

## [Improved Project Handling] - 2025-09-09

- Added Update and Delete project tools with proper Things URL scheme support
- Areas now return their tags and to-dos, and projects include their to-dos
- Improved project data handling and type safety with separate parameter types for add/update operations
- Restricted `Move To` command for projects to list only Areas (prevents invalid moves)
- Enhanced code organization by extracting types to dedicated types.ts file

## [Fix Error on Task Update] - 2025-07-09

- Fix JXA errors when updating to-dos via actions

## [Improved Project Detection] - 2025-07-09

- Improve detection mechanism for projects to not depend on the existence of a project
- Prevent crashes when receiving an `undefined` value from Things via JavaScript for Automation (JXA)
- Improve detection of `PERMISSION_DENIED` errors (`-1743` error code)

## [Enhanced Error Handling] - 2025-07-07

- Improved error messages with specific troubleshooting steps for Things connection issues
- Added detailed guidance for permission errors and automation setup in System Settings
- Replaced generic "Things Not Running" message with actionable error screens and retry functionality

## [Fix Project Updates] - 2025-07-02

- Fixed update actions failing when used on projects in lists. Projects now use the correct `things:///update-project` URL scheme instead of the regular `things:///update` scheme used for to-dos.

## [✨ Reminders] - 2025-05-06

- Update the "Today" and "Upcoming" lists to allow updating to-do's reminders.
- Fixed issue with the Deadline action to correctly remove a deadline from a to-do.

## [✨ Fix Complete Menu Bar Action] - 2025-04-25

- Fix `Complete` menu bar action to mark the first incomplete to-do as complete, rather than completing the first item in the list, even if it is already marked as completed.

## [✨ Menu Bar To-Do] - 2025-04-25

- Update the menu bar to display only incomplete to-dos from today’s list

## [Detect URL in Notes] - 2025-04-11

- Detect a URL in to-do notes and offer `Open URL From Notes` and `Copy URL From Notes` actions.

## [✨ Improved Error Handling] - 2025-04-07

- Fixed an issue that caused the application to crash when users attempted to update a to-do item from the menu bar without a valid authentication token.

## [✨ AI Enhancements] - 2025-02-21

## [Focus Input Fields] - 2024-10-25

- Add shortcuts to focus the input fields in both the `Add New To-Do` and `Add New Project` commands.

## [Quick To-Do Fixes] - 2024-08-19

- Quick To-Do Command: Disable Automatic Date (when & deadline), List parsing when AI is not enabled in preferences/is not available via environment.

## [Quick To-do Improvements] - 2024-08-05

- Preference to disable date parsing for to-do classification, sending all to-do(s) to inbox.
- The title input will still be parsed for assigning deadlines and list name followed with '#' (case-insensitive).

## [Fix Generate Checklist with AI] - 2024-07-30

- Action to "Generate Checklist with AI" only visible if the user has access to AI.
- Fixed issue where all checklist items were being generated in French.
- Fixed issue where checklist items started with a hyphen even though explicitly prompted not to.

## [Fix tags for new issues] - 2024-07-24

- [#13560](https://github.com/raycast/extensions/issues/13560): Tags are correctly appended to the deeplink while creating new to-do(s).
- Updated dependencies and resolved security vulnerabilities.

## [Add Status Icons in Menu Bar] - 2024-04-16

- It's possible to see which to-do is completed, canceled, or to-do in the menu bar command.

## [Minor improvements] - 2023-10-31

- Use the Things flat icon in the menu bar and actions to make it stand out
- Add a preference to hide the top Things to-do in the menu bar

## [Quick Add To-Do using natural language processing (NLP)] - 2023-09-05

Ever wanted to add a new to-do to Things with plain, natural text? Well, it's possible now with the new `Quick Add To-Do` command. Just type in your to-do text, maybe set some notes and checklist items and you're good to go.

Under the hood, it'll analyze and process your text to extract these parameters:

- The title
- The start date
- The project or area the to-do belongs to
- The heading within a project to add to.
- The deadline
- The different tags
- If it's completed or canceled

Here are some examples:

- Book flights today in my Trips list
- Add milk to my groceries list for tomorrow with Errand tag
- Respond to mails
- Buy a new car by the end of the year
- Collect dry cleaning this evening at 6PM
- Fix landing page this friday in bugs heading of Revamp Homepage project
- Add a completed task called “Ship feature” to my Work list
- Respond to mails by this week-end

## [Big update] - 2023-08-11

A big update has been released for the Things extension. Here's what's new:

### New actions

You now have additional actions for your to-dos:

- Schedule
- Move to a project/area
- Edit the title or notes
- Add a tag
- Set a deadline
- Copy the URL as a formatted link
- Copy the title
- Copy the notes

But that's not all. There are also two new actions powered by AI to assist you in completing your to-dos:

- `Generate checklist with AI` to generate a checklist based on the to-do's title and notes
- `Make To-Do Actionable with AI` to make a to-do's title more actionable.

> Note: Some of these actions require an authentication token for security reasons. Please refer to the instructions in the README.md file to set it up.

### New command: Add New Project

You can now create new Things projects directly from Raycast. Similar to to-dos, you can add project notes, tags, schedule it, assign it to an area, set a deadline, and add some to-dos.

Need inspiration or a little boost to kickstart a project? Use the "Generate To-Dos with AI" action to let the AI fill out the to-dos for you.

### Menu bar improvements

The menu bar command also has its own set of imrpovements. Now you can perform more actions directly from the menu bar:

- Schedule a to-do
- Move a to-do to a project/area
- Complete any to-do

The menu bar also includes shortcuts to different lists in Things for quicker access (Today, Upcoming, Projects & Areas, Logbook, etc.). If you prefer a simple, clean list, note that you can disable this feature and keep only your to-do list for today visible.

### Other improvements

- Added support for drafts when creating to-dos
- Improved deadlines accessories
- Enabled markdown when adding a new to-do
- Improved date pickers to only show dates from now onwards
- Added icons to list accessories
- Added a new empty state
- Added a confirmation alert when deleting a to-do

## [Fix] - 2023-05-08

- Fixed encoding

## [Update] - 2023-03-17

Add the ability to copy the Things URI to the clipboard.

## [Update] - 2022-12-18

Added troubleshooting

## [Update] - 2022-07-11

Added support for Things beta.

## [Fixes and Updates] - 2022-03-02

- Updated the API
- Fixed a to-do creation bug

## [Improvements] - 2021-12-03

- Add tags from project and area
- Add actions for project and area
- Display tags in list subtitle
- Add complete action
- Add "Mark as Completed"/"Mark as Canceled"/"Delete" actions
- Add "Add New To-Do" command
- Add fallback commands in show-list (search + create to-do)
- AddNewToDo: separate form handling in 2 actions
- Better error handling: catch and display markdown error if things is not running
- Fix TypeScript error

## [Copy URL] - 2022-02-25

Added the option to view and copy the result url.

## [Initial Version] - 2021-10-20

Add Things Extension.
