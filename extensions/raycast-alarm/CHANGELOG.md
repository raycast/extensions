# Alarm Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Added **Quick Alarm** (`no-view`) and **Manage Alarms** (`view`) with bilingual English & Chinese natural-language and Horo-style one-line parsing (`@14:30`, `30m`, `1.5h`, `tomorrow 8am standup`, `明早7点半 起床 #日常`, `every tue/thu 8am`, `每周一、三、五 8点`).
- Added **Alarm Menu Bar** (`menu-bar`) with Smart display mode (`14:30` when >60 min away, rounded-up minutes within 60 min, `<1m` in the final minute), live ringing badge, and quick countdown presets.
- Added zero-idle macOS `launchd` scheduling with a standalone Node runner, rising Apple Clock ringtones (`Radar` default + 11 native ringtones & classic system fallbacks), Auto-Snooze retries, recurring schedule protection, and a non-activating floating SwiftUI glass HUD that stays on top without interrupting typing.
