# Caaals Food Tracker Changelog

## [Meals, Plans, Coach and Undo] - {PR_MERGE_DATE}

The extension catches up with the Caaals app.

### New commands

- **Log Food from Image**: log a meal from a photo on the clipboard or selected in Finder. You see the photo before it is sent
- **What Fits**: your own meals that fit what is left today or tomorrow. Log one now or plan it for later
- **Ask Coach**: ask your coach a question and pick up earlier conversations (Caaals Premium)
- **Progress**: your weight trend and where it is heading, your on-plan days and last week's check-in
- **Log Measurements**: record your tape measurements

### Log Food

- A meal is now logged the way the app logs it: each food on its own, grouped as one meal. Change an amount or a serving, or leave a food out, before logging
- Log to an earlier day
- "Log and Save as a Meal" keeps a meal to log again from Quick Log

### Quick Log

- Your usual for this meal comes first
- A Meals view with your saved meals and past meals

### Browse Diary

- Look back 7, 14 or 30 days
- Change the amount of an entry
- Planned meals, with "Ate It"
- Each day is measured against its own target, so it is right with a weekly budget

### Menu bar

- What is left follows your weekly budget when it is on
- Protein still to go, planned meals with "Ate It", your on-plan days this week and your running program

### Everywhere

- A change ends on a toast with Undo whenever it can be put back exactly: a log, a new plan, a delete, a moved entry, a changed amount, a weigh-in, a measurement. Eating or removing a planned meal can't be taken back, so its toast only says what happened
- Deleting no longer asks first. It can be undone
- Raycast AI tools: mention @caaals to log food or a saved meal, record a weigh-in, or ask about your day and your progress
- Caaals' new icon, in Raycast and in the menu bar
- Plainer words throughout

## [Quick Log, Weight, Menu Bar & More] - 2026-07-07

### New commands

- **Quick Log** — log favorites and recent foods in one keystroke, with no AI wait. Pick a meal, adjust quantity/serving, and manage favorites from the action panel
- **Log Weight** — record today's weight with optional body fat % and note; shows your current weight, 7-day change, and goal (kg or lb per your Caaals unit preference)
- **Today's Calories in Menu Bar** — menu bar item with remaining calories, refreshed every 15 minutes; dropdown shows macros vs goals and your nutrition score, and the command's root-search entry shows your live status

### Log Food

- Type the food description directly as an argument from Raycast root search
- Adjust quantity, serving, and meal on the confirmation screen before logging
- "Log and Add to Favorites" action
- Confirmation screen shows AI confidence, nutrition data source, review warnings, and your monthly AI token balance
- Logged entries are now linked to their AI analysis, so your corrections improve Caaals' accuracy tracking

### Browse Diary

- Daily calorie goal and nutrition score in each day's header
- Confirm entries flagged as "Needs review" so they count toward your totals
- Log an entry again today, move it to another meal, copy a whole meal to today, or add its food to favorites
- Loads the week in a single request (faster, no partial-failure toasts)

## [Security Maintenance] - 2026-05-21

- Updated the extension to address security advisories.

## [Initial Release] - 2026-04-02

- Log food using AI text analysis
- Browse diary entries from the past 7 days
- View detailed nutrition breakdown for each entry
- Delete diary entries
