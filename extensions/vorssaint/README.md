# Vorssaint

Control [Vorssaint](https://github.com/vorssaint/vorssaint-utils), the open-source macOS menu bar toolkit, from Raycast.

## Commands

| Command | What it does |
| --- | --- |
| Run Action | Lists Vorssaint's tools and starts the one you pick. Tools that cannot run right now are listed with the reason. |
| Toggle Keep Awake | Turns Keep Awake on or off and shows the new state. |
| Show Features | Shows which features are installed, grouped as in the Features hub. |
| Open Vorssaint | Opens the menu bar panel. |
| Export Settings | Saves a settings backup to the Downloads folder and reveals it in Finder. |

## Setup

Vorssaint must be installed. Nothing else is needed for Show Features, Open Vorssaint and Export Settings.

Run Action and Toggle Keep Awake start a tool in one of two ways, and choose by themselves:

- **Links.** If your version of Vorssaint registers the `vorssaint://` scheme and the Command Bar is installed in its Features hub, the tool is started with a `vorssaint://run/<id>` link. No shortcut and no extra permission is needed.
- **Shortcuts.** Otherwise the extension presses the global shortcut Vorssaint has registered for that tool. This needs:
  - the tool's shortcut turned on in Vorssaint's settings (Keep Awake's is on by default, most others are off);
  - Raycast allowed under System Settings → Privacy & Security → Accessibility;
  - Vorssaint running.

At the time of writing no released version of Vorssaint registers the `vorssaint://` scheme, so the shortcut path is the one in use. A few actions, such as Start Cleaning Mode and the timed Keep Awake presets, have no shortcut and stay unavailable until links are released.

## How it works

Vorssaint has no AppleScript dictionary, no Shortcuts actions and no command-line interface for its tools. The extension uses what the app does expose:

- **Preferences.** Settings live in the `com.vorssaint.utils` preferences domain and are read with `defaults export`. Each feature of the hub has a `featureAvailable.<id>` boolean; each tool's shortcut is stored as modifier names and a key code, for example `control+option+command:40`. Nothing is ever written to the preferences.
- **Keep Awake state.** A manual session is recorded under `keepAwakeSessionEnd`, with the end time in seconds since 2001-01-01 (0 means no time limit). After a toggle the extension waits for that record to change and reports the new state. A session started by one of Vorssaint's automation rules is not recorded, so ending one is confirmed with a neutral message.
- **Links.** Support is detected by looking for the `vorssaint` scheme in the app's `Info.plist`. Row identifiers such as `action.colorPicker` are the stable identifiers of Vorssaint's Command Bar.
- **Shortcuts.** The shortcut is pressed through System Events. If the shortcut was never recorded, the app's built-in default is used.
- **Settings backup.** Export Settings runs the app's own `--export-settings FILE` flag, which writes the same file as the Export button in its Advanced settings. It works while Vorssaint is running.

Feature names in Show Features are derived from Vorssaint's internal identifiers and can differ slightly from the labels in the app.
