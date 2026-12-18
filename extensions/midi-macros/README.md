# Raycast MIDI Macros

Send MIDI to your pedals, synths and other gear from saved macros.

![Search Macros, with pinned transport macros and song-section macros for Logic Pro](metadata/midi-macros-1.png)

A macro is a named list of steps. Each step sends one message to one device, or waits. Steps can send Program Change (with optional bank select), Control Change, notes, transport (play, stop, continue, record) and raw MIDI, including SysEx. Fire a macro from Raycast search, a Quicklink or a hotkey.

macOS only. Output only: the extension sends MIDI but does not listen for it.

## Setup

1. Connect your gear, either over USB or through a MIDI interface.
2. Open **Manage Devices** and choose **Add Device**. For each device, pick the port and channel, and set:
   - **Program Base**: the number your hardware shows for its first program (0 or 1).
   - **Bank Select**: how the device expects bank changes (none, CC 0, CC 32, or both).
   - **Transport**: Realtime (Start/Stop/Continue), MMC (Play/Stop/Record), or None.
3. Use **Send Test** to check that the device responds.
4. Open **Create Macro**, give it a name, and add steps.

Add devices before creating macros, because every step except a wait targets a device.

Some gear needs a short wait between a Program Change and a CC that follows it. Add a wait step if a CC seems to be ignored.

## Commands

- **Search Macros**: find, fire, edit, duplicate, pin and delete macros. Press Enter to fire.
- **Create Macro**: build a macro from a list of steps.
- **Manage Devices**: add, edit, delete and test devices. Shows which devices are connected.
- **Fire Macro**: fires a macro with no window when you open its Quicklink. It does nothing on its own: create a Quicklink from Search Macros.
- **Panic**: sends All Sound Off (CC 120) and All Notes Off (CC 123) to every device. Not all gear responds to these.

## Quicklinks and hotkeys

To fire a macro without opening Raycast:

1. In **Search Macros**, select the macro and choose **Create Quicklink**.
2. Save the Quicklink. It runs **Fire Macro** for that macro.
3. To add a hotkey, open Raycast Settings, find the Quicklink under Extensions, and record a hotkey for it.

## Import and export

**Search Macros** and **Manage Devices** both have these actions:

- **Export to File**: saves your devices and macros to `~/Downloads/midi-macros-YYYY-MM-DD.json` and shows the file in Finder.
- **Copy JSON**: copies the same export to the clipboard.
- **Import from File**: adds the devices and macros from an export. Items with the same ID are replaced, so importing the same file twice changes nothing.
- **Replace All from File**: deletes your current devices and macros and replaces them with the file's contents. You are asked to confirm first.

The whole file is checked before anything is saved. If any device or step is invalid, nothing is imported.

Use export to back up your data, or to move it to another Mac.

## Requirements

Building from source needs Xcode 16.3 or later, because the MIDI code is written in Swift.
