# Daily Todos

A Raycast extension for a daily todo list. Anything you don't mark done rolls over to the next day, and every todo can have comments.

## Commands

- **Daily Todos**: today's list, with a History view in the dropdown.
- **Add Todo**: add a todo, with an optional comment, straight from the Raycast search bar.

## Shortcuts in the list

| Action                    | macOS | Windows |
| ------------------------- | ----- | ------- |
| Mark done or not done     | Enter | Enter   |
| Add comment               | Cmd+M | Ctrl+M  |
| Show or hide all comments | Cmd+I | Ctrl+I  |

New, edit and delete use Raycast's standard shortcuts, shown in the action panel. You can also type a new todo in the search bar and press Enter when nothing matches.

## How rollover works

Each todo remembers the day it was added. Open todos always show under today, and older ones get a tag such as `2d` for how many days they have been carried. Nothing needs to run at midnight. Completed todos stay on the day you finished them.

Todos are stored locally by Raycast. Uninstalling the extension can remove them.
