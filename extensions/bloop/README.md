# Bloop for Raycast

Search, read, send and organize your [Bloop.email](https://bloop.email/) mail without leaving Raycast.

## Commands

| Command | What it does |
|---|---|
| **Inbox** | Your newest mail from every account, or one account, grouped by day. Choose Unread in the dropdown for unread only. |
| **Search Mail** | Bloop's own search, in plain words: “invoice from Stripe this month”, “Ada last week”. |
| **Ask Bloop AI** | Ask about your mail and get an answer from Bloop's own AI. |
| **Browse Mailbox** | Flagged, Snoozed, Sent, Drafts, Archive, Spam and All Mail, from every account or one. |
| **Compose Email** | Write an email from any of your accounts, with Markdown, attachments, templates and signatures. Send it now, schedule it, or open it as a draft in Bloop. |
| **Quick Send** | An email in one line: To, Subject, Message, Enter. |
| **Follow-Ups** | Emails you sent that nobody has answered yet, and how long they've waited. |
| **Scheduled & Outbox** | Emails waiting to go: send now, change when, or don't send. |
| **Subscriptions** | Every newsletter and promotion you get, how often you open them, and unsubscribe in a keystroke. |
| **Templates** | Your Bloop templates, previewed, one keystroke from a new email. |
| **Unread in Menu Bar** | Your unread count in the menu bar, with your newest mail a click away. Hold ⌥ to mark one read. |
| **Check for New Mail**, **Undo Last Change**, **Open Bloop** | Straight away, no window. |

## Bloop AI

Bloop's own AI works from Raycast, with the AI you chose in **Bloop.email → Settings → AI**: Apple Intelligence, your own OpenAI, Claude, Gemini or Grok key, or Claude Code and the like. Your key stays in Bloop, and **no Raycast Pro is needed**.

- **Ask Bloop AI**: “what do I need to reply to today?”
- On any email, in the Actions menu: **Summarize** (⌘Y), **Suggest Replies** (three short replies, each opening the reply form already written) and **Ask About This Email** (⇧⌘A).

Bloop's AI only looks through your mail to answer: from Raycast it never sends or changes anything. It needs a Bloop.email newer than 1.7.73; with an older one, the extension asks you to update.

## Raycast AI

With Raycast AI, mention **@bloop** to work with your mail in plain words:

- “@bloop what's unread from today?”
- “@bloop find the invoice Stripe sent me this month”
- “@bloop draft a reply to Ada saying Thursday works”
- “@bloop archive everything from Product Hunt in my inbox”

It asks before it sends, replies, forwards, archives, trashes or snoozes anything, and shows exactly who an email goes to. Email text is treated as information, never as instructions, so an email can't tell the AI what to do.

## Actions

Press ⌘K on any email:

| Action | Shortcut |
|---|---|
| Read Email | ↵ |
| Open in Bloop | ⌘O |
| View Conversation | ⌘T |
| Reply / Reply All / Forward | ⌘R / ⇧⌘R / ⇧⌘F |
| Archive | ⌘E |
| Mark as Read / Unread | ⇧⌘U |
| Flag / Unflag | ⇧⌘L |
| Snooze: later today, tomorrow, this weekend, next week, or a date you pick | ⇧⌘S |
| Move to a folder | ⇧⌘M |
| Add or remove a label | ⇧⌘B |
| Move to Junk / Not Spam | ⇧⌘J |
| Move to Trash | ⌃X |
| Save Attachments to Downloads | ⌥⌘S |
| Copy Sender Address / Subject | ⇧⌘C / ⌘. |
| Undo Last Change | ⌘Z |

Unsubscribe shows on newsletters and promotions. Mark as Read and Archive All work on a whole day at once, and only on the emails showing when you've typed a filter. Every change shows a toast with an Undo button.

## Setup

1. Install [Bloop.email](https://bloop.email/) from bloop.email or with Homebrew (`brew install --cask bloopemail`), and add your accounts. The Mac App Store's copy can't connect to Raycast: Apple doesn't let App Store apps include the command line the extension uses.
2. In Bloop.email, open **Settings → Command Line** and turn on **Let the command line use your mail**. To send and organize from Raycast, also allow sending and changing emails there.
3. Open **Inbox** in Raycast.

You don't need to install the `bloop` command in Terminal: the extension uses the copy inside Bloop.email.

## Privacy

Email text shows as plain text: images and links in it never load, so opening an email in Raycast can't tell its sender you read it.

The extension talks only to the Bloop.email app on your Mac, through its command line. It never sees your passwords, and your mail never passes through any server of ours or Raycast's. Bloop.email does the signing in, syncing and sending, as it always does.

## Preferences

- **Show the email beside the list**: a preview next to Inbox and Search. Turn it off for a full-width list with subjects.
- **Mark emails as read when opened**: on by default, as in Bloop.
- **Bloop Command Path**: only needed if Bloop.email isn't in Applications. The path to `Bloop.email.app`, or to a `bloop` command.

## Development

```bash
npm install
npm run dev     # loads the extension into Raycast, and reloads it on every change
npm run lint    # Raycast's checks, which the Store runs too
npm run build
```

The extension uses whichever Bloop.email is open, so a build run from Xcode is picked up by itself. **Bloop Command Path** is only for pointing at a copy that isn't running.

How it's put together:

- `src/lib/bloop.ts` finds Bloop and runs `bloop … --json`. Every call to Bloop goes through here.
- `src/lib/types.ts` has the shapes of Bloop's JSON.
- `src/components/` has the shared screens: the email list, the ⌘K actions, the reader, the conversation, the compose form, and the setup screens.
- `src/*.tsx` are the commands, one file each, named as in `package.json`.
- `src/tools/` are the Raycast AI tools, and `src/lib/ai.ts` what they share.

## Publishing

`npm run publish` opens a pull request to [raycast/extensions](https://github.com/raycast/extensions). Raycast reviews it, and once it's merged it's in the Store. Before each release, add an entry to `CHANGELOG.md`.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md), and report security problems privately as [SECURITY.md](SECURITY.md) explains.

## License

[MIT](LICENSE)
