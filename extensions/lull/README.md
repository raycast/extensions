# Lull

Keep the front window sharp and soften the rest of your desktop. Control Lull from Raycast or assign hotkeys to the commands you use most.

## Setup

1. [Download Lull for macOS](https://github.com/dlev02/Lull/releases/latest), move it to Applications, and open it once.
2. Open **Control Lull** in Raycast and press Return on **Toggle Lull**. Choose **Switch Mode** to compare Ambient and Deep.

The extension finds the installed app and runs its bundled executable directly, normally `/Applications/Lull.app/Contents/MacOS/Lull`. No manual symlink or shell setup is needed. Lull can start in the background when you run a command.

## Commands

| Command | What it does |
| --- | --- |
| Control Lull | View live status, adjust effects and gestures, manage apps, or open the Lull panel. |
| Toggle Lull | Turn focus effects on or off. |
| Turn Lull on | Enable focus effects. |
| Turn Lull off | Disable focus effects. |
| Switch Mode | Choose Ambient or Deep, or leave the argument blank to switch between them. |
| Toggle Peek | Reveal the desktop temporarily. Run it again to return to focus. |
| Ignore Front App | Add the front app to the ignored list or remove it. |
| Manage Ignored Apps | Search installed apps and choose which ones pause Lull. |

In **Control Lull**, select an effect and press Return to choose a preset or **Custom Value**. Percentages run from 0 to 100. Tint colors use six hex digits, such as `#1D2B4F`.

Choose **App Groups** → **Add Group** to keep two or more apps sharp together. Select a group and press ⌘K to remove it. **Reset Settings** restores Lull’s defaults, including ignored apps and groups.

## Privacy and support

The extension reads installed app names and icons from Raycast and communicates with Lull locally. It has no accounts, tracking, or remote services. Lull stores your settings. The extension keeps no separate copy after the command closes.

If Lull is missing, choose **Open Download Page**, install it, then choose **Try Again**. For other problems, open **Control Lull** → **Diagnostics**. **Copy Diagnostics JSON** includes recent Lull logs, display details, app identifiers, and window information. Review it before sharing anything in a [Lull issue](https://github.com/dlev02/Lull/issues). Nothing is submitted automatically.
