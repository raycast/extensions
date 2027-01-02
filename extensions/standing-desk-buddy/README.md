# Standing Desk Buddy

![Standing Desk Buddy: the longer you sit, the hotter your seat gets](media/hot-seat-banner.png)

Meet Bean. Bean's chair is a hot seat: the longer you sit, the warmer it gets (blue, then amber, then red). Stand up to cool it off and work toward a daily standing goal.

Standing Desk Buddy is a Raycast widget for standing desks. It tracks how long you sit and stand each day, nudges you to stand after a long sit, and notices on its own when you walk away.

## Add the Widget

1. Open Raycast and run **Manage Widgets**.
2. Find **Standing Desk Buddy** and add it.
3. Press <kbd>Enter</kbd> on the widget to switch between sitting and standing. More actions (Step Away, Reset Today) live in the action panel.

## Turn On Stand-Up Reminders

Run the **Stand-Up Reminder** command once from Raycast. From then on it checks in every minute in the background, even while Raycast is closed, and pops up a HUD when you've sat past your reminder time. If you keep ignoring it, it nudges you again (a little louder) at 5, 15 and 30 minutes over. Run it by hand any time to see what Bean thinks of you right now.

## Preferences

| Preference                     | Default | What it does                                                       |
| ------------------------------ | ------- | ------------------------------------------------------------------ |
| Daily Standing Goal (minutes)  | 120     | How many minutes you want to stand each day.                       |
| Remind After Sitting (minutes) | 30      | After sitting this long, the seat turns hot and asks you to stand. |
| Away After Idle (minutes)      | 5       | No keyboard or mouse input for this long counts as away.           |

Totals reset at midnight.

## Away Detection

You don't have to remember to pause it:

- **Idle time:** the extension reads how long it's been since your last keyboard or mouse input, using macOS's own idle timer (`ioreg`). Go quiet for longer than the Away After Idle setting and it marks you as away from the moment you stopped typing.
- **Sleep:** if your Mac sleeps or the lid is closed for more than 10 minutes, that gap counts as away too.
- **Coming back:** once you're typing again after a real break, it resumes as sitting. Standing up again is your call.

Time spent away never counts as sitting or standing.

## Privacy

Everything stays on your Mac. Your totals live in Raycast's local storage, and the extension makes no network requests.
