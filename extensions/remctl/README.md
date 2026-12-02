# RemCTL for Raycast

Apple Reminders in Raycast, with everything RemCTL can do: sections, synced tags, subtasks, smart lists, list groups, templates, urgent reminders, and a Raycast AI that can use all of it.

## Setup

This extension works through [RemCTL](https://github.com/viticci/remctl), a free and open-source app for Apple Reminders on the Mac. Install it first:

1. Download `RemCTL-arm64.dmg` from [RemCTL's latest release](https://github.com/viticci/remctl/releases/latest).
2. Open it and double-click **Install RemCTL**. The installer asks for your Mac password once, then walks you through Reminders access.

RemCTL 2.8 or later is required, on macOS 14 or later with iCloud Reminders turned on. On an Intel Mac, [build RemCTL from source](https://github.com/viticci/remctl#install).

If RemCTL is missing or not ready, the extension says what to do next instead of showing an error.

## Commands

| Command | What it does |
| --- | --- |
| Today, Upcoming, Flagged | Reminders by date or state. The search bar's dropdown switches to any view, list, or smart list. |
| Search Reminders | Every reminder, filtered as you type by title, notes, list, section, tags, and links. |
| My Lists | Your lists with their Reminders badges and counts, list groups, and smart lists. Create, edit, pin, export, save as a template, and manage sections. |
| Add Reminder | A form with every field RemCTL supports. It keeps a draft if you leave. |
| Quick Add Reminder | Add from root search: `Call Anna #home !! @Family`, with a due date such as `tomorrow 9:00`. |
| Reminders Menu Bar | Today's count in the menu bar. Click a reminder to complete it; ⌥-click to open it in Reminders. |
| Recently Deleted Reminders | Reminders' Recently Deleted, with restore to a list of your choice, subtasks included. |
| Reminder Templates | Save a list as a template and create new lists from it. |
| Import Reminders | Add reminders in bulk from a JSON file, with a dry run to check it first. |
| Remind Me About This Tab | Save the browser's current tab as a reminder with a rich link. Needs the Raycast browser extension. |
| Add Selected Text as Reminder | Turn selected text in any app into a reminder. |
| RemCTL Status | RemCTL's health report and your Reminders totals. |

In any list of reminders: ↵ completes, ⌘E edits, ⌘I shows details, ⌘⇧D schedules, ⌘⇧P sets priority, ⌘⇧F flags, ⌘⇧M moves to another list, ⌘⌥↑/↓ reorders, ⌘⌥→/← indents and outdents, and ⌃X deletes.

## Raycast AI

Type `@remctl` in AI Chat, or open **Ask RemCTL**. The AI has a tool for each RemCTL capability (27 in all) and asks before every change. Choose Always Allow for a tool you trust. Typing `@` in the chat composer also attaches a reminder or a list.

Try:

- `@remctl what's due today?`
- `@remctl move everything overdue to tomorrow morning`
- `@remctl make a packing list for a weekend in Rome, with a section for each day`

A bundled **Daily Review** skill walks through overdue, today, and flagged reminders.

## Preferences

- **Default List**: where Quick Add and the capture commands put new reminders.
- **Reminders Features**: turn off to keep the extension's forms and actions to Apple's public Reminders features, without sections, synced tags, subtasks, or list appearance. Raycast AI tools can still use them.
- **RemCTL Path** and **Python**: only needed if RemCTL isn't installed in its usual place (`~/bin/remctl`).

## Privacy

The extension talks only to RemCTL on your Mac, and RemCTL talks only to Reminders. The one exception is addresses: when you add a location reminder, or ask Raycast AI to check an address, RemCTL sends that address to Apple's geocoding service to find its coordinates. When you use Raycast AI, your prompt and the reminders the AI reads go to the model you picked in Raycast, as with any AI extension.

## Build it yourself

The extension is open source and lives in the [RemCTL repository](https://github.com/viticci/remctl/tree/main/raycast). [Install the Raycast extension from source](https://github.com/viticci/remctl/blob/main/docs/raycast.md) explains how to build and install it by hand.
