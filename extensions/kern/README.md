# Kern

[Kern](https://kern.do) is a to-do app for iPhone and Mac. This extension brings your tasks to Raycast.

You need a Kern account: the email you sign in with in Kern for iPhone or Mac.

## Signing in

1. Open any Kern command, for example **Today**. Raycast asks you to connect Kern; press **Sign in with Kern**.
2. Raycast opens Kern's **Connect Kern** page in your browser. Type the email you use in Kern and press **Send sign-in email**.
3. Kern emails you a six-digit code. Type it on the page and press **Continue**.
4. The page says Raycast wants to read and change your tasks. Press **Allow**. Raycast brings you back and keeps you signed in.

To see which account Raycast uses, or to sign in again after logging out, run **Sign in to Kern**. To sign out, run **Sign in to Kern** and choose **Sign out**: Raycast forgets the sign-in and the tasks it saved for a quick start. Raycast's own **Logout** in the extension's settings signs you out too, but keeps those saved tasks on this Mac; no other account sees them. A widget can show its last card for a moment after either.

Raycast talks to Kern through the same connector Claude uses, so everything it does follows Kern's own rules: a task's When day and its deadline stay separate, Later never has a date, and Kern puts each new task in the Space it fits (unless you turned off Move Automatically in Kern's Settings: then new tasks wait without a Space until you move them).

## Commands

- **Add Task**: type what needs doing in a sentence ("call the dentist on Friday about the crown") and press Enter. Kern's own AI writes it up with its dates, labels and priority and puts it in its Space, the same as a capture on your phone. Several things in one sentence become several tasks.
- **Search Tasks**: find any open task by its title, notes or what you said. Switch to done and canceled tasks from the dropdown.
- **Today**, **No Space**, **Upcoming**, **To Do** and **Later**: your lists, in Kern's order. Tasks planned for an earlier day carry an **Earlier** tag. Give each list its own hotkey in Raycast's settings.
- **Ask Kern**: ask Raycast AI about your tasks ("@kern what's due this week?") or have it change them ("@kern move the dentist to Friday"). It asks before it adds or changes anything.

## Widgets

Two cards for the row at the top of Raycast. Open **Manage Widgets** in Raycast to add them.

- **Today**: your next tasks for today, earlier ones first. Click one to complete it; the message that follows has **Undo**, except for a repeating task or when its subtasks went with it. Press ↵ on the card for the whole list (with one task left, ↵ completes it). A red flag means a deadline has come.
- **Left Today**: how many tasks are left, in a ring that fills as you finish them.

You choose each card's size. Today shows 3 tasks on a small card, 6 at half width and 9 from three quarters.

## Actions on a task

| Action | Shortcut |
|---|---|
| Open Task | ↵ |
| Complete Task (or Reopen) | ⌘ D |
| Move to Today | ⌘ T |
| When… (Today, Tomorrow, This Weekend, Next Week, a date, Later) | ⌘ S |
| Deadline… | ⌘ ⇧ D |
| Priority… | ⌘ ⇧ P |
| Labels… | ⌘ L |
| Move to… a Space or Section | ⌘ M |
| Cancel Task | ⌥ ⌘ D |
| Copy Link | ⌘ ⇧ C |
| Copy Title | ⌘ ⌥ C |
| Open in Kern | ⌘ O |
| Move to Trash | ⌃ X |
