# shell Changelog

## [Pin Commands] - {PR_MERGE_DATE}

- Pin frequently used commands above both histories and unpin them with the same action.

## [Fix external terminal for fallback command] - 2026-11-20

- Run the command in the chosen external terminal when Shell is used as a fallback command and `Use External Terminal` is on.
  Closes [#27319](https://github.com/raycast/extensions/issues/27319).

## [Improve README] - 2026-11-20

- Rewrite the README to explain what each command does.

## [Fix edit executed command] - 2026-02-16

Fix edit command that was not in recent section, but on shell history.
Closes [#25458](https://github.com/raycast/extensions/issues/25458#issuecomment-3902823145).

## [Edit executed command] - 2026-01-05

Add an option to edit an executed command in the input field to run it again faster.
Closes [#24012](https://github.com/raycast/extensions/issues/24012#issuecomment-3694486201).

## [Add Windows support] - 2025-12-12

Adds the options to run commands in `PowerShell`, `PowerShell 7` or `Command Prompt` on Windows.

## [✨ AI Enhancements] - 2025-02-21

## [Add Ghostty support] 2024-12-29

Adds the option to run commands in `Ghostty` terminal.

## [Add result indication] 2024-07-26

Fix partially [issue](https://github.com/raycast/extensions/issues/13496), displaying an indicator on command finishes, with success or failure.

## [Fix] 2024-07-18

Fix [issue](https://github.com/raycast/extensions/issues/13015) to avoid UI hanging on large data from `child_process`.

## [Fix] 2024-05-15

Fix an [issue](https://github.com/raycast/extensions/issues/12350) where commands aren't send to iTerm2.

## [Add alpha kitty support] 2024-05-05

This version adds the option to run commands in `kitty` terminal.
Checkout the preferences and select your favorite console application in the dropdown to get going.

## [Fix] 2024-04-28

Allow to run alias commands while running the shell command in raycast.

## [Fix] 2024-04-26

Fix an issue where iTerm opens two windows instead of one when iTerm was not already running.

## [Fixes] 2023-01-02

Fix an issue when the use Terminal/iTerm option is turned-on and command run with argument by moving execution logic to useEffect.

## [Add Warp Support] - 2022-11-18

This version adds the option to run commands in Warp.
Checkout the preferences and select your favorite console application in the dropdown to get going.

## [Update] - 2022-09-10

Open new iTerm tab if iTerm is running and chooses Execute in iTerm.app.

## [iTerm fixes] - 2022-06-30

fix an issue, where commands did not run, when iTerm was not open.

## [Initial Version] - 2022-06-21
