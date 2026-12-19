# Trawler for Raycast

Search your Mac with [Trawler](https://gettrawler.app) from Raycast.

Trawler keeps its own index of every folder, drive and network share on your Mac and shows every match as you type. This extension opens Trawler at a search, so you can go from Raycast to your results in one step.

## Commands

- **Search with Trawler:** type your search after the command and press Return. Trawler opens with that search. Trawler's search language works here too, for example `invoice ext:pdf` or `size:>1gb`.
- **Open Trawler:** opens Trawler.

## Requirements

- Trawler 1.1 or later, or Trawler Lite 1.1 or later from the [Mac App Store](https://apps.apple.com/app/id6839450548).

If Trawler is not installed, the extension says so and offers a link to get it.

## How it works

The extension opens the link `trawler://search?q=<your search>`. You can use the same link from Shortcuts, scripts or a web page.
