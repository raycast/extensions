# Android APK Installer

Select `.apk` files in Finder, run **Install APK**, and they're installed on your Android phone, tablet, TV or TV box with ADB — over Wi-Fi or a USB cable. With nothing selected in Finder, a file picker opens instead.

## First-time setup

Open **Android Devices**. It walks through everything:

1. **ADB** — if it's missing, choose **Install ADB with Homebrew** (runs `brew install --cask android-platform-tools`). If Homebrew is missing too, **Install Homebrew in Terminal** opens the official installer.
2. **Debugging on the device** — turn on Developer options and USB, network or wireless debugging once. **Show Setup Guide** has the steps.
3. **Your device** — devices plugged in by cable are listed under *Connected by USB* (**Save Device**); devices on your network are listed under *Found on Network* (**Connect and Save**). Then select **Allow** on the device (tick *Always allow from this computer*). The first device you save becomes the default.

If a device isn't found on the network, add it by its IP address (**Add Device by Address…**). Devices that only have *Wireless debugging* (Android 11 and later) use **Pair with Code…**.

If macOS asks whether Raycast may find devices on your local network, allow it.

The device type is read from the device itself, so TVs, phones, watches and cars get their own icons.

## Finding a Wi-Fi device when its IP changes

The device's MAC address is saved. If it doesn't answer at its saved address, the extension looks for it on the network and saves its new address before installing.

## When the device refuses an APK

- **Signed with a different key** (e.g. switching between builds of the same app from different sources): you're asked whether to uninstall the app and reinstall. Uninstalling deletes the app's data on the device.
- **A newer version is installed**: you're asked whether to install the older version anyway (the app's data is kept). Turn on **Allow downgrades** to skip this question.

## Troubleshooting

- **"No route to host" although the device is on:** on recent macOS, an ADB server running in the background is blocked from the local network. The extension starts its own ADB server in a mode macOS allows, and replaces a blocked one automatically (this disconnects other apps' ADB sessions once). If it still fails, check that Raycast is turned on in System Settings → Privacy & Security → Local Network.

## Commands

- **Install APK** — installs the APK files selected in Finder on the default device. Other selected files are skipped and listed. If no APK is selected in Finder, a file picker opens instead.
- **Android Devices** — sets up ADB, finds and saves devices, picks the default device, and installs APKs chosen in a file picker.

## Keyboard shortcuts (Android Devices)

| Action | Shortcut |
| --- | --- |
| Install APK File… | ↵ |
| Connect and Save / Save Device | ↵ |
| Set as Default Device | ⌘ ⇧ D |
| Reconnect | ⌘ ⇧ R |
| Rename… | ⌘ E |
| Copy Address / Copy Serial Number | ⌘ ⇧ C |
| Remove Device | ⌃ X |
| Add Device by Address… | ⌘ N |
| Pair with Code… | ⌘ ⇧ P |
| Rescan Network | ⌘ R |

## Preferences

- **ADB Path** — only needed if ADB isn't installed with Homebrew or Android Studio.
- **Allow downgrades** — let an older version replace a newer one (`adb install -d`).
- **Grant all runtime permissions** — grant the app's permissions at install time (`adb install -g`).
