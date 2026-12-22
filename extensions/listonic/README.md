# Listonic for Raycast (unofficial)

Browse and edit your [Listonic](https://listonic.com) shopping lists from Raycast. Requires a Listonic account.

> **Unofficial.** This extension was built independently of the Listonic team. It is not an official Listonic app. Published with Listonic's permission. It uses Listonic's private web API, which can change or break at any time.

## Features

- Lists with item counts (to buy / all)
- Quick add: type a name in the search bar; when no item matches, press Enter to add it. Use ⌘N to add with details (amount, unit, category, note)
- Check / uncheck items; bought items are sorted newest first
- ⌘= / ⌘- to change the amount; updates show instantly
- Change category (⌘T)
- Delete an item or all bought items (Raycast's standard Remove and Remove All shortcuts: ⌃X and ⌃⇧X on macOS)
- Undo (⌘Z) and redo (⌘Y) for every change

On Windows, use Ctrl instead of ⌘.

## Preferences

- **Refresh Token** (required): see below.
- **Category Language**: English or Polish names for Listonic's categories.

## Refresh token

On first run, Raycast asks for a **Refresh Token**. To get it:

1. Open [app.listonic.com](https://app.listonic.com) in Chrome, Safari, Arc or a similar browser, and sign in. Any sign-in method works, Google included.
2. Open DevTools: ⌥⌘I in Chrome or Arc. In Safari, turn on Develop menu → Show Web Inspector first.
3. Go to **Application** → **Local Storage** → `https://app.listonic.com`. In Safari this is **Storage** → **Local Storage**.
4. Select the key `auth-persist`. Its value is JSON: `{"state":{"token":"…","refreshToken":"…",…}}`.
5. Copy the value of `refreshToken`, without the quotes, and paste it into the extension's preference.

Or paste this in the DevTools console:

```js
copy(JSON.parse(localStorage.getItem("auth-persist")).state.refreshToken);
```

The token is stored only in Raycast's encrypted preferences and local storage on your computer. The extension sends it only to `api.listonic.com`.

**Note:** Listonic rotates the refresh token on every use. The extension saves the new one itself. But after that, the browser's copy of the same token may stop working, and the web app may sign you out. If so, sign in again. If the extension reports a login error, get a fresh token and paste it into the preferences again. Raycast Settings → Extensions → Listonic.
