# Tuple for Raycast

Drive your [Tuple](https://tuple.app) pair programming sessions from Raycast. This
extension wraps the local `tuple` command-line tool.

## Requirements

- The **Tuple desktop app** must be installed and running. The extension talks to the
  running app through the `tuple` CLI.
- The **`tuple` CLI** ships inside the Tuple app. Enabling it under Settings → Integrations
  symlinks it to `/usr/local/bin/tuple`; the extension also falls back to the copy bundled in
  `Tuple.app` if you haven't done that. If yours lives elsewhere, set the **Tuple CLI Path**
  preference.
- **Capture** must be enabled in Tuple (Settings → Capture) to record new calls. **Search Calls**,
  summaries, and AI tools can still read existing stored Capture when live Capture is disabled.

## Commands

- **Search Contacts** — Browse your contacts and other connected machines with live status.
  Start a call, toggle a contact favorite, or copy an email or machine ID. Everyone stays listed, but the call
  action matches what Tuple will accept: start a call with someone online, join the call
  someone's already on while it has room, and neither for someone offline or on a full call.
  Raycast reports success only after the call connects. Joining asks before leaving a different call.
  Idle contacts remain online and callable, with an Idle label beside their name.
  Idle machines can be called directly; a machine already in a call stays visible without an invalid call action.
- **Active Call** — A menu-bar command showing your current call. Mute/unmute, start or stop
  Capture, stop your webcam, add a person, copy an AI context prompt, or leave the call — without leaving the menu bar.
- **Send Reaction** — Search the sound and webcam reactions offered by your installed Tuple CLI,
  then send one to your active call. Bind the picker to a global hotkey. Choices are loaded when
  you open it and checked again before sending, so CLI additions and removals need no extension
  update. Use **Refresh Reactions** to reload an open picker. New reactions appear only when your
  installed CLI offers them; other participants need a supporting Tuple version to see them.
  Discovery does not send a reaction or require an active call. Sending requires an active call
  and may play a sound or animation for participants. These are user actions, not AI tools.
- **Send Feedback to Tuple** — Share an idea, bug report, or suggestion with the Tuple team.
  Review your message, then explicitly submit it using your signed-in Tuple account; no active call
  or Raycast Pro is needed. Requires the Tuple app and selected CLI from **macOS 3.4.3 or later**.
  The form checks CLI support without sending feedback. Messages are limited to **4,000 UTF-8 bytes**
  after trimming surrounding whitespace, not 4,000 characters. Submission includes your account
  identity and normal app/device analytics context; do not include passwords or sensitive call content.
  Nothing is sent to Raycast AI. Tuple may forward feedback to support. “Feedback Submitted” means
  Tuple accepted the message, not that the team has received or read it. Failures keep your draft
  in the open form without automatically retrying. Drafts are not saved when you leave the command.
- **Toggle Mute** — Mute or unmute your microphone in the active call. Bind it to a global
  hotkey for hands-free control.
- **Stop Webcam** — Ask Tuple to stop sharing your webcam in the active call, also available from
  **Active Call**. Bind it to a global hotkey. It only stops; turn your webcam on from Tuple.
  Raycast confirms that Tuple received the request, not that sharing ended. An open camera picker
  stays open and keeps previewing. Requires a Tuple version with `tuple webcam stop`.
- **End Call** — Hang up the active call. Also hotkey-friendly.
- **Search Calls** — Browse recent calls with their summaries and full-text-search what was said. From any call
  you can read the complete Capture, copy just the transcript, **Summarize with AI**, **Generate Title & Summary…**
  (drafted from captured context, editable before it’s saved), copy an AI context prompt, export
  it, or delete it.
- **Voice Notes**, inside **Search Calls**, appears only when your running Tuple CLI advertises
  support. Browse received, unheard, sent, or all notes from the last seven days. Read and copy
  transcripts of received notes available on this Mac. Transcription runs locally, does not mark
  notes heard, and does not send them to Raycast AI. Notes on another Mac, damaged notes, and sent
  notes have no transcript action. If support is disabled or removed, the entry hides on the next
  availability check, and open views return without a feature-unavailable error.
- **Search Rooms** — Browse your personal and team rooms, see who’s currently in each, and
  join one, copy its link, or open it in the browser. The personal section shows only your
  primary personal room, identified from the CLI's creation timestamp.
- **Join Personal Room** — Jump straight into your primary personal room.
- **Generate Title & Summary** — Draft a title and summary for your most recent call with AI and save
  them immediately, with no review step (the in-call **Generate Title & Summary…** action is the
  reviewable version). Bind it to a hotkey, or trigger it from a deeplink (pass a `callId` in the launch
  context to target a specific call). Requires Raycast Pro.

## Widgets

Add these from **Manage Widgets** to see Tuple in Root Search. They refresh every few seconds
while shown, and in the background while Raycast is hidden.

- **Current Call** — A stopwatch for your call, with who's on it, mute and Capture state. Mute,
  start or stop Capture, stop your webcam, copy AI context, or leave. When you're not on a call,
  join your personal room or open Search Contacts.
- **Recent Calls** — Your latest recorded calls. Click one to open its Capture, or copy its
  transcript or AI context, export it, or generate a title and summary for a call that has neither.
- **Pair Now** — Your favorite contacts as avatar rings colored by presence, with whoever you can
  call first. Click one to call them through Search Contacts, or join the call they're on when it
  has room.
- **Who's Pairing** — Ongoing calls across your team, with room names and how full each is. Join
  a call that has room.

Recent Calls lists only calls recorded with Capture.

## Raycast AI

Ask Raycast AI about your calls in **AI Chat** (type `@Tuple`) or the "Ask Tuple" root-search
item — for example, "when did I last talk with Sage?" or "action items from my recent calls".
The AI uses these read-only tools to answer:

- **List Recent Calls**, **Search Capture**, **Read Capture**, **List Contacts**, **List Active Calls**, **Get Active Call**, **List Rooms**

"Summarize with AI" (on any call) and the AI tools use Raycast's built-in AI and require
**Raycast Pro**. Your captured context is sent to Raycast's AI service; the extension does not
send it elsewhere. Without Pro, use **Copy AI Context** (on any recorded call, or the
active call from the menu bar) to bring a call into any assistant you like.
Copied context includes captured text and the CLI's current guides. Long Captures are explicitly
truncated at 50,000 characters; export the Capture for the complete record.

## Preferences

- **Tuple CLI Path** — Path to the `tuple` executable. Leave blank to auto-detect
  (`/usr/local/bin/tuple`, then the copy bundled in `Tuple.app`); set it only if your CLI
  lives elsewhere.
- **Capture Export Folder** — Where Capture artifacts are saved. Defaults to your Downloads folder.

## CLI compatibility

This extension uses Tuple's canonical Call, Capture, and Connect commands and does not support
legacy CLI command paths or error adapters. Normal auto-detection uses the production Tuple app;
set **Tuple CLI Path** when validating another signed Tuple build.

Capture exports are complete JSONL artifacts (conversation, events, and shared content)
in the configured folder. Deleting a Capture removes its conversation, events, content,
and retained media. Existing stored data stays in Tuple; this extension does not migrate it.
