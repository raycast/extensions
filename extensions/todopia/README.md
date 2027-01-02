# todopia for Raycast

Add a task to your [todopia](https://todopia.app) Inbox from any app on your Mac: press a hotkey, type, press Enter.

## Quick Add Task

1. Open Raycast Settings → Extensions → todopia → **Quick Add Task** and record a hotkey. We recommend **⌘⇧A**: it is
   the shortcut TickTick uses for adding a task, so your hands already know it.
2. Press it in any app. Type the task and press ↵. Press ⌘↵ instead to add notes.
3. Raycast closes and says "Added to todopia". The task is in your Inbox, on every device.

The first time, Raycast opens todopia in your browser. Sign in, switch on **Allow changes** and press **Allow**. The
task you typed is kept and added right after.

## Nothing gets lost

Every task is saved in Raycast before it is sent. If todopia can't be reached — no internet, a sign-in that has to be
renewed — you see "Saved — …", and the task is sent the next time you open Quick Add, which lists what is still
waiting. A task is never added twice.

## Undo and disconnect

Raycast adds tasks the way an AI assistant does: every change shows up in todopia under **Settings → AI assistants**,
where you can undo it for 30 days or disconnect Raycast. To sign out in Raycast, open the extension's settings and
choose **Log out**.

## Self-hosted todopia

Set **Server** in the extension's settings to your todopia address (for example `https://todo.example.com`). Your
server needs to reach raycast.com over https when you sign in: that is how it recognises Raycast.

## Develop

```bash
npm install
npm run dev      # loads the extension into Raycast (ray develop)
npm test         # unit tests (vitest)
npm run build
npm run lint
```

To try it against a local todopia, start it with `make dev` at the repository root and set **Server** to
`http://localhost:5173`.
