<p>
  <img src="assets/showtime.png" width="84" alt="Showtime">&nbsp;&nbsp;<img src="assets/curtain-call.png" width="84" alt="Curtain Call">
</p>

# Showtime

**Demo mode for Windows** — one window in the spotlight, everything else offstage, and **Curtain Call** puts your desktop right back.

> **Windows only** — built natively for Windows 10 and Windows 11.

![Illustration: a cluttered Windows desktop becomes one centered window with Showtime](media/showtime.png)

![Illustration: the single show window gives way to the restored Windows desktop with Curtain Call](media/curtain-call.png)

## Commands

| Command | What it does |
| --- | --- |
| **Showtime** | Centers the active window at 85% of the screen (un-maximizing it first), minimizes every other window, hides desktop icons, and auto-hides the Windows taskbar |
| **Curtain Call** | Restores every window's size, position, maximized state, and stacking order along with desktop icons and your original Windows taskbar setting |

Searching `"demo"` in Raycast finds both commands. Your original desktop layout and taskbar setting are saved to `%LOCALAPPDATA%\raycast-demo\state.json` during the show and removed afterward.

## Setup

You'll need Windows 10 or 11, [Raycast for Windows](https://www.raycast.com), and Node 22 or newer.

```powershell
npm install
npm run dev
```

Press `Ctrl+C` once it's built, and it stays installed in Raycast.

## How it works

Showtime's native Windows window management lives in [`assets/Showtime.cs`](assets/Showtime.cs). The first time you run a command, Raycast compiles it once with the C# compiler that ships with Windows (.NET Framework 4) and caches the executable in the extension's support folder, so that first run takes a second longer.

After that, your window moves about half a second after you press Enter — with **no Explorer restart**. The slower part (switching the Windows taskbar auto-hide setting) happens after your window is already centered in place.

## Limits

- **Windows only:** Built on native Win32 APIs (`ShowWindow`, `SetWindowPlacement`, `SHAppBarMessage`) for Windows 10 and Windows 11.
- **The taskbar auto-hides** rather than disappearing completely, so it still slides in if your cursor hits the bottom edge.
- **Apps with size limits** may not reach 85%, but they're still centered.
- **Windows closed during the show** can't be restored. Curtain Call tells you how many items it missed.
- **After a restart**, Windows gives every window a new handle, so Curtain Call can only put back the taskbar and desktop icons.
- **Full-screen apps and multiple virtual desktops** are untested. Windows on other virtual desktops are left alone.
