# Nohead for Raycast

Your [Nohead](https://nohead.io) projects in Raycast: find, edit and publish records, and paste or upload assets without opening a browser.

![A collection's records in Raycast, with the selected one's fields beside them](metadata/nohead-1.png)

## Commands

With several projects, **Records** and **Assets** start on a list of them, grouped by organization, on the one you opened last; with one, they open it.

**Records** shows the project's collections. ↵ opens a collection's latest records, with a search of their own, a calendar marking those scheduled to publish or unpublish; typing searches the records of every collection. ↵ shows a record: its rich text to read, and every field beside it, lists, related records and assets as tags with their thumbnails. There ↵ opens it in Nohead's editor, as ⌘↵ does in the list. Copy a record's ID, JSON or link, publish or unpublish it now or, with ⌥⌘S, at a set time, or delete it (Nohead keeps deleted records for 30 days, and the toast offers Restore).

For a quick change without the editor, ⌘E edits a record in a form, and ⌘N creates one: rich text as Markdown, related records and assets picked from the newest 100. Save, or save and publish in one go. A record changed by someone else since you opened the form isn't overwritten. ⇧⌘N creates one in Nohead's editor instead.

**Assets** shows the project's images and files as a grid, filtered by kind. ↵ shows an asset larger, with its details, where ↵ copies its URL and ⌘↵ pastes it, as ⌘↵ does in the grid. Paste or copy an asset's URL, its Markdown, or a resized image URL; edit its alt text, or delete it. ⌘U uploads to the project.

**Upload Asset** uploads the files selected in Finder on a Mac, or a file you copied, to the project you used last, or another you choose.

Quicklinks make what you use most a command of its own: a collection's records ("Bookmarks"), a new record of it in Nohead ("New Record in Bookmarks"), or a project's assets ("Website Assets").

## Raycast AI

Mention **@nohead** in Raycast AI to ask about your projects, or have it make changes for you: "what's in the FAQ about shipping?", "add a post about our new studio", "publish the timber post on Monday at 9". It reads collections, records and assets on its own, and asks you to confirm each record it creates, changes, publishes, unpublishes, schedules or deletes, showing the changes first. Attach an image to the chat and it can upload it to the project's assets, after you confirm that too, then use it in a record. It publishes only when you ask it to, and a record changed by someone else since it read it isn't overwritten.

## Signing in

The first command you run opens Nohead in your browser, where you choose the projects Raycast may use and whether it may change records and assets. Without changes allowed, or where your role in an organization only lets you read, Raycast hides the record forms, publishing, deleting and editing alt text, and Upload Asset says how to allow it. Raycast keeps the sign-in; **Sign out of Nohead** in the actions ends it, as does logging out in the extension's settings.

You need a Nohead account: [sign up at nohead.io](https://nohead.io).

## Development

```bash
npm install
npm run dev        # loads the extension into Raycast, reloading on changes
npm test           # unit tests (Vitest)
npm run lint && npm run typecheck && npm run build
```

To try it against a local Nohead, start it with the local API's URL, `NOHEAD_API_URL=http://localhost:3000 npm run dev`; its web app is expected on port 5173, and its sign-in is kept apart from Nohead's. Only development builds read it.

Releases go to the Raycast Store with `npm run publish`, which opens a pull request in [raycast/extensions](https://github.com/raycast/extensions). Changes made there by others come back with `npx @raycast/api@latest pull-contributions`.

## License

MIT
