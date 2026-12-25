# Keywrapped

See how often you press each key: a keyboard heat map, your top keys, today's count in the menu bar, and a PDF for every year.

## Setup

1. Open **Keyboard Heat Map** and choose **Start Counting**.
2. If macOS asks, allow Raycast in **System Settings > Privacy & Security > Input Monitoring**, then open **Keyboard Heat Map** again.
3. Open **Keys Today** once. It puts today's count in the menu bar and starts the counter again whenever Raycast starts.

Keys are counted while Raycast is running. To count from the moment you log in, let Raycast launch at login in its settings.

## Commands

- **Keyboard Heat Map:** your keyboard, colored by use, for today, the last 7 days, this month, this year or all time (⌘1 to ⌘5).
- **Top Keys:** every key with its count, share and presses per day.
- **Keys Today:** today's count and most pressed keys in the menu bar.
- **Yearly Report:** a PDF for any year, ready to open or share.

## Your Counts Stay on Your Mac

- **What is stored:** how often you pressed each key per day, and the total per hour. Never the order of keys, any text, or which app you were in.
- **Where:** `~/.local/share/keywrapped/counts.db`, readable only by your user account.
- **No network:** before it counts anything, the counter tells macOS to block its own networking. If macOS refuses, it doesn't count.
- **No sending from Raycast either:** the extension makes no web requests, has no analytics and offers no AI tools.
- **Passwords:** macOS hides typing in most password fields from apps like this one, so it isn't counted.

Backups that you make yourself, such as Time Machine, include this file like any other.

## What Counts as a Press

- The key that arrives after remapping, for example by Karabiner-Elements. Caps Lock set to Delete counts as Delete.
- Shift, Control, Option and Command held together count as one press of **Hyper**.
- Holding a key down is one press.
- A key that is a modifier when held and another key when tapped, such as Space used as Shift, counts as the one you meant.
- `!` and `1` are listed separately. The heat map adds them together on one key.
- Media, brightness and volume keys aren't counted, and neither are keys sent by other apps.

The keyboard drawing and the symbols follow the US layout.

## Stopping

Choose **Stop Counting** in **Keyboard Heat Map**. The counter also ends when you quit Raycast or uninstall the extension. Your counts and PDFs stay in `~/.local/share/keywrapped` until you delete that folder.

Fonts: Fraunces and Inter, under the SIL Open Font License.
