# Eidos MD for Raycast

Open your [Eidos](https://eidosmd.com) projects in Eidos MD and search inside one, from Raycast, on macOS and Windows.

- **Open Project** lists the projects this computer knows: the ones Eidos MD opened lately, the ones in your projects folder (Documents/Eidos unless you chose another), and the folders you add in **Project Folders**, beside the Eidos workspaces the app knows. Pinned ones come first, then the projects starred in Eidos MD, the workspaces, and the rest; the menu beside the search bar shows all, only projects, or only workspaces. Enter opens one in Eidos MD; ⌘↵ searches a project. A workspace is found by the names of its projects too. Each row wears the project's or workspace's own look, as Eidos MD's Launcher draws it.
- **Pin** keeps a project or workspace at the top, and **Move up** and **Move Down** order the pins. Pinned projects also come first in **Search Project**'s menu. Pins are kept in Raycast; nothing of Eidos MD's changes.
- **Project Folders** keeps the folders that hold your projects, as Raycast keeps its Script Folders: add one or several, remove one, each searched two levels down.
- **Search Project** finds a blueprint, a top-level doc, a draft, or a task by its id, its title, or a property as you type, and finds the words inside the blueprints once you pause. Enter opens it in Eidos MD at its own page.

Turn off **Recent Projects** in the preferences to list only your Project Folders and projects folder, and no workspaces, for screenshots or sharing your screen.

Give either command, or a project's quicklink, a hotkey in Raycast's settings to reach it in one chord.

## What it needs

Eidos MD 0.22 or later. The extension reads each project through the `eidos` command: the one on your PATH, or the one inside Eidos MD when there is none. It writes nothing to a project, nor to Eidos MD's own files.

## How it reads your projects

The known projects come from the machine's project registry, `projects.json`, which Eidos MD and the `eidos` CLI share (an app from before the registry falls back to its `state.json` recent list), in `~/Library/Application Support/eidosmd/` on macOS and `%APPDATA%\eidosmd\` on Windows, and the projects folder from `projects_folder` in the `preferences.yaml` beside it. The workspaces come from `workspaces.json` in the same folder, each read from its own `.eidos-workspace` file, which is what Eidos MD is handed to open one. A project's name and look come from its `.eidos/plugins/eidosmd/settings.yaml` (`product` and `icons.project`), with its image beside it; a workspace's look is `look` in its file. A result opens in the app by an `eidosmd://open?project=<folder>&to=<page>` link.
