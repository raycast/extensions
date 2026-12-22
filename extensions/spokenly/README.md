# Spokenly for Raycast

Start dictation, use your saved Spokenly modes, and work with transcripts from Raycast. Update the [Spokenly Mac app](https://spokenly.app/) and finish its setup before recording.

## Dictation

- **Toggle Dictation** starts or stops recording.
- **Dictate with Mode** starts recording with the mode you choose. Use the action panel to switch without recording, copy a mode link, or refresh after editing modes in Spokenly.
- **Run Quick Command** opens the mode picker on current versions and supports older Quick Commands.

The recording commands use [Spokenly links](https://spokenly.app/docs/macos/deeplinks). You can enable **Toggle Dictation Fallback** in Raycast to try replaying a compatible Spokenly shortcut through System Events. This requires Accessibility access for Raycast.

## Transcripts and settings

- Search and copy transcripts, paste the last transcript, or reveal a saved recording in Finder. Search also offers the raw transcript when it differs from the final text.
- The model commands show recent selections and open Spokenly's model pickers.
- **Transcribe File** uses the model selected in Spokenly. Enable **Voice for AI Agents (MCP)** in Spokenly if needed. If you changed the port from `51089`, set the same port in Raycast.
- The word replacement commands use the [Spokenly CLI](https://spokenly.app/docs/macos/cli). Install it from **Settings → Privacy & Updates**. Set the CLI path in Raycast if you installed it outside `/usr/local/bin` or `/opt/homebrew/bin`.

You can hide unused commands in **Raycast Settings → Extensions → Spokenly**.
