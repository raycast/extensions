# Rex

A Raycast extension for [Rex](https://www.superlogical.com/rex/) on macOS.

## Commands

- **New Rex Session**
  Create a new Rex session and bring Rex to the front. Optionally pass a **Session Name** inline argument; leave it blank to let Rex name the session automatically.
- **Open with Rex**
  Open the currently selected Finder items in Rex:
  - Selected files resolve to their parent directory.
  - Multiple selections are deduplicated while preserving order.
  - If nothing is selected (or Finder is not frontmost), it falls back to the frontmost Finder window's folder.
  - If no Finder window is open, it falls back to your home directory (`~`).

### Preferences

- **Open with Rex → Open In**
  - **New Tab (Current Session)** *(default)*: Opens each folder as a new tab in the current session.
  - **New Session**: Creates a new Rex session for each folder.

## Requirements

- [Rex](https://www.superlogical.com/rex/) installed on macOS.
- macOS Automation permissions for Raycast to control **Rex** and **Finder** (`System Settings → Privacy & Security → Automation`).
