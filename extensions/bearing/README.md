# Bearing for Raycast

Add tasks, see your day and run focus sessions in [Bearing](https://github.com/tapariapurv/bearing) without leaving the keyboard.

## Set up

Run any command and press **Sign in with Bearing**. Bearing opens and asks whether to connect Raycast. If you aren't signed in to Bearing yet, it signs you in with Google first.

To disconnect Raycast, press **New Token** in Bearing › Settings › Agents. This also disconnects your other local agents.

Bearing asks before Raycast changes anything. Tick **Always allow** in the prompt, or set Write and Edit to Allow in Settings › Agents, to skip it. That setting covers every agent you connect, not only Raycast.

### Without the Bearing app

On Windows, or on a Mac without Bearing, paste a **Remote Key** into this extension's settings. Get it from Bearing › Settings › Agents › Remote on any device you use Bearing on. Raycast then uses your synced Bearing in the cloud whenever the app isn't running on that device. Focus sessions and calendar events stay on your devices, so they need the app.

## Commands

- **Add Task**: type it in plain words, like "essay due Friday"
- **Tasks**: search, complete, focus on a task, or block time for it
- **Today**: time blocks and calendar events
- **Start Focus** and **Stop Focus**
- **Bearing Overview**: the menu bar shows what you're doing now and what's next

## Widgets

Run **Manage Widgets** in Raycast to add them to Root Search: **Up Next** (a countdown to your next block), **Today's Schedule**, **Due Tasks** (click one to complete it) and **Day at a Glance** (free time, tasks due, blocks done).

With the Bearing app running, everything stays on your Mac: the extension talks only to `127.0.0.1`. With a Remote Key and no app running, it talks to Bearing's own server, which reads your synced data.
