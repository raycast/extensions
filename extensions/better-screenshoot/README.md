# Zashot

Take screenshots with [Zashot](https://github.com/sriverogalan/zashot) from Raycast: a region, a window, the full screen, a scrolling page or a short GIF. Mark them up in the app's editor and find them again in its history.

> **You need the Zashot app.** It is a free menu bar app, and it does all the work: these commands only tell it what to do. If it is not on your Mac, any command offers to open the install guide.
>
> Zashot was called Better Screenshoot. Up to version 0.12, the app still shows that name on your Mac, and the commands work the same.

![Capturing a region, marking it up in the editor and copying it](media/demo.gif)

## Install the app

```sh
brew install --cask sriverogalan/tap/zashot
```

Open it once and allow **Screen Recording** when macOS asks. You need macOS 12 or later and a Mac with Apple Silicon.

To install without Homebrew, follow the [install guide](https://github.com/sriverogalan/zashot#install).

## How it works

![Three steps: run a command, select what to capture, mark it up and copy it](media/how-it-works.png)

## Commands

| Command | What it does |
| --- | --- |
| Capture Area | Select a region and capture it |
| Capture Screen | Capture the full screen |
| Capture Window | Pick a window and capture it |
| Capture Scrolling Page | Select the content, scroll and press **Done** to get one tall image |
| Record GIF | Select a region, press **Record**, then **Stop**. Up to one minute |
| Open History | Search and reuse your captures |
| Open Settings | Change the save folder, shortcuts and more |

If you give Record GIF or Capture Scrolling Page a hotkey in Raycast, the same hotkey also stops the recording. Avoid opening Raycast while you record: its window can appear in the result.

## What you get with the app

![The Zashot editor, with a rectangle, an arrow and a text note on a capture](media/editor.png)

- **An editor** with arrows, shapes, numbered steps, text, highlight, pixelate and crop.
- **A history** you can search by name, date or tag.
- **Pinned captures** that stay above your other windows.
- **Text from a capture**, read on your Mac.

See [everything it does](https://github.com/sriverogalan/zashot#features).

## If a command does nothing

- **Open the app.** Finish its first setup if you have not. Up to version 0.11.1, the app must be open before you run a command.
- **Update the app.** Windows, scrolling pages and GIFs need version 0.9.0 or later.
- **Check external control.** In the app, open **Settings → Integrations** and turn on **Allow external control**. It is on by default.
- **Check the permission.** Open **System Settings → Privacy & Security → Screen Recording** and turn on Zashot.

## Privacy

Your captures stay on your Mac. This extension does not read them or send anything.
