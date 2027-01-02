# Fuwa for Raycast

Take screenshots with [Fuwa](https://fuwa-mac.vercel.app) from Raycast. Fuwa is a
tiny menu bar app that puts screenshots, and their preview, on the screen you're
actually using. Raycast can't draw Fuwa's floating preview card, so this extension
asks the app to do the capture through `fuwa://` links.

## Commands

- **Capture Screen.** The whole display your frontmost window is on.
- **Capture Area.** Drag out an area on that display, then use Fuwa's lift menu.
- **Copy Text from Last Capture.** Reads the text in your most recent capture and copies it.
- **Recent Captures.** A grid of the images in Fuwa's save folder, newest first.
  Copy, open, show in Finder, copy the path, or move to the Trash.

Fuwa needs to be installed and running. Recent Captures reads Fuwa's save folder
(`defaults read com.anthony.Wherever saveFolder`). If you never picked one, it uses
your Desktop, or the Save Folder you set in this extension's preferences.

## Try it locally

1. Build and run Fuwa from this repo (open `Fuwa.xcodeproj` in Xcode and press ⌘R).
   It needs the version with `fuwa://` links (0.3.0 and earlier don't have them).
2. In this folder:

   ```bash
   cd raycast && npm i && npm run dev
   ```

   The commands show up in Raycast under "Fuwa". They stay there after you stop
   `npm run dev` with Ctrl+C.

## The links

| Link | Does |
| --- | --- |
| `fuwa://capture?mode=screen` | Capture Screen (⌥⇧3) |
| `fuwa://capture?mode=selection` | Capture Area (⌥⇧4) |
| `fuwa://capture?mode=scrolling` | Capture Scrolling (⌥⇧5) |
| `fuwa://copy-text?target=last` | Copy the text in the last capture |
| `fuwa://open-settings` | Open Fuwa's Settings |
