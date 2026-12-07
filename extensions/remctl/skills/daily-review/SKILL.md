---
name: daily-review
description: Walk through today's Reminders with the user. Clear overdue items, settle today's plan, and surface flagged work, using RemCTL's tools.
---

# Daily Review

Use this when the user wants to review their day, plan the day, or clean up overdue reminders.

1. Call `get-reminders` with `view: "overdue"`, then with `view: "today"`. Note today's date from the `today` field.
2. If anything is overdue, list it in one short table: title, list, original due date. Ask once whether to move each item to today, to a later day, or to complete it. Accept answers in bulk ("move all to tomorrow").
3. Apply the answers with as few calls as possible: one `set-completion` with every id to complete, and one `update-reminder` per rescheduled reminder.
4. Show today's plan grouped by time: timed reminders in order, then all-day ones. Mention anything urgent first.
5. Call `get-reminders` with `view: "flagged"`. Suggest at most three flagged reminders worth doing today, and offer to schedule them.
6. End with a one-line summary: how many reminders were completed, moved, and left for today.

Never delete anything during a review unless the user asks for that reminder by name.
