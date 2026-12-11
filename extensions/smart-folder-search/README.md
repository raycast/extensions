# Smart Folder Search

Search the files inside your Finder smart folders without opening Finder. Type a smart folder's name, press Enter, and Raycast lists every file it finds, newest first.

![Smart folders listed in Raycast](media/smart-folders.png)

## Commands

### Search Smart Folders

Lists the smart folders saved in `~/Library/Saved Searches`. Each one shows a short summary of what it finds, such as `.numbers, .xls, .xlsx` or `Tagged Clients`, or your own description.

- Press **Enter** to see the files a smart folder finds. Files are sorted by last opened, then last modified, and load 100 at a time as you scroll.
- Type to search file names across all of the results.
- Type a folder name after the command, for example `Search Smart Folders numbers`, to jump straight to its files.

![Files found by a smart folder](media/smart-folder-items.png)

## Actions

On a file: **Open**, **Show in Finder**, **Quick Look** (⌘Y), **Open With** (⌘O), **Copy File** (⌘⇧C), **Copy Path** (⌘⇧.) and **Refresh Results** (⌘R).

On a smart folder:

| Action | Shortcut |
| --- | --- |
| Show Items | ↵ |
| Open in Finder | ⌘↵ |
| Edit Smart Folder | ⌘E |
| New Smart Folder | ⌘N |
| Copy Query | |
| Delete Smart Folder | ⌃X |

![Smart folder actions](media/actions.png)

## Create and Edit Smart Folders

The form saves a real Finder smart folder, so it also appears in Finder's sidebar and **Go** menu.

- **Name** renames the smart folder in Finder too.
- **Description** replaces the automatic summary in Raycast. It is stored in Raycast only.
- **Find** matches file extensions, names, text, tags, or a raw Spotlight query. Separate several values with commas; a file matches any of them.
- **Search** covers this Mac, your home folder, or folders you pick.

Smart folders built from more than one kind of rule open as a raw Spotlight query, so nothing is lost when you edit them. Deleting a smart folder moves it to the Trash and never touches the files it finds.

![Editing a smart folder](media/edit-smart-folder.png)

## Requirements

- macOS with Spotlight indexing turned on for the folders you search.
- Smart folders saved in the default location, `~/Library/Saved Searches`.

## Development

```sh
npm install
npm run dev
```

`npm run dev` installs the extension in Raycast, where it stays after you stop the command. `npm run build` and `npm run lint` run the same checks as the Raycast Store.
