# Zen Browser

Search open tabs on macOS, browse bookmarks and history, or start a new search in Zen.

I just copied the Mozilla Firefox extension of crisboarna and adjusted it to fit Zen Browser, so all the credit goes to that extension.

New Tab search can be configured to search from the following sources:
- Browser Default (default, uses Zen's configured default search engine)
- Google
- DuckDuckGo
- Bing
- Brave
- Baidu
- Qwant
- Kagi

## Search Open Tabs (macOS)

1. Install the Firefox version of [Raycast Companion](https://www.raycast.com/browser-extension) in Zen and follow the connection prompts. Focus a regular web page in Zen before opening Raycast.
2. Run **Search Open Tabs** under **Zen Browser**. Type part of a tab's title or URL and press **Return** to switch to it.
3. On first use, allow Raycast to control Zen and System Events if prompted. If switching fails, check **System Settings → Privacy & Security → Accessibility** and **Automation** for Raycast.
4. If no tab matches, press **Return** on the search result to use the same search engine as **New Tab**. The default is Zen's own search engine.

Use **⌘R** on a tab to refresh the list. If the list is empty or shows another browser, focus Zen, reload a web page there and refresh. Companion determines which tabs are available. The API does not identify their browser or workspace.

Zen exposes tab titles to macOS Accessibility. The command selects a unique title in the front window's sidebar and checks the active tab with Companion. If the title is missing, duplicated or unavailable in the sidebar, the command opens Zen's tab search with the URL. Select the matching **Switch to Tab** suggestion yourself, or press **Escape** to cancel. You may need to switch to the right window or workspace first.
