# Listonic for Raycast (unofficial)

Raycast extension for [Listonic](https://listonic.com) shopping lists: browse lists, add items, change amounts and categories, check off bought items. UI is in English, or Polish when Polish is your system language.

> **Unofficial.** Not affiliated with or endorsed by Listonic. It uses Listonic's private web API, reverse-engineered from app.listonic.com, which can change or break at any time. Use at your own risk.

## Features

Shortcuts below are for macOS; on Windows use Ctrl instead of ⌘.

- Lists with item counts (to buy / all)
- Quick add: type a name in the search bar and press Enter. Use ⌘N to add with details (amount, unit, category, note)
- Check / uncheck items; bought items are sorted newest first
- ⌘= / ⌘- to change the amount; updates show instantly
- Change category (⌘T) with Listonic's category icons
- Delete an item (⌃X) or all bought items (⌃⇧X)
- Undo (⌘Z) and redo (⌘Y) for every change

## Install

Requires [Raycast](https://raycast.com) (macOS or Windows) and Node.js 22+.

```bash
git clone https://github.com/lchimaru/listonic-raycast.git
cd listonic-raycast
npm install
npm run dev
```

Raycast imports the extension. You can then stop the dev server with ⌃C; the extension stays installed. Run `npm run dev` again after you pull changes.

## Refresh token

On first run, Raycast asks for a **Refresh Token**. To get it:

1. Open [app.listonic.com](https://app.listonic.com) in Chrome, Safari, Arc or a similar browser, and sign in. Any sign-in method works, Google included.
2. Open DevTools: ⌥⌘I in Chrome or Arc. In Safari, turn on Develop menu → Show Web Inspector first.
3. Go to **Application** → **Local Storage** → `https://app.listonic.com`. In Safari this is **Storage** → **Local Storage**.
4. Select the key `auth-persist`. Its value is JSON: `{"state":{"token":"…","refreshToken":"…",…}}`.
5. Copy the value of `refreshToken`, without the quotes, and paste it into the extension's preference.

Or paste this in the DevTools console:

```js
copy(JSON.parse(localStorage.getItem("auth-persist")).state.refreshToken)
```

The token is stored only in Raycast's encrypted preferences and local storage on your Mac. The extension sends it only to `api.listonic.com`.

**Note:** Listonic rotates the refresh token on every use. The extension saves the new one itself. But after that, the browser's copy of the same token may stop working, and the web app may sign you out. If so, sign in again. If the extension reports a login error, get a fresh token and paste it into the preferences again. Raycast Settings → Extensions → Listonic.

## License

MIT
