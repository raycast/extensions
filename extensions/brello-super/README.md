# Brello Super

Run Brello Super's file tools from Raycast: compress videos, remove backgrounds, merge and compress PDFs, convert images, turn videos into GIFs, translate documents and more. Everything runs on your Mac. Your files are never uploaded, and the originals are never changed: each result is a new file.

## You need Brello Super

This extension uses the paid [Brello Super](https://brello.ai/super/?utm_source=raycast&utm_medium=extension) app for Mac, version 0.3.0 or later. If you have an older version, update it first: open Brello Super and choose Brello Super ▸ Check for Updates. It talks to the tool program inside the app (`Brello Super.app/Contents/MacOS/brello-mcp`), so Brello Super must be installed and licensed.

## Setup

1. Install Brello Super 0.3.0 or later and activate your license.
2. In Brello Super, open **Settings**, then **Toolbox**, then **AI Apps**, and turn on **Let AI apps use the Toolbox**. You can switch single tools on or off there, and Raycast shows only the ones that are on.
3. If Brello Super isn't in the Applications folder, choose it in this extension's preferences.

## Commands

- **Search Brello Super Tools**: lists every tool Brello Super offers. Press Return to open a tool's form, with the files selected in Finder already filled in.
- **Compress Video**, **Remove Background**, **Merge PDFs**, **Compress PDF**, **Convert Images**, **Video to GIF**, **Translate**: a form for each, with a file picker and the tool's options.

## Where results go

Results are saved in `Downloads/Brello Toolbox/<today>`, as in Brello Super, unless you choose a Results Folder in the preferences. When a tool finishes, Raycast shows what it made, with actions to open the result, show it in Finder or copy text.

## Privacy

The extension starts Brello Super's tool program on your Mac and talks to it over its standard input and output. Nothing is sent over the network.
