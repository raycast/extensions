# Keywrapped

See how often you press each key: a keyboard heat map, your top keys, today's count in the menu bar, and a PDF for every year.

## Setup

1. Open **Keyboard Heat Map** and choose **Start Counting**.
2. macOS asks to let Keywrapped monitor your keyboard. Allow it in **System Settings > Privacy & Security > Input Monitoring**.

Counting starts by itself and keeps going when Raycast is closed. To put today's count in the menu bar, open **Keys Today** once.

## Your Counts Stay on Your Mac

- **What is stored:** how often you pressed each key per day, and the total per hour. Never the order of keys, any text, or which app you were in.
- **Where:** `~/.local/share/keywrapped/counts.db`, readable only by your user account.
- **No network:** before it counts anything, the counter tells macOS to block its own networking (`sandbox_init` with `kSBXProfileNoNetwork`). If macOS refuses, it doesn't count.
- **No sending from Raycast either:** the extension makes no web requests, has no analytics and offers no AI tools. `npm run check-local` checks this.
- **Passwords:** macOS hides typing in most password fields from apps like this one, so it isn't counted.

Backups that you make yourself, such as Time Machine, include this file like any other.

## What Counts as a Press

- The key that arrives after remapping, for example by Karabiner-Elements. Caps Lock set to Delete counts as Delete.
- Shift, Control, Option and Command held together count as one press of **Hyper**.
- Holding a key down is one press.
- `!` and `1` are listed separately. The heat map adds them together on one key.
- Media, brightness and volume keys aren't counted, and neither are keys sent by other apps.

The keyboard drawing and the symbols follow the US layout.

## Stopping

Choose **Stop Counting** in **Keyboard Heat Map** before you uninstall the extension. Your counts and PDFs stay in `~/.local/share/keywrapped` until you delete that folder.

## The Bundled App

Raycast runs extensions only when you open them, so a small app does the counting. Its full source is in `native/`: `counter.c` and `core.h`, about 300 lines of C that use only Apple's frameworks and SQLite. `npm run build-counter` builds `assets/Keywrapped.app` from it, fails if it finds networking functions, and prints its checksum.

Fonts: Fraunces and Inter, under the SIL Open Font License.
