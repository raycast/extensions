# Console

Run shell commands in Raycast, watch their output live, and come back to them later. Nothing needs to be set up: commands run in your own zsh or bash, with your `PATH`, aliases and functions.

## Run commands

Type a command and press `↵`. The output appears next to the list while the command runs.

- `cd` is remembered, so the next command runs in the folder where the last one ended.
- Commands go on when you close Raycast. Open the command again to see how they are doing, or press `⌃C` to stop one.
- Press `⌘↵` to run a command in the background and get a notification when it ends.
- `↵` on an old command puts it in the search bar, so you can check or change it before you run it.
- `clear` hides the finished runs.

Commands that are easy to regret, such as `rm -rf` or `git reset --hard`, ask for confirmation first. This catches common slips. It does not make unknown commands safe.

## Choose a folder

Pick a folder from the menu next to the search bar, type a path such as `~/Documents/`, or press `⌘⇧G` to browse. `⌘⇧F` uses the folder that is selected in Finder.

## Read the output

Press `⌘L` to browse the output line by line. You can search it, and show only errors, warnings or successes.

## Save commands

Press `⌘.` to save a command. Names in braces are asked for when it runs, for example `git checkout {branch}`.

## Good to know

- Programs that need a real terminal, such as `vim`, `top` or a password prompt from `sudo`, do not work here. Use **Open Folder in Terminal** for those.
- Suggestions come from your shell history file. They stay on your Mac, and you can turn them off in the preferences.
- Output is kept on your Mac for the last 100 runs. Use **Clear Finished Runs** to delete it.
- **Explain with AI** sends the command and the end of its output to Raycast AI. This only happens when you choose it.
