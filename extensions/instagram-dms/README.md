# Chat Shortcuts for Instagram

Open Instagram DMs and group chats by nickname, pin favorites, and search recent chats in your local shortcuts.

![Manage Instagram Shortcuts](media/manage-shortcuts.png)

## Save your first chat

1. Sign in to Instagram in the browser you want to use. The extension uses your default browser unless you select another one in its Raycast preferences.
2. Run **Manage Instagram Shortcuts** and select **Add Nickname**. When you already have shortcuts, find **Add Nickname** in the Actions menu.
3. Choose **1:1 DM** and enter a username or profile URL. For a **Group chat**, open the conversation in your browser and copy its address, such as `https://www.instagram.com/direct/t/12345678901/`.
4. Give it a nickname like `book club` and save it. Run **Open Instagram Chat**, enter `book club`, and press Return.

![Add Nickname](media/add-nickname.png)

## Commands

| Command                    | What it opens                                                       |
| -------------------------- | ------------------------------------------------------------------- |
| Open Instagram Chat        | A saved nickname, @username, profile link, thread link or thread ID |
| Manage Instagram Shortcuts | Searchable nicknames, tags, pins, favorites, and recent chats       |
| Open Instagram Inbox       | Your inbox                                                          |
| Open Instagram Explore     | Explore                                                             |
| Open Instagram Reels       | Reels                                                               |

Saved nicknames take priority. Letter case and extra spaces are ignored. A bare number with 5 to 32 digits opens a thread unless it matches a nickname. Use `#12345678901` to force a thread or `@12345678901` to force a numeric username. User links use `ig.me/m/`, so the browser and Instagram control the final redirect.

From **Manage Instagram Shortcuts**, select a recent chat and open Actions to save a nickname, add a DM to favorites, remove an entry, or clear recents. Choose **Edit Favorite** to set a display name and a searchable tag. Pins sort first within their sections.

![Search shortcuts by tag](media/search-tags.png)

![Open Instagram Chat with a nickname](media/open-chat.png)

## Privacy

Nicknames, chat targets, tags, pins, favorites and recent launches are stored locally in Raycast. Opening a chat passes its Instagram link to the selected browser. The extension does not read messages, send messages, access browser cookies, or request Instagram credentials. Clearing recents leaves saved shortcuts and browser history intact.

This independent extension is not affiliated with Instagram or Meta.

## Development

Use Node.js 22.22.2 or later and npm. Run `npm ci`, then `npm run dev` for local development. Run `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build` before submitting changes. For an isolated distribution build use `npm run build -- --output ./dist`.

Licensed under the [MIT License](LICENSE).
