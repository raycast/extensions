# Tuple Changelog

## [Send Feedback to Tuple] - {PR_MERGE_DATE}

- Share ideas, bug reports, and suggestions with the Tuple team from a dedicated feedback form. Requires Tuple 3.4.3 or later.

## [Call Summaries and Headcounts] - 2026-12-14

- Show each call’s summary in Search Calls, including one set by Tuple or an agent.
- Show how many people are on each call in Who’s Pairing, such as “You + 8 others”.
- Shorten unnamed calls in Who’s Pairing and Recent Calls to the first person and a count, so rows no longer cut off.

## [Widgets] - 2026-12-13

- Add four Root Search widgets: Current Call, Recent Calls, Pair Now, and Who’s Pairing.
- Add Copy Transcript to recorded calls, which copies only what was said.
- Show “Tuple Isn’t Running” with an Open Tuple action when the Tuple app is quit, instead of a raw socket error.
- Update to Raycast API 2.

## [Stop Webcam] - 2026-11-25

- Add Stop Webcam, as a hotkey-friendly command and in Active Call, to ask Tuple to stop sharing your webcam.

## [Send Reactions] - 2026-11-14

- Add Send Reaction to search and send the sound and webcam reactions supported by your installed Tuple CLI.

## [CLI Compatibility and Voice Notes] - 2026-11-10

- Fix starting calls to contacts and connected machines with the current Tuple CLI.
- Allow calls to finish ringing before the extension times out.
- Ask before switching away from another call, and leave already-active rooms connected.
- Preserve chat, annotations, speaker names, and current CLI guides in captured context.
- Show idle presence and avatars, and count people once when they connect from multiple machines.
- Browse voice notes and locally transcribed received notes when supported. Hide the feature when unavailable or disabled.

## [Canonical CLI Migration] - 2026-09-14

- Use canonical Call and Capture commands, complete Capture exports, and Connect prompts.
- Preserve grouped search results and compact clock timestamps in Capture views and AI summaries.
- Show one primary personal room with grid icons and render Capture as a readable, categorized timeline.
- Include other connected machines alongside contacts and call idle machines by their canonical IDs.
- Require the canonical Tuple CLI without legacy command or error adapters.

## [Smarter Calls and Rooms] - 2026-08-20

- **Contacts** now show only the call action that person can accept: start when they're online, join when their call has room, and neither when they're offline or the call is full. Favorites, search, and Copy Email still work for everyone.
- Full calls now say **Call Full** instead of **In a Call**, so it's clear why Join Call isn't available.
- Raycast reports success only after a call connects. Joining a contact or room switches cleanly from your current call.
- **Join Personal Room** now chooses Tuple's primary room instead of relying on list order, and Search Rooms shows only that primary personal room.
- Ask Raycast AI who is pairing right now to get Tuple's grouped view of active calls.
- Call failures now use the CLI's typed errors for more accurate guidance, with compatibility fallbacks for older Tuple builds.

## [New Tuple Integration] - 2026-06-26

- **Calls**: browse contacts with live online/busy status, favorites, and recents; start a call; and run the active call from a menu-bar command — mute/unmute, add a person, copy an AI context prompt, or hang up. Toggle Mute and End Call ship as standalone commands for global hotkeys.
- **Rooms**: browse your personal and team rooms, see who's in each, and join, copy a link, or open in the browser — plus a one-shot Join Personal Room command.
- **Transcripts**: browse recent calls, full-text search what was said, read or export a transcript, start/stop transcription, and delete a recording.
- **AI** (Raycast Pro): Summarize with AI and Generate Title & Summary for any call, and ask Raycast AI about your calls, rooms, and contacts with `@tuple`. Without Pro, Copy AI Context brings a call into any assistant.

## [Deprecation] - 2024-04-22

Deprecated the current version while working on a better integration
