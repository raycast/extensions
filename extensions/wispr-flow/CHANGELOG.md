# Wispr Flow Changelog

## [Meetings, Transcripts and AI Tools via Wispr Flow MCP] - {PR_MERGE_DATE}

- Added Search Meetings to read Notetaker summaries and notes, and to show, copy, paste or save full meeting transcripts
- Added Upcoming Meetings with Wispr Flow pre-reads, and Search Scratchpad Notes
- Added Wispr Flow MCP Tools to browse and call any tool on the Wispr Flow MCP server
- Added Connect Wispr Flow Account and Disconnect Wispr Flow Account for the OAuth sign-in
- Added nine Raycast AI tools for meetings, transcripts, calendar events, notes, shared links and any other MCP tool
- Added the Transcript Export Folder preference

## [Notetaker Commands] - 2026-12-03

- Added Toggle Notetaker, Start Notetaker and Stop Notetaker commands to control Wispr Flow Notetaker recordings. On macOS they need Accessibility access for Raycast. On Windows they open the Notetaker page.
- Added an Open Notetaker command that opens the Notetaker page in Wispr Flow

## [Faster Search Transcripts] - 2026-09-29

- Fixed Search Transcripts opening on the list from the previous run before showing current transcripts
- Fixed a delay on open caused by the app filter query scanning every row, including stored audio
- Fixed transcript rows showing the microphone icon before switching to their app icon

## [Fix Transcript Selection on Open] - 2026-09-03

- Fixed Search Transcripts restoring the previously viewed transcript as the selected row, leaving the highlight below newly recorded entries
- Fixed the selection landing in the last date section under the Oldest First, Longest Duration, and Most Words sort orders
- Fixed the selection anchoring to an archived transcript after it left the results

## [Add Windows Support] - 2026-04-30

### Platform Support
- Added Windows
- Added platform-specific handling for the default database path, app detection, and opening Wispr Flow commands

### Database and Commands
- Updated write operations to use the shared async SQL helper
- Updated add, edit, delete, and archive actions to await database writes before refreshing UI state
- Updated start recording, stop recording, and open app commands to use the shared Wispr Flow opener

### Maintenance
- Updated Raycast and TypeScript-related dependencies

## [Update] - 2026-04-22

### Voice Control
- Added Toggle Recording command to start/stop dictation with a single hotkey

## [Update] - 2026-03-23

### Transcription History
- Added a Paste Last Transcript command to paste the latest unarchived Wispr Flow transcript into the active app

## [Initial Release] - 2026-03-04

### Transcription History
- Search and browse Wispr Flow transcription history with infinite scroll
- Time-grouped sections (Today, Yesterday, This Week, Last Week, Older)
- Filter transcripts by source app
- Sort by newest, oldest, longest duration, or most words
- Detail view with metadata (source, dictation time, words, duration, WPM)
- Copy to clipboard or paste to active app
- View original ASR transcription before Wispr's formatting
- Archive transcripts

### Dictionary Management
- Add custom words and phrases to Wispr Flow's vocabulary
- Manage dictionary entries (view, search, edit, delete)
- Support for replacement text (spoken word → output text)
- Sections for manual entries and learned words

### Voice Control
- Start and stop voice recording via Raycast commands
- Open Wispr Flow app
- Automatic install detection with download prompt
