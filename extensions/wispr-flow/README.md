# Wispr Flow

The all-in-one [Wispr Flow](https://wisprflow.ai) companion for Raycast. Search your transcription history, manage your custom dictionary, and control voice recording — all without leaving your keyboard.

![Search Transcripts](metadata/wispr-flow-1.png)

## Requirements

- [Wispr Flow](https://wisprflow.ai) must be installed on your computer.
- On macOS, Full Disk Access may be required to read the Wispr Flow database.
- On macOS, the Start, Stop and Toggle Notetaker commands need Accessibility access for Raycast (System Settings > Privacy & Security > Accessibility).
- The meeting, transcript, notes and AI features need a Wispr Flow account with Notetaker and its Cloud Sync turned on. Enterprise workspaces need an admin to enable the Wispr Flow MCP connector. They are not available for HIPAA-covered accounts.

## Commands

| Command                           | Description                                                                              |
| --------------------------------- | ---------------------------------------------------------------------------------------- |
| **Search Transcripts**            | Browse and search your full voice transcription history                                  |
| **Add Word to Dictionary**        | Teach Wispr Flow new words, names, or technical terms                                    |
| **Manage Dictionary**             | View, edit, search, and delete dictionary entries                                        |
| **Toggle Recording**              | Toggle voice dictation on/off with a single hotkey                                       |
| **Start Recording**               | Begin voice dictation instantly                                                          |
| **Stop Recording**                | End voice dictation                                                                      |
| **Toggle Notetaker**              | Start a Notetaker recording, or stop the one in progress                                 |
| **Start Notetaker**               | Start a new Notetaker recording                                                          |
| **Stop Notetaker**                | Stop the Notetaker recording in progress                                                 |
| **Open Notetaker**                | Open the Notetaker page in Wispr Flow                                                    |
| **Paste Last Transcript**         | Paste your latest unarchived transcript into the active app                              |
| **Open Wispr Flow**               | Launch the Wispr Flow app                                                                |
| **Search Meetings**               | Search Notetaker meetings, read summaries and notes, show, copy or save full transcripts |
| **Upcoming Meetings**             | See upcoming calendar events and the pre-reads Wispr Flow made for them                  |
| **Search Scratchpad Notes**       | Search and read your Scratchpad notes                                                    |
| **Wispr Flow MCP Tools**          | Browse every tool the Wispr Flow MCP server offers to your account, and call any of them |
| **Connect Wispr Flow Account**    | Sign in to the Wispr Flow MCP server and check that the connection works                 |
| **Disconnect Wispr Flow Account** | Remove the stored sign-in from Raycast                                                   |

## Transcription History

![Search Transcripts - Filtered](metadata/wispr-flow-2.png)

- **Infinite scroll** — transcripts load progressively as you scroll
- **Full-text search** — filter across all your dictations
- **Time-grouped list** — organized by Today, Yesterday, This Week, Last Week, and Older
- **App filter** — filter by which app you were dictating into (Slack, VS Code, Chrome, etc.)
- **Sort options** — sort by newest, oldest, longest duration, or most words
- **Detail view** — full transcript text with metadata (source app, dictation time, word count, duration, WPM)
- **View original transcription** — see the raw ASR text before Wispr's formatting
- **Open source app** — launch the app a transcript was dictated in
- **Archive transcripts** — archive with undo via toast
- **Copy or paste** — press Enter to copy, or paste directly into your active app

## Dictionary Management

![Manage Dictionary](metadata/wispr-flow-3.png)

- **Add custom words** — teach Wispr Flow names, acronyms, and technical terms it should always recognize
- **Replacements** — optionally map a spoken word to different output text
- **Edit entries** — update existing words and replacements inline (⌘E)
- **Filter by source** — view all words, manual entries only, or learned words only
- **Detail view** — phrase, replacement, source, usage frequency, and dates
- **Delete with undo** — remove words with an undo option via toast

![Add Word to Dictionary](metadata/wispr-flow-4.png)

## Voice Control

- **Toggle Recording** — start or stop dictation with a single command, ideal for binding to one hotkey
- **Start/Stop Recording** — trigger Wispr Flow dictation via Raycast with no-view commands
- **Install detection** — commands gracefully handle Wispr Flow not being installed

## Notetaker

Wispr Flow has no deep links that start or stop a Notetaker recording, so these commands use macOS accessibility:

- **Start Notetaker** presses Wispr Flow's "Join meeting / start Notetaker" shortcut (Option+M by default), read from Wispr Flow's settings. Wispr Flow stays in the background, and a detected meeting gets joined. If the shortcut is turned off or uses fn, or secure input is on, it opens the Notetaker page and presses ⌘N instead.
- **Stop Notetaker** presses the Stop button in the meeting recorder. It looks the button up by its English label, so it needs Wispr Flow's interface in English.
- **Toggle Notetaker** stops the recording in progress, or starts a new one when nothing is recording. Bind it to one hotkey.

On Windows, these commands open the Notetaker page. Press Ctrl+N to start a recording, and stop it in Wispr Flow.

## Meetings, Transcripts and Notes (Wispr Flow account)

These features use the official [Wispr Flow MCP server](https://docs.wisprflow.ai/articles/9551372685-connect-an-mcp-client-to-wispr-flow-remote-mcp-server) at `https://api.wisprflow.ai/connect/mcp`. You sign in once with your Wispr Flow account in the browser (OAuth). There is no API key. Raycast stores the tokens in its encrypted OAuth storage.

- **Search Meetings** lists your Notetaker meetings, most recently changed first, and loads older ones as you scroll. Search matches titles, summaries, your notes and speaker names. It does not match words spoken in the transcript, which is a limit of the Wispr Flow server.
- **Transcripts** load in full by following the server's continuation offsets. You can show, copy, paste or save them. **Save Transcript to File** writes a markdown file into the Transcript Export Folder. The name has the meeting date, a shortened title and the first 8 characters of the meeting id, such as `2026-03-10_Wispr_Quarterly-planning_1a2b3c4d.md`. It asks before replacing a file that already exists, and it marks a transcript that loaded only in part.
- **Upcoming Meetings** shows calendar events for the next 24 hours, 48 hours or 7 days, with any pre-read.
- **Wispr Flow MCP Tools** lists whatever tools the server offers to your account at that moment, with descriptions and input schemas, and lets you call one with JSON arguments. New server tools show up here without an extension update.
- Wispr Flow limits what the server returns. It does not return dictations. Transcripts need ownership or an email invitation, and the owner's organization must allow transcript sharing. Plans that keep 30 days of history hide older content.

### Raycast AI tools

Raycast AI can use these tools in chat or with `@wispr-flow`: Find Meetings, Read Meeting, List Upcoming Meetings, Find Calendar Events, Find Scratchpad Notes, Read Scratchpad Note, Read Shared Meeting, List Wispr MCP Tools and Call Wispr MCP Tool. The last two reach every other server tool, such as folders, recurring meeting series, meeting participants, Wispr Memory and adding to meeting notes. Both Call Wispr MCP Tool and the Wispr Flow MCP Tools command ask you to confirm before calling a tool that is not a plain get, list, search or resolve.

## Preferences

- **Primary Action** — choose Copy to Clipboard or Paste to Active App as the default action
- **Show Archived** — include archived transcripts in the list
- **Minimum Duration** — hide transcripts shorter than a specified duration (filters out accidental triggers)
- **Confirm Before Archive** — toggle the confirmation dialog when archiving
- **Database Path** — custom path to the Wispr Flow database for non-standard installs
- **Transcript Export Folder** — folder for Save Transcript to File. Leave empty to turn saving off

## How It Works

Wispr Flow stores your transcription history and dictionary in a local SQLite database on your computer. The dictation commands read that database locally on macOS and Windows with no network requests. Modifications are limited to archiving transcripts and managing dictionary entries, mirroring Wispr Flow's own functionality.

The meeting, notes, calendar and AI features are different. They call the Wispr Flow MCP server over the network with your account sign-in. Access through that server is read-only for the dedicated commands and tools. The generic tool-calling command and AI tool can call any tool the server offers, including ones that change data, so they ask first.
