# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev        # Start development mode with hot reload
npm run build      # Build the extension
npm run lint       # Lint the code
npm run fix-lint   # Auto-fix lint issues
npm run publish    # Publish to Raycast Store
```

There are no unit tests in this project.

## Architecture

This is a [Raycast](https://raycast.com) extension for the **Quick Note** macOS menu bar app. It reads notes via AppleScript (the `run-applescript` package) and creates or opens notes via `quicknote://` deep links.

### Commands

- **`new-note`** (`no-view` mode) — Takes `title` and `content` as Raycast arguments, closes the window, then opens `quicknote://new-note?title=…&content=…&source=raycast`. No UI rendered. The app handles errors itself (e.g. its upgrade alert when the free note limit is reached). Query values must be encoded with `encodeURIComponent`, not `URLSearchParams`, because the app keeps `+` literally rather than decoding it as a space. `title` needs a Quick Note version whose deep link reads it; older versions ignore it.
- **`search-notes`** (`view` mode) — Renders a `<List>` that re-fetches on every search text change. Fetches folders and notes via two separate AppleScript calls, then renders sectioned (favorites + folders) or flat depending on note metadata.

### Key files

- `src/utils.ts` — Shared utilities. The `escaped()` function must be used when interpolating any user input into AppleScript strings to escape backslashes and double quotes. `isQuickNoteInstalled()` checks for the app by bundle ID (`com.kaunteya.quicknote`) via `getApplications()`; every command checks it first and, if the app is missing, offers a "Get Quick Note" action that opens the Mac App Store instead of failing on the deep link or AppleScript.
- `src/note-list-item.tsx` — Exports the `Note` type and `NoteListItem` component. Opening a note uses the `quicknote://open-note?uuid=` URL scheme.
- `raycast-env.d.ts` — Auto-generated from `package.json` manifest. Do not edit manually; it defines `Arguments.NewNote` and related types used in command props.

### AppleScript integration

The Quick Note app returns note data as JSON from AppleScript (`json of n`). Multiple notes come back as comma-separated JSON objects (not a valid JSON array), so the code manually wraps them: `"[" + result + "]"`.
