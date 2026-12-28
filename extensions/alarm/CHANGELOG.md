# Alarm Changelog

## [Windows Support] - {PR_MERGE_DATE}

- Add native Raycast for Windows support (`platforms: ["macOS", "Windows"]`) with platform-specific keyboard shortcuts (`Ctrl` on Windows, `⌘` on macOS).
- Add a non-focus-stealing Windows WPF floating glass alarm HUD with rising Windows Media ringtones, sound preview, Windows Toast notifications, and live batch dismissal updates.
- Add **Alarm Monitor** (`check-alarms`) for 10-second background alarm ringing and live next-alarm status subtitles on Windows.

## [Initial Version] - 2026-12-21

- Create and edit one-time and recurring alarms in English or Chinese with Quick Alarm and Manage Alarms.
- Enable Alarm Menu Bar for automatic ringing through Raycast’s 10-second background refresh, countdown presets, and a live ringing indicator.
- Respond to alarms in a floating SwiftUI panel built with Raycast’s Swift tools. The panel keeps keyboard focus in your current app and updates as individual alarms are dismissed or snoozed.
- Choose rising ringtones, snooze lengths, and automatic reminders for unanswered alarms.
