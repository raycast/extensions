# Command Hub

![Command Hub icon](media/extension-icon.png)

![macOS](https://img.shields.io/badge/platform-macOS-111111) ![Raycast](https://img.shields.io/badge/Raycast-extension-FF6363)

Command Hub is a local Raycast extension for macOS. Organize applications, Raycast commands, script commands, links, and files into your own sections, then find and open them from one place.

![Command Hub](media/01-command-hub.png)

## Screenshots

![Custom sections](media/02-custom-sections.png)

![Browse Catalog](media/03-browse-catalog.png)

![Manage Command Hub](media/04-manage-hub.png)

![Action panel](media/05-action-panel.png)

## What you can do

- Start with nine curated sections and customize their names, icons, and order.
- Save applications, Raycast commands, script commands, URLs, and files or folders.
- Search by title, description, section, aliases, keywords, app bundle ID, script name, or URL host.
- Star entries to find them in Favorites while keeping each item in its original section.
- Browse installed applications, extension commands, and script commands in Browse Catalog, then add entries to a section or Favorites.
- Edit, reorder, move, reveal, and remove entries from your sections.
- Import a validated JSON configuration from the clipboard or a pasted export. Export your configuration to the clipboard or reset it to the starter sections after confirmation.
- Manage sections and items from the separate **Manage Command Hub** command.

Empty sections remain in your configuration and can be managed, but are hidden from the main list and its section filter until they contain an item.

## Getting started

Install Command Hub from the Raycast Store, then open Raycast and search for **Open Command Hub**. On its first launch, the extension creates starter sections from entries it finds on your Mac. You can then organize them from the interface.

## Shortcuts and actions

- **Enter** opens the selected item.
- **⌘ E** edits an item.
- **⌘ N** adds an item to the current section.
- **⌘ ⇧ M** opens section management.
- **⌘ ⇧ I** opens Configuration for catalog browsing, import/export, refresh, diagnostics, and reset.
- **⌘ ⇧ C** copies the selected item's launch link.
- **⌘ ⌥ ↑/↓** moves an item or section up or down where those actions are available.
- **⌘ ⇧ F** reveals a supported application, file, script, or extension manifest in Finder.
- **⌘ S** adds or removes the selected item from Favorites.
- **⌃ X** deletes an item or section after confirmation.
- **Browse Catalog** is available from Configuration and has no keyboard shortcut.

The action panel also provides the available Open, Show in Finder, Copy Launch Link, Add to Section, Favorites, edit, move, reorder, and delete actions for each entry. Some actions depend on the entry type or whether its target is available.

## Discovery and availability

Applications are listed using Raycast's application discovery. Extension commands are read from installed extension manifests, and script command details are read from Raycast's default scripts directory. Discovery does not run scripts or modify manifests.

An installed extension manifest does not reveal whether a command is enabled in Raycast. A disabled command can appear in the catalog and may fail to launch. Use Configuration → Refresh Catalog after installing or removing apps, extensions, or scripts.

## Privacy

Command Hub stores its configuration in Raycast LocalStorage. It makes no network requests and has no telemetry. It does not read Raycast databases, credentials, tokens, clipboard history, or private settings. The clipboard is accessed only when you choose an import or export action.
