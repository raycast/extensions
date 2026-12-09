# Caaals Food Tracker

Log food, plan meals, ask your coach and follow your progress in Caaals, without leaving the keyboard.

[Caaals](https://caaals.com) is a calorie tracker that works out the nutrition for you. This extension brings the daily loop to your Mac: log, look, repeat.

## Setup

1. Install the extension from the Raycast Store.
2. Make an API token under **You > Integrations** in the Caaals app, on iPhone or the web.
3. Open any command. Raycast asks for your preferences:
   - **API URL**: where your Caaals lives. Leave the default unless you host your own.
   - **API Token**: the token from step 2.

## Commands

### Log Food

Describe what you ate, the way you would say it ("2 eggs, toast with butter and a coffee"). Caaals finds each food and shows them one by one with their numbers. Change an amount or a serving, leave one out, then log them. They go into your diary as one meal, like in the app. You can pick the meal and an earlier day in the form.

Type the description right after the command's name in Raycast ("Log Food 2 eggs and toast") to skip the form.

### Log Food from Image

Copy a photo of your meal, or select one in Finder, and run the command. You see the photo before anything is sent, you can add a note ("no rice"), and the review is the same as Log Food.

### Quick Log

What you eat again and again, one keystroke away and with no wait: your usual for this meal, your favorites, your recent foods, and in the Meals view your saved meals and past meals. Return logs to the meal that fits the time of day.

### What Fits

Your own meals that fit what is left today or tomorrow. Log one now, or plan it for later. A planned meal counts toward nothing until you mark it as eaten.

### Browse Diary

Your last 7, 14 or 30 days. Each day shows what you ate against that day's target and its Quality score. From an entry you can change the amount, move it to another meal, log it again today, copy its meal to today, add it to your favorites or delete it. Planned meals sit on top with **Ate It**.

### Ask Coach

Ask your coach a question in words and pick up earlier conversations. When the coach logs or plans something for you, the receipt has Undo. The coach comes with Caaals Premium. Charts and changes to your goal stay in the Caaals app.

### Progress

Your weight trend and where it is heading, your on-plan days this week, last week's check-in and your tape measurements, on one screen.

### Log Weight and Log Measurements

Record today's weigh-in, or the tape measurements you took. Both use your unit preference from Caaals.

### Today's Calories in Menu Bar

What is left today, always in view. The menu shows calories against the day's target (your weekly budget's when it is on), protein still to go, the other macros, your Quality score, planned meals with **Ate It**, your on-plan days this week and your running program. It refreshes every 15 minutes.

## Undo

A change ends on a toast with **Undo** (⌘Z) whenever it can be put back exactly: a log, a new plan, a delete, a moved entry, a changed amount, a weigh-in, a measurement. Eating or removing a planned meal can't be taken back, so its toast only says what happened.

## Raycast AI

Mention **@caaals** in Raycast AI to log food, log a saved meal, record a weigh-in, or ask about your day, your week and your progress. Raycast asks you to confirm before anything is written to your diary.
