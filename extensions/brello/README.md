# Brello

Check on your Mac from Raycast with Brello: its health score and what needs attention, the apps using the most CPU or memory, what Clean up found that could free space, and your latest downloads. Search your files in your own words, like "pdfs from last week" or "large videos". Everything is read on your Mac, and nothing is changed: deleting, quitting and fixing stay in Brello, where each is asked first and has Undo.

## You need Brello

This extension uses the paid [Brello](https://brello.ai/brello/?utm_source=raycast&utm_medium=extension) app for Mac, version 0.3.0 or later. If you have an older version, update it first: open Brello and choose Brello ▸ Check for Updates. It talks to the read-only helper inside the app (`Brello.app/Contents/MacOS/brello-mcp`), so Brello must be installed and licensed.

## Setup

1. Install Brello 0.3.0 or later and activate your license.
2. In Brello, open **Settings** in the sidebar and, under **AI Apps**, turn on **Let AI apps read Brello**. It's off until you turn it on.
3. If Brello isn't in the Applications folder, choose it in this extension's preferences.

## Commands

- **Mac Health Checkup**: your Mac's health score out of 100, what's worth a look, and how each area is doing (security, updates, backups, stability, startup, storage, battery and more). Copy Report puts the whole checkup on the clipboard.
- **Top Processes**: the apps and processes using the most CPU or memory, read again every 5 seconds. Switch between CPU and Memory in the dropdown.
- **Search Files**: finds your files as Brello's search does, by name, kind and date. Open a file, show it in Finder, Quick Look it or copy it.
- **Space to Free**: what Brello's Clean up found: large files, forgotten downloads, old screenshots, old installers, big old videos and unused apps, each with its size and examples.
- **Latest Downloads**: the files that arrived in Downloads most recently, newest first, with the site each came from.

To quit an app, fix something in the checkup or remove files, choose **Open Brello** (⇧⌘B) in the actions.

## Privacy

The extension starts Brello's helper on your Mac and talks to it over its standard input and output. The helper only reads, and nothing is sent over the network.
