# Blazwitcher - Fuzzy Browser Search

Search Google Chrome profiles and ego lite Spaces together. Type a title, domain, Pinyin, or initials in **Search Browser**. In this example, `xmzb` finds 项目周报 (weekly project report) across two Chrome profiles, an ego lite tab, two Spaces, and history.

![One query across both browsers, narrowed to Chrome, then ego lite, then restored to all six results](media/filter-by-browser.gif)

**Just for this search**, press **⌘K → Filter by Browser** and choose **Google Chrome** or **ego lite**. **All Selected Browsers** restores the combined list. The query stays in place. The demos use sample data.

## Enable both browsers

Launch each browser once. Open **Search Browser → ⌘K → Browsers and Profiles**. Only Chrome is enabled initially, with bookmarks and history from the most recent profile. Set Chrome to **All Profiles**, change ego lite from **Off** to **Most Recent Profile**, and press **⌘↵** to save.

![Enable ego lite alongside Chrome and return to the same query with results from both browsers](media/enable-browsers.gif)

Want just a few accounts? Choose **Selected Profiles**, then add names under **Profiles**. Here, keeping Work and Personal removes the Lab tab while leaving ego lite results in the list.

![Choose Work and Personal from three Chrome profiles and save](media/select-profiles.gif)

Each browser has its own setting. Your choices apply to bookmarks, history, and Chrome tabs with known profiles. Unknown Chrome tabs and all accessible ego lite tabs and Spaces remain visible for enabled browsers.

## Search one Space alongside Chrome

Keep ego lite running. To search by Space, install [ego-browser](https://github.com/citrolabs/ego-lite) at `~/.local/bin/ego-browser` or on Raycast’s `PATH`. You can search visible tabs, bookmarks, and history without the CLI.

With both browsers selected, choose **⌘K → Filter by Space** and pick a Space. Chrome results stay in the list alongside that Space’s tabs and summary. This filter hides ego lite bookmarks and history because they belong to a profile. Choose **All Spaces** to clear the filter.

## Return to a tab in another Space

1. Type `/s` to see tabs and Space summaries, or `/s xmzb` to search tab titles, Space names, and recent titles. **Background** marks tabs in other Spaces.
2. Type `/s #4` to see just Space #4, or press **↵** on a summary with a tab count to browse its tabs. Press **⌘D** to preview a result.
3. Select a tab and press **↵**. Raycast switches Spaces using the native ego lite picker, then selects the original tab by ID. If the tab has closed, Blazwitcher won't open a duplicate.

![Compare Design Studio with Product Launch, then find just Space 4](media/find-spaces.gif)

To switch Spaces, allow Raycast under **System Settings → Privacy & Security → Accessibility**. If two Spaces share the same name and profile, press **⌥S** in ego lite to choose one manually, then run **Refresh Tabs and Spaces** in Raycast.

## Choose a source and a destination

| Search      | What it finds                |
| :---------- | :--------------------------- |
| `/t launch` | Live tabs and related Spaces |
| `/b launch` | Bookmarks in both browsers   |
| `/h launch` | History in both browsers     |
| `/s launch` | Tabs and Space summaries     |

![Switch sources for the same keyword and check which browser will open a bookmark](media/switch-sources.gif)

- **↵** switches to a live tab by ID, even when another profile has the same URL open. For bookmarks and history, it opens the page in the original browser and profile.
- **⌘↵** opens a new tab in the source browser window captured at launch. **⇧↵** replaces the captured tab. These targets may belong to another profile.
- **⌘C** copies the full URL or a named Space’s name.

## Customize shortcuts and matching

Open **⌘K → Shortcut Settings**. With ego lite enabled, **Search ego lite Spaces** defaults to **⌘⌥S**. You can change it and assign a shortcut such as `cmd+opt+f` to **Filter by Browser**, then choose **Save Shortcuts**. **Filter by Space** is available from **⌘K**. If macOS uses **⌘⇧3** for screenshots, use `/h` or rebind **Search History**.

![Configure two shortcuts and use them to show Spaces and the browser filter](media/configure-shortcuts.gif)

Under **⌘K → Extension Preferences**, **Match Chrome Blaz** searches titles and domains. **Full URL Search** includes paths, query strings, and fragments. Here, `weekly` finds two tabs by path. Use **⌘D** to check which account you need.

![Compare the same URL in Work and Personal with the matching path highlighted in the preview](media/profile-preview.gif)

## Local data and access

- Allow Raycast to control each browser under **System Settings → Privacy & Security → Automation** to list and switch live tabs. Check **Source Status** for missing sources.
- Blazwitcher reads the current local browser session to find background tabs and matches them to the Space list without taking control of any Space. Recent changes may take a moment to appear. Use **Refresh Tabs and Spaces** to check again. Site icons come from the browser profile’s local cache.
- History defaults to 14 days and 1,000 recent entries across all profiles. Searches show up to 10 history entries and 10 bookmarks by default, including promoted results. Adjust these limits in **Extension Preferences**.
- Search runs locally. **Incognito Tabs** is off by default. **Startup Cache** can reuse up to 100 bookmarks and 100 history entries per profile for five minutes within a shared 512 KiB budget. It excludes tabs, Spaces, and page text. Run **Clear Startup Cache** or disable it in preferences.
- With ego lite enabled, previews show metadata because browser tab IDs can overlap. Chrome-only mode can show page text for supported tabs with the [Raycast Browser Extension](https://www.raycast.com/browser-extension).
