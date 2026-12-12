# Busy for Raycast

Find colleagues in [Busy](https://app.busy.no), see what they are booked on today and open their timeline in the right workspace (office).

> **Unofficial.** This extension is not affiliated with or endorsed by Busy. It uses the same API as the Busy web app, with your own login, and shows only what your Busy account is allowed to see.

## What it does

- **Search Busy Users**: search people across all your offices, also by former name or user ID. Each person shows what they are booked on right now ("Project X until 15:30"), "Not booked" or "On leave". Press `⌘D` for details, including a timeline of their day. Use the dropdown filter "Not Booked Now" to see who has nothing booked at the moment. `↵` opens the person's timeline and switches Busy workspace first when needed.
- **Today's Bookings** (widget): your own bookings today, what you are on now, what is next and how much of the day is booked.
- **Open My Busy Profile**: opens your own timeline in your default office, switching Busy there when needed. Give it a hotkey in Raycast.
- **Switch Busy Workspace**: change the active Busy workspace. Use `⌘D` to set the default office.
- **Refresh Busy Data**: fetches people and today's bookings from every office in the background (see below).
- **Review Busy Users**, **Add Busy User**, **Busy Duplicates**: tools for tidying your local list. These are disabled by default; enable them in Raycast Settings → Extensions → Busy.

Useful shortcuts in the search: `⌘O` open in another office, `⌥↵` open without switching, `⌘R` refresh all offices, `⌘⇧C` copy IDs, `⌘⇧U` copy timeline URL.

## Setup: logging in

Busy has no public login for extensions, so you copy your session from the browser once. It takes about a minute.

1. Open [app.busy.no](https://app.busy.no) in your browser and sign in as usual.
2. Open Developer Tools (Safari: enable the Develop menu in Settings → Advanced first; Chrome: `⌥⌘J`) and go to the **Console**.
3. Paste this line and press Enter. (Chrome may ask you to type `allow pasting` first.)

   ```js
   (async()=>{const db=await new Promise((r,j)=>{const q=indexedDB.open("firebaseLocalStorageDb");q.onsuccess=()=>r(q.result);q.onerror=j});const all=await new Promise(r=>{const q=db.transaction("firebaseLocalStorage").objectStore("firebaseLocalStorage").getAll();q.onsuccess=()=>r(q.result)});const u=all.map(x=>x.value).find(v=>v&&v.stsTokenManager);if(!u){console.log("Not signed in to Busy in this tab");return}window.busyLogin=JSON.stringify({refreshToken:u.stsTokenManager.refreshToken,apiKey:u.apiKey});console.log("Ready. Now run the second line.")})()
   ```

   When it says "Ready", paste this second line and press Enter. It copies your login to the clipboard:

   ```js
   copy(busyLogin); delete window.busyLogin
   ```

4. Open any command in this extension. Raycast asks for **Busy Login**: paste the clipboard text there.

If you cannot use the console, copy the two values by hand: in Developer Tools open **Application → IndexedDB → firebaseLocalStorageDb → firebaseLocalStorage** (Safari: Storage → Indexed Databases), open the entry whose key starts with `firebase:authUser:` and read `stsTokenManager.refreshToken` and `apiKey`. Then paste this JSON, filled in, into Busy Login:

```json
{ "refreshToken": "…", "apiKey": "…" }
```

The login is stored in Raycast's encrypted preferences. Treat it like a password: anyone with it can read what you can read in Busy.

## Default office

The first time, the office that is active in Busy is used as your default office. Change it any time in **Switch Busy Workspace** with the "Set as Default Office" action (`⌘D`). Background refresh always ends in your default office.

## Background refresh

**Refresh Busy Data** runs every 30 minutes and fetches people and today's bookings for every office, so search is fast and works from local data. To read another office it must switch your active Busy workspace, which it does briefly for each office and then back to your default office. If you have Busy open in the browser, you may see the workspace change in the browser too. The refresh skips itself when you used the extension in the last 5 minutes. If you use the extension while it runs, it stops before the next office and goes back to your default office; if you switch workspace yourself (Switch Busy Workspace, opening a person, Open My Busy Profile), it stops and leaves Busy where you put it. If you press `⌘R` or run Refresh Busy Data while a refresh is running, it waits for that one to finish (up to a minute) and then runs, or says "Busy data is up to date" when the other run just fetched every office.

**After a Store install the background refresh is off** until you run **Refresh Busy Data** once yourself from Raycast's root search. Do that once after setting up your login. The first time you open the search it also starts a full fetch (if that fails completely, the search tries again at most once an hour), but Raycast may not count that as turning the background refresh on. To turn it off again: Raycast Settings → Extensions → Busy → Refresh Busy Data.

When the background refresh is off (or has not run for 2 hours), the search fetches people and today's bookings for the office that is active in Busy each time you open it, without switching workspace. Bookings in other offices then stay as they were last fetched until you press `⌘R` or run Refresh Busy Data.

## "Not booked" does not mean available

Most people do not book themselves in Busy. "Not booked" only means there is no booking right now, not that the person is free. "On leave" comes from leave or absence registered in Busy.

## Privacy

- People and bookings are stored only on your Mac, in Raycast's support folder for this extension (`busy-db.json`, `busy-bookings.json` and `user_change_log.jsonl`). Nothing is sent to the author or any third party.
- Your login is sent only to Busy (`app.busy.no`) and to Google's Firebase token service (`securetoken.googleapis.com`), which Busy uses to refresh sessions.
- Hiding or merging people changes only your local list, never Busy.

## Troubleshooting

- **"Busy login expired. Copy your login from app.busy.no again (see README)."** (the widget says "Log in to Busy again"): sign in to app.busy.no again, repeat the console step and paste the new text into Busy Login.
- **"No access to bookings in {office}"**: your Busy role in that office cannot see other people's bookings. People still show up; only the booking status is missing.
- **Everything looks old**: press `⌘R` in the search to refresh all offices, or run Refresh Busy Data.
- **The Busy workspace changed on its own**: that is the background refresh. Turn it off in the extension settings if you dislike it.

## Development

```sh
npm install
npm run dev     # ray develop: runs the extension in Raycast
npm test        # unit tests (node --test)
npm run lint
npm run build
```

`raycast-env.d.ts` (types for preferences) is generated by `npm run dev` or `npm run build` (`ray build`). Run one of them once before `npx tsc --noEmit`, or the type check fails on missing preference types.
