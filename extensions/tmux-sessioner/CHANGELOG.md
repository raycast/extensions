# Tmux Sessioner Changelog

## [Find tmux installed with Nix] - {PR_MERGE_DATE}

### Fixed

- tmux installed with Nix, Home Manager or nix-darwin was not found, so listing, creating and switching sessions failed. The standard Nix folders are now searched after the existing ones.

## [Recent Sessions Widget] - 2027-01-02

- The new **Recent Sessions** widget shows local tmux sessions by last activity with their attachment status and window count. Click a session to open it in a new terminal window or select it in **Manage Tmux Session** if your terminal does not support new windows. If the session closes before the manager opens, you can choose **Show All Sessions**.

## [Startup Command Presets] - 2026-12-17

### Added

- **Startup Command Presets** preferences: up to four commands, such as `claude --dangerously-skip-permissions` or `npm run dev`, offered in a Startup Command dropdown in **Create New Session**, with None and Custom… options. The default startup command is preselected. With no presets configured, the field stays a plain text field.

## [Fix switching on tmux 3.8] - 2026-11-11

### Fixed

- Switching to a session or window failed on tmux 3.8 with "ambiguous command: switch, could be: switch-client, switch-mode". The extension now runs `tmux switch-client`, and selects the window in the session it just switched to.

## [Fix Save Tmux Sessions getting stuck] - 2026-10-14

### Fixed

- **Save Tmux Sessions** no longer waits on (and can get stuck reporting "Waiting for an in-progress save…" against) a slow or piled-up save. Serializing saves is the save script's responsibility — `tmux-resurrect` and `prefix + Ctrl-s` run it with no cross-process lock, and heavy auto-savers wrap it in their own mutex — so the command now just invokes the configured save script and lets it decide, while still nudging `tmux-continuum` to back off to avoid a competing automatic save.

## [Save Tmux Sessions on demand] - 2026-09-16

### Added

- **Save Tmux Sessions** command: forces a `tmux-resurrect` save immediately (reading `@resurrect-save-script-path`), so you can be sure every session is persisted before shutting down without waiting for `tmux-continuum`'s next interval. To avoid corrupting the snapshot, it coordinates with continuum (marking a save via `@continuum-save-last-timestamp` so the auto-saver backs off) and waits for any in-progress save to finish before starting, then reports when the save completes.

## [Search Session Output] - 2026-08-22

### Added

- **Search Session Output** command: full-text search across the scrollback of every pane in every tmux session — commands you ran and the output they printed. Results are grouped by session (one entry per distinct line, newest first) with the surrounding lines shown in the detail pane; `⏎` switches to the matching session and window, `⌘T` / `⇧⌘T` open it in a new terminal tab/window, `⇧⌘C` copies the line, `⌘R` reloads the scrollback.

## [Open sessions in a new terminal tab or window] - 2026-08-04

### Added

- **Open in New Tab** (`⌘T`) and **Open in New Window** (`⇧⌘T`) actions that attach the selected session in a brand-new tab/window of your default terminal — no need for an already-attached tmux client. Supported per terminal: iTerm2 and Ghostty ≥ 1.3 (tab + window via AppleScript), WezTerm (tab + window via `wezterm cli`), kitty (tab with remote control enabled, window always), Terminal.app and Alacritty (window only). Unsupported combinations show a hint to use Switch instead.
- **Create and Open in New Tab/Window** secondary action in Create New Session.
- **Project bootstrap in Create New Session**: an optional *Create New Folder* mode that creates `<default directory>/<name>` for the session (with a *Create New Folder by Default* preference), an optional *Startup Command* typed into the fresh session (prefilled from the new *New Session Startup Command* preference), and a session-name argument so `Create New Session myproject` from root search prefills the form. An *Open in Terminal After Create* preference makes opening the new session in a tab/window the default submit action.
- Session list now shows window count, an attached indicator, and last activity time.
- **Kill Multiple Sessions** (`⇧⌘X`): a checklist view where `⏎` toggles a session, `⇧⏎` selects the whole range since the last toggle, with Select All / Select All Numeric / Deselect All actions, and `⌘⏎` kills the selection. Plus **Kill All Numeric Sessions** (`⌥⇧⌘X`) to clean up throwaway sessions like `34`, `35`, ... in one go. Both ask for confirmation, as does Delete This Session now.

### Fixed

- Session names, directories, and window names are now shell-quoted, so names with spaces or special characters work correctly, and tmux targets use exact matching (`=name`) to avoid prefix-match accidents.

- Created a new Component to handle both renaming windows and sessions
- Added a new command to rename windows, with shortcut `⌥⌘R`
- Updated all shortcuts to use the `⌥⌘` modifier, to align with how other extensions are using shortcuts

## [v0.0.9] - 2025-01-10

### Fixed

- Create session in iCloud Directory

## [v0.0.8] - 2025-01-08

### Added

- Configure default directory to start new session in
- Optional: select directory when creating new session

## [v0.0.7] - 2025-01-02

### Updated

- Changed Keyboard shortcuts for **Delete This Window**, **Delete This Session** to Raycast standardised ⌃X (from ⌘D)

## [v0.0.6] - 2025-01-02

### Added

- Support Ghostty Terminal 👻

## [v0.0.5] - 2024-04-14

### Updated

- In manage tmux windows, support filter by both window name and session name.
- Better UI in manage tmux windows. Use accessories to show session name on the right side of list item.
- Audit fix some package vulnerabilities.

## [v0.0.4] - 2024-01-19

### Fixed

- `Change Default Terminal` will be launched automatically when there isn't one selected.

## [v0.0.3] - 2023-09-05

### Fixed

- Change the filtering of the terminal app to use bundle ID, in order to support systems in other languages.

## [v0.0.2] - 2021-06-20

### Added

- Support WezTerm Terminal 🖥️

## [v0.0.1] - 2021-05-12

### Added

- Allow Switching between windows 🔄

### Fixed

- Fix code structure to be more readable 📝
- Refactor utils folder

## [Initial Version] - 2023-04-26
