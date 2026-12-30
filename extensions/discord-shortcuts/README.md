# Chat Shortcuts for Discord

Open Discord DMs, group chats, server channels, users, servers, and invites by nickname, with optional notes, tags, pins, Quicklinks, and JSON backup — all stored locally.

![Manage Discord Shortcuts](media/manage-shortcuts.png)

## Save your first chat

1. Open Discord in the desktop app or browser. By default, shortcuts open via `discord://` links in the Discord desktop app. Switch anytime between **Desktop App** and **Web Browser** using **Toggle Discord Open Mode**, pressing `Cmd+Shift+M` (`Ctrl+Shift+M` on Windows) in **Manage Discord Shortcuts**, or changing **Open Links In** in extension preferences.
2. Run **Add Discord Shortcut** (or **Manage Discord Shortcuts** → **Add Nickname**). If a Discord link, invite link, or snowflake ID is already on your clipboard, the form fills it in and picks the right type automatically.
3. Choose the type (**DM / Group Chat**, **Server Channel**, **User**, **Server**, or **Invite**) and paste a link or ID:
   - For a DM, group chat, or server channel: right-click the channel or message in Discord and choose **Copy Link** (message IDs are stripped so the channel opens cleanly).
   - For a User or Server ID: turn on **Developer Mode** (**Settings > Advanced**), then right-click a user or server and choose **Copy User ID** or **Copy Server ID**.
   - For an invite: paste any `discord.gg/<code>`, `discord.com/invite/<code>`, `invite:<code>`, or invite code.
4. Add a nickname like `design` or `squad`, plus an optional **Note** (shown instead of raw IDs) and **Tag**. Save it, then run **Open Discord Chat**, enter `design`, and press Return.

![Add Discord Shortcut](media/add-shortcut.png)

## Commands

| Command                  | What it opens or does                                                           |
| ------------------------ | ------------------------------------------------------------------------------- |
| Open Discord Chat        | A saved nickname, Discord app/web link, invite link, `server/channel`, or ID    |
| Manage Discord Shortcuts | Searchable nicknames, notes, tags, pins, type filters, quick links, and recents |
| Add Discord Shortcut     | Save a new shortcut directly, with automatic clipboard link detection           |
| Open Discord DMs         | Your DMs & Friends view (`@me`)                                                 |
| Toggle Discord Open Mode | Switch between opening Discord links in the desktop app or your web browser     |

## Shortcuts and tips

- Saved nicknames take priority over bare snowflake IDs. Letter case and extra spaces are ignored.
- Removing a saved or pinned shortcut, removing or clearing recents, and overwriting existing shortcuts during JSON import all ask for confirmation first.
- Direct links accept `discord.com`, `ptb.discord.com`, `canary.discord.com`, `discordapp.com`, `discord.gg`, and `discord://` URLs.
- Supported shorthand prefixes: `@me/<id>`, `dm:<id>`, `<server>/<channel>`, `user:<id>`, `server:<id>`, `guild:<id>`, and `invite:<code>`.
- If a nickname typo fails in **Open Discord Chat**, the failure toast suggests the closest saved nicknames.
- Pasting a Discord link into the search bar in **Manage Discord Shortcuts** offers instant **Open Pasted Link** and **Save Pasted Link** actions.
- Recent launches automatically match saved nicknames and show relative timestamps.
- Quick Links include **DMs & Friends**, **Discord Settings**, and **Voice & Video Settings**.
- Every nickname supports **Create Quicklink** (using your preferred desktop or browser target), **Duplicate Nickname**, **Copy Target ID**, and separate **Copy Web Link** / **Copy App Link** actions.
- Use **Export Shortcuts as JSON** and **Import Shortcuts from JSON** to back up shortcuts or move them between macOS and Windows. Importing merges entries and lets you choose whether to overwrite existing nicknames.

![Search shortcuts by tag](media/search-tags.png)

![Open Discord Chat with a nickname](media/open-chat.png)

## Privacy

Nicknames, target IDs, invite codes, notes, tags, pins, and recent launches are stored locally in Raycast. Opening a shortcut passes a `discord://` link to the OS or a `discord.com` link to your chosen browser. The extension does not read messages, send messages, connect to Discord's API, or request credentials or tokens. Clearing recents leaves saved nicknames intact.

This independent extension is not affiliated with Discord.
