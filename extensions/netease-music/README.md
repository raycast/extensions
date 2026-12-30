# Netease-Music

This extension controls the installed macOS NeteaseMusic app from Raycast. Commands launch the app when it is closed, wait for its controls, and then perform the requested action. They also work while the app is already running. The extension supports English and Chinese control menus.

You can control playback, adjust volume, and manage track likes and lyrics.

All commands use the same full-size NeteaseMusic icon. Raycast shows a white logo on red in light mode and a silver logo on charcoal in dark mode. To switch automatically with macOS, enable **Follow System Appearance** in Raycast Settings under **General**.

Each success message names the command that completed, such as "Play command completed." or "Next Track command completed."

Raycast needs Accessibility permission and Automation access to System Events. If macOS requests permission, allow access in System Settings > Privacy & Security, then run the command again. Playback requires a selected track or queue in NeteaseMusic.

![](./metadata/metadata.png)
