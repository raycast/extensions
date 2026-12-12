# Tellie for Raycast

[Tellie](https://tellieapp.com/?via=mkt-raycast) is a teleprompter that lives in your Mac notch and listens: it follows what you say and scrolls for you, it stays invisible to screen sharing and recording, and anything can push to it. This extension pushes to it from Raycast.

## Commands

- **Send Selection to Tellie**: parks the text you have selected in any app in the notch. Click the notch to read it as a teleprompter.
- **Send Clipboard to Tellie**: the same, from your clipboard.
- **Pulse**: posts a one-line status to the notch ("On a call until 3", "Recording take 4"). Add a link and clicking the row opens it.
- **Clear Notch**: clears every line and any parked text.

Nothing steals focus: Tellie takes the text in the background and waits until you look.

## Setup

1. Install [Tellie](https://tellieapp.com/?via=mkt-raycast) (free for macOS). If it is missing, each command offers the download.
2. Optional: change **Source Name** in the extension preferences to change the label beside your lines (default "Raycast").

Everything happens on your Mac: the extension opens local `tellie://` links and sends nothing anywhere.
