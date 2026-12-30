# Ardia

Control the [Ardia](https://ardia.dev/) browser from Raycast: tabs, tab groups, profiles, browser extensions, Air Traffic rules, history, bookmarks, downloads and windows. Includes a menu bar command and AI tools.

## Requirements

- macOS with Ardia installed and running
- Ardia's command line tool (`ardia`) installed, with "Let the ardia command control Ardia" enabled in Ardia's settings

The extension looks for `ardia` in `~/.local/bin`, `/opt/homebrew/bin`, `/usr/local/bin`, Ardia's application support folder and your login shell's PATH. If it is somewhere else, set its path in the extension preferences.

## Commands

Search Tabs, Search Tabs and History, Recently Closed, Clean up Tabs, Tab Groups, Profiles, New Window in Profile, Open URL, New Tab, New Incognito Window, Browser Extensions, Air Traffic Rules, Windows, Downloads, Search History, Search Bookmarks and Ardia Menu Bar.

Search Tabs can send a tab to another device that syncs with Ardia. Profiles and New Window in Profile can open a window in one of the profile's containers.

## AI tools

List tabs, profiles, extensions, groups and rules; read a tab's text to summarize or answer questions about it; search history and bookmarks; open URLs; manage groups, Air Traffic rules, tabs and site notes; call any Ardia control-socket method. Tools that change state ask for confirmation.

### Mention tabs in AI Chat

Type `@` in the AI Chat composer, choose Ardia and then **Tabs** to attach an open tab to your message. The list shows the tab in front and the recently used ones first, across all profiles; type to filter by title or URL. When you send the message, the tab goes in as Markdown with its title, URL and the text of the page as it is at that moment (long pages are shortened). A sleeping tab is woken in the background to read it. Needs a current version of Raycast.
