# FrameHarbor

Copy camera cards to one or more drives and verify every file, without leaving Raycast.

## Setup

The extension runs FrameHarbor's command-line tool, so install one of these first:

- The [FrameHarbor app](https://github.com/yosofbadr/frameharbor/releases/latest), in Applications. The tool is inside it.
- The tool alone: `brew install yosofbadr/tap/frameharbor`

The extension finds either one. If yours is somewhere else, choose it under **FrameHarbor CLI** in the extension's preferences.

Then run **Ingest Defaults** once to pick where cards are copied to.

## Commands

- **Ingest Card**: copy a camera card to your destinations and verify every file.
- **Quick Ingest**: start copying the mounted card to your default destinations. Made for a hotkey.
- **Ingest History**: browse past ingests, see what was copied and verify the copies again.
- **Ingest Defaults**: choose the destinations, folder layout and eject behaviour every ingest starts with.
