# Droppy

The official Raycast extension for [Droppy](https://getdroppy.app), the Mac app that turns the notch into a shelf for your files, clipboard history, music, timers, and more.

Search and paste from Droppy's clipboard history, browse the shelf and File Tray, control what's playing, start a focus session, transform files, capture the screen, and manage droplets, all without leaving the keyboard. Four widgets bring Now Playing, your timer, the shelf, and recent clips to the top of Raycast's root search, and Raycast AI can use every Droppy tool.

> **Paid app:** Droppy is a paid macOS app. It includes a free 3-day trial with every feature and droplet unlocked (no payment details required), followed by a $9.99 one-time license covering 2 Macs with no subscription. See [Droppy pricing](https://getdroppy.app/#pricing) for details and regional pricing.

## Setup

Raycast talks to Droppy through Droppy's own MCP droplet, on your Mac. Your Droppy data stays local (see [Privacy](#privacy) for the few public images and lists the extension loads).

1. Install [Droppy](https://getdroppy.app) 16 or later.
2. In Droppy, open **Settings › Droplet Store › MCP** and turn it on.
3. Open any Droppy command in Raycast. Droppy asks whether Raycast may use it: choose **Allow**.
4. Turn on the permissions the commands you use need (table below). Commands show exactly which switch is missing and continue by themselves once it's on.

**Add Selection to Shelf** and **Add Selection to File Tray** work right away, without the MCP droplet.

## Commands

| Command | What it does | Permissions in Droppy |
| --- | --- | --- |
| Search Clipboard | Search, paste, pin, and delete clipboard history, with image, link, and color previews | Read clipboard history (pin and copy: Create notes, to-dos and file tray items) |
| Browse Shelf | Files on the shelf and File Tray with real thumbnails: open, Quick Look, share, transform, remove | Read files and screenshots |
| Add Selection to Shelf | Adds the files selected in Finder to the shelf | None |
| Add Selection to File Tray | Adds the files selected in Finder to the File Tray | None |
| Share with Droppy Cloud | Uploads the Finder selection and copies the share link | Read files and screenshots |
| Transform Files | Compress, convert, resize, rotate, or combine the Finder selection | Convert and compress files |
| Now Playing | Artwork, progress, playback, volume, and output device | Control media playback |
| Play or Pause, Next Track, Previous Track | Playback from anywhere, great with a hotkey | Control media playback |
| Timers and Stay Awake | Timers, Pomodoro focus and break, stopwatch, and Stay Awake with live countdowns | Control timers, Pomodoro and Stay Awake |
| Start Timer | Starts a countdown in the notch: type the minutes | Control timers, Pomodoro and Stay Awake |
| Toggle Stay Awake | Keeps your Mac awake, or lets it sleep again | Control timers, Pomodoro and Stay Awake |
| Search To-Dos, Create To-Do | Droppy's to-dos, with due dates | Read calendar, to-dos and notes (create and complete: Create notes, to-dos and file tray items) |
| Search Notes | Read, create, and edit notes | Read calendar, to-dos and notes (create: Create notes, to-dos and file tray items) |
| Capture Screen | Screenshots, screen recordings, text and QR codes from the screen | Take screenshots and recognize text |
| Manage Droplets | Turn droplets on or off, and find new ones in the Droplet Store | Browse and manage droplets |

Deleting or clearing anything also needs **Delete and clear items**, and Droppy asks you before it deletes.

## Widgets

- **Now Playing**: what's playing, with artwork and Play/Pause.
- **Droppy Timer**: the countdown, Pomodoro session, or stopwatch in the notch.
- **Droppy Shelf**: the files waiting on the shelf.
- **Recent Clips**: the latest clipboard items, one click away.

## Raycast AI

Mention `@droppy` in Raycast AI to use Droppy's tools in plain language, for example "start a 25 minute focus session", "what's on my shelf?", or "copy the link I copied this morning". Raycast AI uses the same permissions, and Droppy still asks before anything sensitive.

## Privacy

Your clipboard history, files, notes, to-dos, timers, and everything else from Droppy stay on your Mac: the extension reads and changes them only through the helper inside Droppy.app, which talks to Droppy locally. Droppy decides what Raycast may see and do: every permission is off until you turn it on, and you can turn Raycast off again in Droppy's MCP droplet at any time.

The extension itself goes online only for public pictures and lists, and sends no personal data:

- **Manage Droplets** downloads the public Droplet Store catalog from `https://getdroppy.app/functions/v1/droplet-catalog` and the Store's media list from `https://dl.getdroppy.app/site-assets/store-media/manifest.json`, then shows the droplet icons and Store images those lists point to. A droplet's detail can also show the screenshots its Store listing links to.
- **Search Clipboard** and the **Recent Clips** widget show a website's icon for copied links through Raycast's favicon service (`https://api.ray.so/favicon`), which receives only the link's host name, such as `example.com`.

Uploading with **Share with Droppy Cloud**, and searching or installing droplets, are done by Droppy itself, only when you ask for them.
