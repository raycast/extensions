# Atuin

Search your [Atuin](https://atuin.sh) shell history from Raycast.

## Search Shell History

Type to search; results use the search mode from your Atuin config (`search_mode`, fuzzy by default) and come newest first.

- **Enter** pastes the command into the frontmost app, such as your terminal. Choose Copy to Clipboard instead in the preferences.
- **⌘⇧Enter** pastes `cd <folder> && <command>`, to run it again where it ran before.
- **⌘F** shows only the commands run in the selected command's folder; press it again to search all folders.
- The dropdown filters by exit status: all, succeeded or failed.
- **⌘I** shows details: the full command, folder, exit status, duration and host.
- With sync set up, commands from your other machines are tagged with their host, **⌘M** shows only this Mac's, and **⌘⌥S** syncs now.

## Shell Stats

Your history over the last day, week, month, year or all time: commands run, unique commands, failure rate, busiest day and hour, top commands, most failing commands and busiest folders. Commands are counted by tool and subcommand, so `git push` and `git status` count separately. Press Enter on a command or folder to search its history.

When Atuin is logged in to a sync server, Stats also shows who you sync as and when the last sync was.

History imported from a shell history file (`atuin import`) has no folder, exit status or duration; commands you run after setting up Atuin do.

## Setup

Install Atuin (`brew install atuin`) and add it to your shell, for example `eval "$(atuin init zsh)"` in `~/.zshrc`. The extension looks for `atuin` in Homebrew, `~/.atuin/bin` and Cargo locations; set **Atuin Path** in the preferences if yours is elsewhere.

The extension only reads your history, with `atuin search` and `atuin status`. It never edits or deletes anything; the only command that changes anything is **Sync Now**, which runs `atuin sync`.
