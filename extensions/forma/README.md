# Forma for Raycast

Compress and convert media files with [Forma](https://formakit.app) straight from your Finder selection.

## Requirements

This extension needs **Forma for Mac** installed. If Forma is missing, the extension shows a toast with a link to [formakit.app/download](https://formakit.app/download).

## Commands

| Command                 | What it does                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Compress Selected Files | Compresses the Finder selection with your default preset (set it in the command preferences; Balanced by default). |
| Compress with Preset    | Pick Balanced, Small, or High Quality, then compress the Finder selection.                                         |
| Convert Selected Files  | Pick a target format (Video, Images, Audio, Archives), then convert the Finder selection.                          |
| Open in Forma           | Adds the Finder selection to Forma's queue without starting.                                                       |
| Toggle Drop Zone        | Shows or hides Forma's floating Drop Zone.                                                                         |

Select one or more files in Finder, then run a command. If nothing is selected, you will see "Select files in Finder first".

## How it works

Each command hands the selected file paths to Forma through its `forma://` URL scheme (`compress`, `convert`, `open`, `dropzone`). Forma does all the work on your Mac.

## Privacy

Your files never leave your Mac. The extension only passes local file paths to the Forma app; nothing is uploaded, and the extension makes no network requests.
