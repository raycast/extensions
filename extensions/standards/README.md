# Standards

[Standards](https://standards.new) is a business workspace — CRM, documents, drive, email and AI agents in one app, with a data model each team shapes itself. This extension controls it from Raycast.

Create Page types a single field straight into the search bar; an artifact asks for a brief and opens an AI conversation.

## Setup

1. In Standards, open **Connect your AI** and create an API key (`stndrds_...`).
2. Paste it in the extension preferences. The API URL (`https://api.standards.new/v1`) and App URL (`https://app.standards.new`) are prefilled; change them for a dedicated instance.

## Commands

| Command | What it does |
|---|---|
| Ask Standards AI | Type a question, press Enter: a conversation is created and opened in Standards. |
| Create Page | Pick an object (type or select), fill in its name, and the new page opens in Standards. |
| Search Records | Objects are listed first: `↵` opens the object's page, `⇥` searches only its records (`esc` goes back). On a record, `↵` opens, `⌘I` asks the AI about the record, `⌘⇧↵` asks the AI with your query, `⌘⇧C` copies the link, `⌘⇧I` copies the ID. |
| Browse Meetings | Upcoming and past meetings with invitees and a transcript indicator. |
| Open Mail / Open Drive / Open Standards | Open the matching page in Standards. |

The API key is stored by Raycast in its encrypted preferences and only sent to the API URL you configure.

## Credits

Icons are [MynaUI](https://mynaui.com/icons) (MIT licence) and, where it has none, [Lucide](https://lucide.dev) (ISC licence), drawn in the Standards colours. Both licences are in `assets/icons/`.
