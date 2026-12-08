# Mobile Deeplinks

Open any custom URL scheme (`myapp://...`, `exp://...`) or universal link (`https://...`) on an iOS Simulator, Android Emulator or connected device, or a physical iPhone directly from Raycast.

## Features

- **Direct URL or clipboard detection:** Type or paste any deeplink in the search bar, pass it as a command argument, or pick up a valid deeplink automatically from your clipboard.
- **Live QR code preview:** Every selected deeplink displays a scannable QR code alongside parsed scheme, host/path, query parameter count, and connected target status.
- **Multi-platform targets:**
  - **iOS Simulator:** Open in the booted simulator or pick a specific booted simulator via `xcrun simctl openurl`.
  - **Android Emulator or device:** Launch via `adb shell am start` on the active device or pick a specific connected device.
  - **Physical iPhone:** Launch directly on paired USB or Wi-Fi iPhones via `xcrun devicectl`, with an installed-app picker that remembers your chosen bundle ID per URL scheme.
- **Favorites and history:** Save named favorite deeplinks and browse the last 30 opened URLs in local Raycast storage.
- **CLI helpers:** Copy POSIX-quoted `xcrun simctl` and `adb` commands to your clipboard.

## Keyboard Shortcuts

| Action | Shortcut |
| --- | --- |
| Open in iOS Simulator | `Return` |
| Open on Physical iPhone (`devicectl`) | `Cmd+I` |
| Open in Android Emulator / Device | `Cmd+Shift+A` |
| Show Large QR Code & Physical iPhone Guide | `Cmd+Shift+Q` |
| Copy URL (iPhone / Safari) | `Cmd+Shift+C` |
| Save or Edit Favorite | `Cmd+S` |
| New Favorite | `Cmd+N` |
| Refresh Targets | `Cmd+R` |
| Delete Favorite / Remove History Entry | `Ctrl+X` |

## Physical iPhone Methods

1. **QR Code (Camera):** Scan the live QR code in the detail pane (or press `Cmd+Shift+Q` for a larger view) with the iPhone Camera app. Works for any custom URL scheme or universal link without a cable.
2. **Direct Launch (`devicectl`):** Press `Cmd+I` to send the link directly via `xcrun devicectl` to a paired and unlocked iPhone over USB or Wi-Fi. On first launch for a scheme, pick the target app (or enter a bundle ID) and the extension remembers it for future links with the same scheme.
3. **Universal Clipboard + Safari:** Press `Cmd+Shift+C` to copy the URL to your Mac clipboard, then paste it into the Safari address bar on your iPhone.
4. **Apple Notes:** Paste frequently used deeplinks into Apple Notes (synced via iCloud) to keep clickable links available on your iPhone.

## Requirements

- **macOS** with Raycast.
- **iOS Simulator & Physical iPhone (`devicectl`):** Xcode and Xcode Command Line Tools (`/usr/bin/xcrun`). Physical iPhone launch requires Xcode 15+ and a paired, unlocked iOS 17+ device.
- **Android targets:** Android SDK Platform-Tools (`adb` on `PATH`, in `~/Library/Android/sdk/platform-tools/adb`, or installed via Homebrew).

## Local Development

```bash
npm ci
npm run dev
```

Run checks and tests:

```bash
npm run typecheck
npm run lint
npm run build
bun test
```
