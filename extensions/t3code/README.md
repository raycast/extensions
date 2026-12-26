# T3 Code for Raycast (Windows)

- **New T3 Thread** starts a thread with the selected project's default model and opens it in T3 Code.
- **Search T3 Threads** searches all threads across your T3 Code projects, grouped by **Pinned**, **Running**, **Needs Input**, **Ready to Settle**, and **Settled**. It refreshes automatically while open.

## Local setup

1. Open T3 Code and enable its `t3` CLI. Use a version that supports `t3 thread list --json`, `t3 thread start --json`, `t3 thread settle --json`, and `t3 thread unsettle --json`.
2. In this folder, run `npm install` and `npm run dev` with Node 22.22.2 or later.
3. Active T3 Code projects and `Scratch` are discovered automatically. You can also set **Project Folders** (separated by `|`) in extension preferences to limit or add specific folders, or set **T3 CLI Directory** if your launcher is outside `~/.t3/bin` and Raycast's `PATH`.

Open any thread in T3 Code or use **Open Thread in Browser** for the web link. Use **Settle Thread** on a finished thread or **Unsettle Thread** on a settled thread.
