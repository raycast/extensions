# BaoCode Projects

Find and reopen saved local and SSH projects in the [BaoCode](https://baocode.dev/) IDE. This is a community extension, not an official BaoCode integration.

## Requirements

- Install and launch BaoCode for macOS. To reopen SSH projects, use **BaoCode 2.0.13 or later**.
- Open a project in BaoCode first so it appears in the saved project list. Raycast does not discover new SSH hosts or browse remote files.

## Usage

1. Run **Search Projects** (BaoCode) in Raycast.
2. Search by project alias, folder name, SSH host, or path. The command lists pinned projects first, then recent projects, then other saved projects.
3. Press Return to open the project. Open the action panel to copy its location, reveal a local folder in Finder, or refresh the list.

If the list is empty, open a project in BaoCode and use **Refresh Projects**. If Raycast cannot find a custom BaoCode data directory, set **BaoCode Data Directory** in the extension settings to the directory containing `state/state.json`.

## Privacy

Project discovery reads local BaoCode state only and does not send project data to a web service. The extension hands off SSH requests to BaoCode through a private temporary file. BaoCode handles SSH connections and authentication; the extension does not read SSH credentials, run a shell, or require a `code` command.
