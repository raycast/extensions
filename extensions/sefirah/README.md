# Sefirah for Raycast (Windows)

A Raycast extension and widgets for [Sefirah](https://github.com/shrimqy/Sefirah), the open-source Phone Link / KDE Connect alternative that links an Android phone to a Windows PC.

## Widgets (Raycast 2.16+, Root Search → Manage Widgets)

| Widget | Template | Refresh | Shows |
| --- | --- | --- | --- |
| **Phone Overview** | `Widget.Stats` | 1 min | Connection (Connected / Offline / Not running), unread texts, missed calls today, phone notifications. Click any stat to open the matching command. |
| **Recent Texts** | `Widget.List` (rows) | 5 min | Latest 12 SMS threads with contact names. Click one to open it in *Search Messages*. |

## Commands

- **Phone Status**: Sefirah process and port, paired phones with live connection state and last-seen time, activity counts, and quick links to the received-files and phone-storage folders.
- **Search Messages**: SMS conversations with the thread in the detail pane. Filter: All / Unread.
- **Call Log**: calls with contact names, type and duration. Filter by call type.
- **Phone Notifications**: the notifications currently on your phone, with app icons.
- **Mirror Phone App**: your phone's apps, with icons, which open on the PC through Sefirah (`sefirah://<package>`). This needs scrcpy set up in Sefirah.
- **Open Sefirah** and **Open Received Files**

## How it works

Sefirah has no public local API: its socket on ports 5150–5169 needs TLS and device pairing. So the extension reads only what's already on the PC:

- **Data**: Sefirah's SQLite database (`%LOCALAPPDATA%\Packages\shrimqy.Seki-PhoneLink_*\LocalState\sefirah.db`), opened read-only through `executeSQL` from `@raycast/utils`. It works while Sefirah is running.
- **Live connection**: `tasklist` finds `Sefirah.exe`, and `netstat -ano` lists its established TCP sockets. A paired phone counts as connected when it has a live socket.
- **Actions**: the `shell:AppsFolder\<PFN>!App` path launches Sefirah. The `sefirah://` protocol handler mirrors apps.

Nothing leaves your PC.

## Preference

**Count Unread Texts From** (default: Last 7 Days). Sefirah never marks old threads as read, so the unread count only covers recent threads.

## Develop

```powershell
npm install
npm run dev
```

To publish to the Store, set `author` in `package.json` to your Raycast username.
