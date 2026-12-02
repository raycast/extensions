# FocusTask Changelog

## [Fix selected list on create] - {PR_MERGE_DATE}

- Honor the List picker when creating a task (the form stored `listId` but submitted `checklistId`, so every task landed in the default list)

## [Detail View + Enhancements + Modernize] - 2026-10-18

- `add`: `Detail` view in "search"
- `show`: `isLoading` indicator proprly in "search"
- `fix`: failed task creation would show `Success` instead of `Failure`
- `modernize`: extension uses latest Raycast config
- `chore`: remove `node-fetch`, `heroicons`

## [Initial release] - 2022-09-21

- Menubar app that shows all current tasks
- Search+create command
