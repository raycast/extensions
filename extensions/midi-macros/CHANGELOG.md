# MIDI Macros Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Manage MIDI devices: port, channel, program base, bank select and transport profile, with a test send
- Create, search, pin, duplicate and delete macros made of Program Change, Control Change, note, transport, raw MIDI/SysEx and wait steps
- Fire macros from search, Quicklinks and hotkeys with the no-view Fire Macro command
- Panic command that sends All Sound Off and All Notes Off to every device
- Import and export devices and macros as JSON, with merge and Replace All modes
