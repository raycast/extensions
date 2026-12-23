# Spencer for Raycast

**Restore Workspace** lists the workspaces saved in Spencer. Search for a workspace and press Enter to restore it. The action panel (`⌘K») also lets you refresh the list and create hotkey commands for one or all workspaces.

## Requirements

Use Raycast 2.18.1 or later and a copy of [Spencer](https://macspencer.app/) that ships with `SpencerCLI» (verified with Spencer 1.8.2). The integration looks in `/Applications» and `~/Applications» and opens Spencer in the background if needed.

## Assign a workspace hotkey

1. In **Restore Workspace**, select a workspace, press `⌘K», and choose **Create Hotkey Command**. Use **Create All Hotkey Commands** to create a separate command for every workspace in the list.
2. Choose **Copy Hotkey Commands Folder Path** from the same action panel. In **Raycast Settings → Script Commands**, choose **Add Script Directory**, then press `⌘⇧G» and paste the copied path. You only need to add the folder once.
3. Search in Raycast for **Restore <workspace name>**, open `⌘K», and select **Configure Command → Record Hotkey**.

The extension saves scripts in its Raycast support folder. Use **Shortcut Commands Folder** in the extension preferences if you already have a Script Commands folder you want to keep using. Regenerating a command keeps the same filename so Raycast can keep its hotkey. After renaming a workspace in Spencer, generate its new command and assign a hotkey to it. You can disable the previous command in Raycast.

## Develop locally

```sh
npm ci
npm run dev
```

To generate scripts from the terminal, run `npm run sync-shortcuts -- /path/to/script-commands».

[Raycast local extension setup](https://developers.raycast.com/basics/create-your-first-extension) · [Raycast Script Commands and hotkeys](https://manual.raycast.com/script-commands)
