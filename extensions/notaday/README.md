# Notaday

Manage your Notaday workspace directly from Raycast.

This extension helps you find open entries, create new tasks or routines, and maintain the Spaces, tags, and channels you use to organize your work.

## Commands

- **Search Entries**: Browse and search open Notaday tasks and routines, across all Spaces or filtered to one. Open an entry to edit its title, description, type, due date, duration, repeat interval, Space, assignee, channel, and tags.
- **Create Entry**: Add a new task or routine with an optional description, due date, duration, repeat interval, Space, assignee, channel, and tags.
- **Manage Spaces**: Create, rename, and recolor Spaces, invite people by email or link, see members and open invites, remove members, leave, or delete a Space.
- **Manage Tags**: Create, edit, archive, and delete tags, in your personal space or in a Space.
- **Manage Channels**: Create, edit, archive, and delete channels, in your personal space or in a Space.

## Setup

The extension requires a Notaday API token.

1. Open the extension preferences in Raycast.
2. Paste your Notaday API token into the **API Token** preference.
3. Run one of the Notaday commands.

If the token is missing or rejected by the API, the extension will show an error state with an action to reopen the preferences.

## Notes

- Only open entries are shown in **Search Entries**.
- Journal entries are not editable from the search command.
- Channels, tags, and the assignee belong to one Space. Moving an entry to another Space clears them so you can pick new ones.
- Creating a Space requires Notaday Pro. Joining one does not.
- Changes are sent to the Notaday API using your configured bearer token.
