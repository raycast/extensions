# Sesh Changelog

## [Windows support] - {PR_MERGE_DATE}

- Work on Windows with the Windows build of sesh and Rex, including sessions on Rex hosts such as WSL, then bring the Rex app to the front
- Use Ctrl+R to refresh and Ctrl+O to open an issue or pull request on Windows
- Connect to Window now also switches to the right window in Rex when windows in a session share a name

## [Rex and herdr support] - 2026-12-03

- Work with Rex, herdr, and the Herdr app as well as tmux, and no longer require tmux to be running first
- Set the terminal app and environment path once for the whole extension instead of in every command. Your terminal app resets to Terminal after updating, so set it again in the extension's settings
- Add a Connect to Worktree from Clipboard command that connects to the worktree for the issue or pull request link on your clipboard, creating it if it doesn't exist
- Show the issue or pull request number on worktree sessions, with an Open Issue or Pull Request action (⌘O)
- Refresh (⌘R) now skips the sesh cache, so newly visited directories show up right away

## [Search sessions and windows] - 2026-10-21

- Add a Search Sessions and Windows command that lists your sessions and every tmux window in one place, so typing a window name finds it alongside sessions
- Load windows in Connect to Window from the session list on sesh 2.32 and later, instead of one extra `sesh window list` call per session
- Ignore a second press of Enter while a session or window is still connecting

## [Connect to worktree from browser] - 2026-10-04

- Add a Connect to Worktree from Browser command that reads the GitHub issue or pull request from your active browser tab and connects to its worktree, creating it if it doesn't exist
- Show the custom icon (such as an emoji) set on a session or wildcard in your sesh config in place of the default source icon
- Show each tmux session's window names instead of a window count
- Remove the score from config, zoxide, and tmuxinator sessions
- Show session aliases from your sesh config, narrow to the aliased session when its alias is typed exactly, and connect automatically when `alias_auto_connect` is set
- Type `/` to list only aliased sessions, then type an alias to connect to it automatically
- Hide duplicate entries that point to the same directory as another session

## [Search and connect to windows] - 2026-09-23

- Add a Connect to Window command that lists every tmux window, grouped by session, and jumps straight to the one you pick, even when several windows share a name
- Add a Search Windows action (⌘↵) on tmux sessions that lists just that session's windows, and creates a new window when none has the name you typed

## [Helpful empty states] - 2026-09-22

- Show a dedicated empty state when the sesh CLI isn't installed, with a copyable Homebrew install command and a link to sesh on GitHub
- Show clear empty states when tmux isn't running, when the sesh CLI is too old, or when no sessions exist, instead of a failure toast over a blank list

## [Open instantly from cache] - 2026-09-19

- Open the session list instantly from cache while it refreshes in the background, instead of showing an empty list on every launch
- Add a Refresh Sessions action (⌘R) to reload the list on demand

## [Run CLI commands without a shell] - 2026-09-18

- Pass arguments to `sesh`, `tmux` and `open` directly instead of through a shell, so session names containing quotes, `$` or other special characters connect correctly, and terminal apps with spaces in their name open correctly
- Apply changes to the Environment Path preference immediately, without needing to reload the extension

## [Force LANG / LC_ALL to UTF-8 Locale] - 2026-06-26

- Force LANG and LC_ALL to UTF-8 to allow emoji and other multibyte names to be rendered correctly

## [Make PATH configurable] - 2025-10-09

- Add a user-setting for the PATH variable

## Improve list - 2025-09-25

- Add support for tmuxinator list items
- Flatten the results so the list is in the same results as what sesh responds with (which honors people's configuration of source ordering)

## [Add nix-darwin support] - 2024-12-04

- Add [nix-darwin](https://github.com/LnL7/nix-darwin) support by adding `/run/current-system/sw/bin/` to the PATH

## Add config source - 2024-03-28

- Add config section between tmux and zoxide in list items
- Combine to one sessions state object
- Switch icon getter logic to switch case
- Use session name for connecting instead of path
- Wrap connect command argument in quotes

## Visual improvements - 2024-02-22

- List sessions with `--json` flag for metadata
- Group sessions by tmux and zoxide
- Show icons to differentiate between tmux and zoxide sessions
- Show window count for tmux sessions
- Show score for zoxide results

## [Require tmux running] - 2024-01-31

- Add error message if tmux is not running

## [Initial Version] - 2024-01-23

- Add `Connect to Session` command
