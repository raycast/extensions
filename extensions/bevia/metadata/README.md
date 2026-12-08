# Store screenshots (not made yet)

This folder holds the Raycast Store screenshots. None are here yet: they have to be captured from the real extension
running in Raycast, and Raycast isn't installed on the computer this was built on. Remove this file before the pull
request, so the folder holds only the images.

Raycast's rules: PNG, 2000 x 1250 pixels (16:10), at most 6 and at least 3, the same background on each, one theme
throughout, no other apps in view, nothing private on screen.

How to make them: in Raycast, give the built-in **Capture Window** command a hotkey, run `npm run dev` in this
folder, open each command below, press the hotkey, tick **Save to Metadata**, and capture. Use the Bevia Public
World, so nothing private is shown.

1. `bevia-1.png`: **Ask Bevia**, an answer with "From your World" showing sources and dates.
2. `bevia-2.png`: **Check Selected Text**, showing "In your World near this" and "Disagreements your World already
   holds".
3. `bevia-3.png`: **Brief Me**, a brief on a topic.
4. `bevia-4.png`: **Keep in Bevia**, the form with some text and "Who Wrote This".
5. `bevia-5.png`: **Show Bevia Status**, Bevia open with the World's name.
6. `bevia-6.png` (optional): Raycast's root search showing the five Bevia commands.
