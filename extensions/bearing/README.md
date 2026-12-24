# Bearing for Raycast

Add tasks, see your day and run focus sessions in [Bearing](https://github.com/tapariapurv/bearing) without leaving the keyboard.

## Set up

Needs Bearing 2.7.2 or later on your Mac ([download](https://github.com/tapariapurv/bearing/releases/latest)), or none at all (see below). Run any command and press **Sign in with Bearing**. Bearing opens and asks whether to connect Raycast. If you aren't signed in to Bearing yet, it signs you in with Google first.

To disconnect Raycast, press **New Token** in Bearing › Settings › Agents. This also disconnects your other local agents.

Bearing asks before Raycast changes anything. Tick **Always allow** in the prompt, or set Write and Edit to Allow in Settings › Agents, to skip it. That setting covers every agent you connect, not only Raycast.

### Without the Bearing app

On a Mac without Bearing running, Raycast asks you to sign in with your Bearing account on Bearing's website, then uses your synced Bearing. Without a Google sign-in, paste a **Remote Key** from Bearing › Settings › Agents › Remote into this extension's settings instead. Focus sessions and calendar events stay on your devices, so they need the app.

## Commands

- **Ask Coach**: message your coach, with charts and changes you can apply. With the Mac app, it needs a version newer than 2.10.0
- **Morning Brief**: your coach's short brief for today
- **Add Task**: type it in plain words, like "essay due Friday"
- **Tasks**: search, complete, focus on a task, or block time for it
- **Today**: time blocks and calendar events
- **Complete Task**: type part of a task's name
- **Start Focus** and **Stop Focus**
- **Bearing Overview**: the menu bar shows what you're doing now and what's next

## Widgets

Run **Manage Widgets** in Raycast to add them to Root Search: **Up Next** (a countdown to your next block), **Today's Schedule**, **Due Tasks** (click one to complete it) and **Day at a Glance** (free time, tasks due, blocks done).

With the Bearing app running, everything stays on your Mac: the extension talks only to `127.0.0.1`. Without the app running, it talks to Bearing's own server, which reads your synced data.
