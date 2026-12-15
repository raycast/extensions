# MightyBench for Raycast

Run [MightyBench](https://mightybench.com)'s tools on the files you select in Finder, straight from Raycast. MightyBench does the work on your Mac: nothing is uploaded.

> **MightyBench is a paid Mac app, installed separately.** It is a one-time purchase with no subscription, from $19 for one Mac, with a 14-day refund. There is no free trial. See [MightyBench pricing ↗](https://mightybench.com/#pricing).

## Commands

- **Run MightyBench Tool**: select files in Finder, open the command, and pick a tool. Only the tools that take those files are listed. With nothing selected, it offers the text tools for what you've copied, and copies the result.
- **Compress Selected Files**: compresses the selected videos, images and PDFs with MightyBench's default settings.
- **Extract Text from Selected Files**: reads the text in the selected images and PDFs, including scans, and copies it. A .txt copy is saved next to them too.

In Run MightyBench Tool, ⌘O opens the files in MightyBench instead, to change settings first, and ⌘⇧C copies the same run as a Terminal command.

## Requirements

- macOS 26 or later.
- The [MightyBench](https://mightybench.com) Mac app, installed and activated. It is not included in this extension. The extension runs the tools through MightyBench's built-in command line, so no account or internet connection is needed.
- If MightyBench isn't in Applications, choose it in the extension's preferences.

Saved files go where MightyBench saves them (Settings › Output). Keep Raycast open until a long job finishes: the extension waits for it.
