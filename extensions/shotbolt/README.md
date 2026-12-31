# Shotbolt for Raycast

Shotbolt is a menu-bar screenshot and screen-recording utility for Mac that keeps annotations as editable layers and lets you search old captures by text.

This extension uses Shotbolt's [URL scheme](https://shotbolt.app/help#automation) to bring many of its capture, recording, annotation, and workflow features directly into Raycast, without requiring you to learn the underlying commands or syntax.

This is an unofficial community extension for [Shotbolt](https://shotbolt.app/).

## Overview of Features

- Capture an area, window, or full screen.
- Start a timer, capture scrolling content, or capture multiple areas.
- Extract text (OCR) and tables from your screen.
- Record your screen or create a step-by-step guide.
- Open Shotbolt History, restore the last dismissed Quick Access card, and copy your last capture.
- Annotate or pin images from files in Finder or your clipboard.
- Create up to three custom presets, including named Shotbolt workflows, for more advanced use cases.
- Use the new Ask Shotbolt Help to get help with Shotbolt.
- Start captures and run saved presets using Raycast AI with `@shotbolt`.

## Installation and Setup

Before using the Shotbolt Extension:

1. Make sure Raycast is installed on your system.
2. Download and install Shotbolt 1.6 or later from [shotbolt.app](https://shotbolt.app/download) (macOS 26 or later).
3. Grant Shotbolt Screen Recording permission in macOS. In Shotbolt **Settings → Other Apps**, turn on **Let other apps control Shotbolt**.
4. Install the Shotbolt extension for Raycast from the Raycast store.
5. Once installed, you will find various commands under the Shotbolt extension in Raycast.

Certain features at the time of publishing - like scrolling capture, screen recording, capture table, step guides, and workflows - require a Shotbolt Pro license. Shotbolt shows a message if you launch a Pro command on the free plan. You can hide commands you don’t use in **Raycast Settings → Extensions → Shotbolt**. [Shotbolt automation help](https://shotbolt.app/help#automation)

## Custom presets

Open **Configure Shotbolt Presets** and choose one of the three slots. Give it a label, pick a command, and fill in the options shown. For example, choose **Capture Area** and **Copy** and label it **Area to Clipboard**. Search for **Shotbolt Preset 1**, **2**, or **3** to run its saved action.

A capture preset can use one action. To run several steps, set up a workflow in Shotbolt and choose **Run Workflow** in the preset command dropdown. Enter the workflow name as it appears in Shotbolt.

## Use of AI

AI assisted development tools were used to author this project, including the code, docs, and build & lint checks. Manual testing was done by a human inside Raycast and Shotbolt. A human also wrote this README.md.

## License

The extension’s code and documentation are available under the [MIT License](https://github.com/23maverick23/shotbolt-raycast/blob/main/LICENSE). The Shotbolt and Raycast names and artwork belong to their respective owners.
