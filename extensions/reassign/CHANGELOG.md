# Reassign Changelog

## [One Word for Activities, Plan Screen and Link Fixes] - {PR_MERGE_DATE}

- The extension uses the words of the Reassign web app. A block and an Inbox
  idea are now an activity. "Add Block" is now "Add Activity", and "Search
  Blocks" is now "Search Activities". The old words still find the commands.
- The field "Activity" is now "Activity Type", and "Type" is now "Time Use".
- An account with no active plan or trial sees the subscription screen again,
  with "Open Plan Settings". The Reassign API has a new code for this case.
- "Open Activity in Reassign" opens the editor of a repeating activity, not only
  its day.
- "Fill with AI" follows a request to keep an activity out of your calendar. The
  form then selects Reassign, and Ask Reassign shows "Reassign only".
- The "Too many requests" message gives the wait one time, not in two languages.

## [Groups, Ask Reassign, New API and Windows] - 2026-12-07

- The extension needs the new Reassign API. An older extension cannot read
  the Inbox, book a picked slot or send feedback after the API change.
- Inbox reads the ideas from the new Inbox route. "Remove Idea" sends the
  new delete operation.
- Agenda and Now read the Inbox count from the Inbox. When the Inbox has more
  than 100 ideas, the count shows "100+".
- Find a Time books the picked slot as a new block with a retry key. A retry
  after a lost reply does not add the block two times.
- New command "Ask Reassign": ask Reassign AI to change your plan on any
  day, for example "move gym to Friday". It shows each change first. Leave
  out the changes that you do not want, answer its questions, and then apply
  the rest in one step with Undo.
- Agenda has "Break Down with AI…" on a block. It suggests checklist steps
  for that block, and you add the steps that you keep to its checklist.
- Add Block can add a group: a block that holds the blocks inside its time.
  A group takes no time itself, and it has no calendar of its own. Its shield
  names the areas and activities that belong in it. "Block Time On" sends a
  busy copy of the group to other calendars.
- Agenda shows a group as "Group · N tasks", with its shield, and warns when
  its blocks overfill it. A block inside a group names its group. Search
  Blocks marks a group.
- Add Block and Edit Details have a "Time Shield" checkbox for a group, as the
  web app has. On with no areas and no activities accepts any block. Off
  removes the shield. The detail pane shows "Off" for a group with no shield.
- On a group, Edit Details changes the name, the end, the notes and the shield.
  "Ungroup" turns the group off. Delete Group keeps the blocks inside it. A
  group has no Check off, Move or Shift.
- Now shows the block inside a group as the current block, not the group.
- The toast gives the note from Reassign when a block joins a group, or when
  the shield of the group does not accept it.
- "Edit Copies…" on a group changes its copies. The copies of a repeating
  group cover every day.
- A repeating block that stays in Reassign only can now have mirror copies.
  "This and all later blocks" keeps them when the block leaves its calendar.
- "Copies show" says that Private and Busy hide the title and the notes.
- A block that you ticked done in Reassign shows the status "Done".
- The extension is available on Windows. Now stays macOS only, because
  Raycast has no menu bar commands on Windows.
- The block start notifications and their "Notifications" preference are
  removed. They needed AppleScript.

## [Calendar Copies and Task Delete] - 2026-11-18

- Edit Details changes the calendar or the mirror copies of one block of a
  series, or of this and the later blocks. A copy style change still needs
  this and the later blocks, or the whole series.
- While Reassign moves a block to another calendar, the Calendar label names
  the new calendar and shows "(move pending)".
- "Edit Copies…" on an invited (read-only) event sends one-way copies of it
  to your own calendars, and sets how much each copy shows. The event itself
  stays locked.
- "Delete Task in Todoist" (or another task app) deletes a placed task here
  and in its app. Delete Block still only completes the task. Undo works
  until the delete reaches the app.
- The Calendar label names CalDAV calendars.

## [All-Day Events and New Sources] - 2026-11-11

- Agenda and Search Blocks show an all-day event as "All day". On an event
  of more than one day, the row also shows the day, for example "All day ·
  Day 2 of 3".
- An all-day row has no Move, Shift or End field, because Reassign keeps the
  hours of an all-day event. Delete on an event of more than one day asks
  first, and then removes all of its days.
- When Reassign keeps the calendar event in place after a change, the toast
  gives the reason from Reassign.
- The Calendar label names Apple Calendar, Apple Reminders, Apple Health,
  Google Health and the other sources, not their internal keys.

## [Initial Release] - 2026-11-02

- First release.
- Save to Inbox sends the text to Reassign AI. The AI splits it into one or more
  Inbox items with a name, notes, a length and a day. A selection keeps every
  line. The form sends a field only when you choose it, and the toast names
  each new item.
- Pick the calendar a new block publishes to, or keep it in Reassign only, and
  choose the calendars that receive a one-way mirror copy. Edit the calendar
  home and mirrors on an existing block. A Reassign-only block can also have
  mirror copies. "Copies show" sets each copy to the calendar default, full
  details, private, or busy. The detail pane shows the home, the mirrors, and
  each copy style.
- Edit Details sets the end as a date and time, so a block can end on a later
  day. "Unassigned" and "None" clear the area and the activity.
- Five commands: Agenda, Add Block, Inbox, Search Blocks, and Now. Agenda opens
  today by default and remembers the selected day/week view.
- Compact block forms with optional Reassign AI previews. Scheduled blocks require
  a date and time; duration-only scheduling lists open slots to pick. If a slot
  is taken, the list shows the nearest open slots. After a failed reply, Find a
  Time checks the schedule before it books again, so the block is not booked
  twice.
- Add Block has Priority and Project fields. Fill with AI sets them from the
  line, and you can change or clear them before the save. A scheduled block,
  a Find a Time slot and an Inbox save all keep them.
- Inbox shows the priority and the project of each idea, and marks an
  archived project. A dropdown shows only the ideas at a priority or higher.
  Set Priority and Set Project change an idea. A new project with an area also
  gives that area to the idea. When Reassign refuses a change, the toast
  gives the reason from Reassign.
- Check off Kept or Skipped on a block from a past day in Agenda. Reassign
  accepts a check-off only after the day ends, so Now has no check-off.
- Save to Inbox uses your default Source, the same as the Reassign app. When the
  default is a task list, Reassign also adds the task to that app.
- Without an active subscription, the command screens and the Now menu say
  "Active subscription required" and link to the plan page in Reassign
  settings. A refused save shows the same text in a toast.
