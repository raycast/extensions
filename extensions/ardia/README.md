# Ardia

Control the [Ardia](https://ardia.dev/) browser from Raycast: tabs, tab groups, profiles, browser extensions, Air Traffic rules, history, bookmarks, downloads and windows. Includes a menu bar command and AI tools.

## Requirements

- macOS with Ardia installed and running
- Ardia's command line tool (`ardia`) installed, with "Let the ardia command control Ardia" enabled in Ardia's settings

The extension looks for `ardia` in `~/.local/bin`, `/opt/homebrew/bin`, `/usr/local/bin`, Ardia's application support folder and your login shell's PATH. If it is somewhere else, set its path in the extension preferences.

## Commands

Search Tabs, Search Tabs and History, Clean up Tabs, Tab Groups, Profiles, New Window in Profile, Open URL, New Tab, New Incognito Window, Browser Extensions, Air Traffic Rules, Windows, Downloads, Search History, Search Bookmarks and Ardia Menu Bar.

## AI tools

List tabs, profiles, extensions, groups and rules; read a tab's text to summarize or answer questions about it; search history and bookmarks; open URLs; manage groups, Air Traffic rules, tabs and site notes; call any Ardia control-socket method. Tools that change state ask for confirmation.
