# Ask
> [!WARNING]
> Before using any command in Raycast, open **Ask → Settings → Developer** and enable **Ask CLI**.
>
> If Raycast shows the setup screen, press `Return` after enabling it to retry the check.

- **Search All** finds open tabs across all spaces and browsing history in the current profile.
- **Search Tabs** lets you find and focus a tab in the current space by title, URL, or group name.
- **Search Chats** finds Ask AI conversations in the current space.
- **Search History** searches the current profile’s browsing history and can include open tabs.
- **Switch Space** lets you find a space and switch to it using Ask’s shortcuts for spaces 1–9.
- **Collapse Sidebar** sends ⌘S in Ask if its saved window state shows the sidebar is visible.
- **New Incognito Window** opens a private window in Ask.
- **Raycast AI** uses the Ask CLI to delegate browser tasks, check their progress, and control tabs.

>[!NOTE]
> Ask is currently available by invitation only, and you need an email address to request access.

## Local data and macOS permissions

In addition to the Ask CLI, the extension reads files under `~/Library/Application Support/AskBrowser/` on your Mac. It does not edit these files.

- Space, tab, and sidebar commands read `app.json` for icons, tab groups, profile selection, and window state.
- Search Chats and the Active Runs and Chats widget use `app.json`, `app-recent.json`, and `app-store/chat-*.json` to find conversations in the current space. Search Chats searches message text as well as titles.
- History search reads page titles, URLs, and visit times from the current profile’s SQLite `History` database. Tab and history results use `ui-cache/favicons/sites.json` and cached icons.

Raycast needs Accessibility and permission to automate System Events to send Ask keyboard shortcuts for switching spaces, focusing tabs, opening chats, hiding the sidebar, and opening private windows. To reopen a conversation, the extension also inspects Ask’s chat list and clicks a row only when exactly one matches the title.

These file formats and interface controls are undocumented and may change with Ask updates.
