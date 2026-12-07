---
name: capture-screenshots
description: Generate deterministic 2000x1250 Raycast Store screenshots in metadata/ using an isolated opentodo-demo copy and local mock OpenTodo server. Use when preparing or refreshing Store screenshots after UI changes.
---

# Capture Raycast Store Screenshots

Regenerates reproducible `2000×1250px` PNG screenshots in `metadata/` without touching the user's real `opentodo` preferences, cache, or personal OpenTodo data.

## Prerequisites

- macOS with `Raycast.app` running and `python3` with Pillow (`PIL`).
- For fully hands-free capture (`npm run screenshots`), Screen Recording permission must be enabled for the terminal app running the command (`System Settings → Privacy & Security → Screen & System Audio Recording`).
- Without Screen Recording permission (or to use Raycast's own wallpaper & dev-banner hiding), use `--interactive` with Raycast's built-in **Capture Window** command.

## Procedure

1. Run the automated capture pipeline from the repo root:
   ```bash
   npm run screenshots
   ```
   This starts `scripts/demo-server.mjs` (`http://127.0.0.1:18787`), builds an isolated temporary `opentodo-demo` copy pre-wired to the demo server, opens each of the 6 commands via `raycast://`, captures Raycast's **Main Window**, frames each onto a `2000×1250px` OpenTodo slate-to-emerald PNG in `metadata/`, and deletes `opentodo-demo` when done.
   - If the preflight check reports Screen Recording is unavailable, run:
     ```bash
     npm run screenshots -- --interactive
     ```
     Open each printed `raycast://` command, trigger Raycast's **Capture Window** with **Save to Metadata** checked — screenshots are live-synced from the temp copy straight into `metadata/` — then press `Ctrl+C` to clean up.
   - Pass `--delay 2500` if any view needs extra render time.

2. Verify dimensions and count (Raycast Store allows 1–6 PNGs at `2000×1250`):
   ```bash
   sips -g pixelWidth -g pixelHeight metadata/*.png
   ```

3. Visually inspect every PNG in `metadata/` with `read_file`:
   - Confirm zero loading spinners, zero error states, zero preference prompts, and zero personal data (must show only demo data: *Personal* / *Work* / *Family* workspaces, *Home Studio*, *Morning Run*, etc.).
   - Confirm `~/.config/raycast/extensions/opentodo-demo` no longer exists.

## Customizing Demo Data

Edit `scripts/demo-server.mjs` (all dates are relative to `today`) or adjust the `SHOTS` array in `scripts/capture-screenshots.mjs`.
