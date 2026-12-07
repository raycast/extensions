# Bear Changelog

## [Fix Create Note dropping Markdown] - {PR_MERGE_DATE}

- Create Note now URL-encodes the title, tags and text, so text containing `#` or `&` (like Markdown headings) is no longer cut off: [#25317](https://github.com/raycast/extensions/issues/25317), [#29114](https://github.com/raycast/extensions/issues/29114)
- The Create Note AI tool encodes the same way, and no longer sends `tags=undefined` when no tags are given
- Create Note no longer requires text, so you can create a note with just a title: [#29114](https://github.com/raycast/extensions/issues/29114)

## [Show Bear 2 images in note previews] - 2026-11-18

- Images embedded in Bear 2 notes now show in the Search Notes detail and the note preview, instead of failing to load: [#33454](https://github.com/raycast/extensions/issues/33454)
- An image whose file is missing shows a short placeholder instead of a broken image

## [Fix non-Latin search] - 2026-10-12

- Search is now case-insensitive for non-Latin text such as Cyrillic: [#32214](https://github.com/raycast/extensions/issues/32214)

## [✨ AI Enhancements] - 2025-02-21

- Add AI Tool to "Create Note"
- Add AI Tool to "Search Notes"
- chore: update deps

## [Fixes] - 2024-07-03

- Tags don't appear in dropdown if all associated notes are either trashed or archived: [#13297](https://github.com/raycast/extensions/issues/13297)

## [Connect note pinning form value to API call] - 2024-06-08
- When creating a new note, checking the option to "pin to top" is now taken into account within the API call
- When hovering over the preference for "Pin note in notes list", the description is now accurate to the purpose
- Fixes issue where a note's title, body and tags would show as URL encoded

## [Menu Bar Command and Improvements] - 2024-06-04

- Added a menu bar command to easily open notes.
- Improved notes sorting so pinned notes appear at the top.
- Updated the Bear icon.

## [Create new note configurations and new search feature] - 2023-07-09

- When creating a new note, you can choose default options that you don't have to pick in the form. Options are: opening the note in the main window, in a new window, or don't open it at all.
- When searching notes, now if the query didn't match any note, you can create a new note with the query as the title.

## [Adding tag's filter in search notes] - 2023-05-23

- Adding tag's filter in search notes command
- Changing `cmd+p` from preview to filter notes to `cmd+shift+p` to be consistent with Raycast's conventions

## [Add support for Bear 2] - 2023-04-01

- Add support for Bear 2
- Add _Search Query_ argument to _Search Notes_ command
- Fixed a bug where the _Copy Unique Identifier_ action copied `note.id` instead of the note id

## [Fix crash] - 2022-11-29

- Fix a crash that occurred when a note's text is `null`.

## [Note preview in list view] - 2022-11-24

- Show a preview of the note's content and metadata in the note list view.
- Add a checkbox to the extension preferences for toggling the note preview.

## [Store page improvements and minor internal updates] - 2022-10-03

- Add screenshots
- Add missing contributors
- Update outdated dependencies

## [Make opening notes in edit mode optional] - 2022-10-01

- Add a checkbox to enable or disable "edit mode" when opening notes in Bear. Edit mode places the cursor at the end of the note, which is sometimes desirable, and sometimes not. Previously, notes would always be opened in edit mode. Now, you can disable that behavior by unchecking the checkbox.

## [Close Bear extension after completing some tasks] - 2022-02-22

- Return to the root Raycast view after completing the following tasks:
  - Create Note
  - Add Text
  - Web Capture
  - Grab Note Url

## [Change trash and archive shortcuts] - 2021-11-09

- Change Move to Archive shortcut to <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>x</kbd>
- Change Move to Trash shortcut to <kbd>Ctrl</kbd> + <kbd>x</kbd>

## [Add more actions] - 2021-11-02

- Open in standalone Bear window with <kbd>Cmd</kbd> + <kbd>Return</kbd>
- Move note to archive with <kbd>Cmd</kbd> + <kbd>Shift</kbd> + <kbd>Backspace</kbd>
- Move note to trash with <kbd>Cmd</kbd> + <kbd>Shift</kbd> + <kbd>Backspace</kbd>
- Preview note in Raycast with <kbd>Cmd</kbd> + <kbd>P</kbd>
  - Embedded images and files will be converted to `file://path/to/file.txt` links to the locally stored files and open in Finder when clicked. Do **not change** the files, only view/copy them
- Show notes linked from the selected note and backlinks to the selected note with <kbd>Cmd</kbd> + <kbd>L</kbd>
- Copy note text as markdown with <kbd>Cmd</kbd> + <kbd>C</kbd>
  - Embedded files will be converted to `file://path/to/file.txt` links to the locally stored files and open in Finder when clicked. Do **not change** the files, only view/copy them
  - Embedded images will be converted to markdown images embeds `![](~/path/to/image.png)` which point to the image file locally on your file system
- Copy note text as HTML with <kbd>Cmd</kbd> + <kbd>Shift</kbd> + <kbd>C</kbd>
  - Converted with [commonmark.js](https://github.com/commonmark/commonmark.js/), which is not fully compatible with Bear markdown compatibility mode/polar. But Bear will switch to commonmark when they ship their [new editor](https://bear.app/panda/) in Bear
  - Embedded files will be converted to `file://path/to/file.txt` links to the locally stored files and open in Finder when clicked. Do **not change** the files, only view/copy them
  - Embedded images will be converted to markdown images embeds `![](~/path/to/image.png)` which point to the image file locally on your file system

## [Support encrypted notes] - 2021-10-30

- Add support for searching the titles of encrypted notes

## [Initial release] - 2021-10-24

- Initial version of the Bear extension.
