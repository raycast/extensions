# Signal CLI

Read, send and react to Signal messages from Raycast. The extension runs [signal-cli](https://github.com/AsamK/signal-cli)
as a linked device of your Signal account, like Signal Desktop. It only runs signal-cli when it needs it, so nothing stays
running in the background.

This is an unofficial extension. It is not affiliated with or endorsed by Signal Messenger or the Signal Technology Foundation.

## Requirements

- macOS with [Homebrew](https://brew.sh)
- signal-cli. **Set up Signal** installs it with Homebrew if it's missing.
- Signal on your phone, to link this Mac

## Setup

1. Open **Set up Signal**. It checks signal-cli, then shows a QR code.
2. On your phone, open Signal → Settings → Linked devices → **Link new device** and scan the code.
3. Enable **Unread Messages in Menu Bar**. It fetches new messages once a minute.

Contacts and groups arrive from your phone within the first few syncs. Only messages that arrive after linking show up.
Older history stays on your phone.

## Commands

| Command | What it does |
| --- | --- |
| **Conversations** | Chats on the left, transcript on the right. The search bar is the message input. |
| **Show Unread Messages** | All unread messages, grouped by chat. Type to reply to the selected one. |
| **Send Message** | Message any contact or group, with the files selected in Finder attached. |
| **Unread Messages in Menu Bar** | The unread count in the menu bar. Its once-a-minute run fetches new messages. |
| **Open in Signal Desktop** | Opens a 1:1 chat in Signal Desktop. |
| **Set up Signal** | Checks signal-cli and links this Mac. |
| **Manage Account** | Linked devices; rename, relink or unlink this Mac; signal-cli updates; sync status. |

### Shortcuts

| Key | Conversations | Show Unread Messages |
| --- | --- | --- |
| ⏎ | Send | Reply with a quote (empty: mark read) |
| ⌘⏎ | Reply to their last message | Open the conversation |
| ⌥⏎ | | Reply without a quote |
| ⌘R | Reply to a chosen message | |
| ⌘E | React | React |
| ⌘U / ⌘D / ⌘⇧D | Older / newer / latest messages | |
| ⌘F | Search chats | |
| ⌘⇧N | Multi-line message or attachments | |

## Preferences

Set them in Raycast Settings → Extensions → Signal CLI.

| Preference | Default | |
| --- | --- | --- |
| Mark chats read when opened | on | After a chat has been selected for 1.5 s. |
| Send read receipts | on | Off: chats are marked read here only, not for senders or your phone. |
| Download attachments | on | Off: files are listed by name only. |
| Keep messages | forever | Older messages are deleted from this Mac. Your phone keeps them. |
| Hide menu bar icon when nothing is unread | off | Messages are still fetched. |

## Limits

- **Delay.** New messages take up to a minute to arrive, or up to 20 s while a Signal view is open. Each send or reaction takes a few seconds.
- **Groups and hidden numbers** can't be opened in Signal Desktop; Signal Desktop only comes to the front.
- **Not supported:** stories, calls, typing indicators, polls, payments. View-once media shows as a placeholder.
- **Linked devices:** at most 5 per account. A device that stays offline for about 30 days is unlinked.
- **This Mac can't remove itself** from your account. After *Link Again* or *Unlink*, remove the old entry on your phone.
- **Only what you type is sent.** There is no scheduling, automation or bulk messaging.

## Data and privacy

Nothing leaves your Mac except signal-cli's own traffic with Signal's servers. The extension has no analytics and no other network access.

| What | Where |
| --- | --- |
| Account keys (**unencrypted**, so keep FileVault on) | `~/.local/share/signal-cli` |
| Messages received since linking | `signal.db` in the extension's Raycast support folder |
| Config | `~/.config/raycast-signal/config.json` |

- **Not downloaded:** avatars and stickers. Attachments aren't downloaded either if you turn that preference off.
- **Disappearing messages** are deleted when their timer runs out.
- **Keep signal-cli up to date.** Signal rejects outdated clients after a few months. **Manage Account** can upgrade it.
- **To remove everything:** run *Manage Account → Unlink This Mac*, remove the device on your phone, then uninstall the extension.

## Development

```sh
npm install && npm run dev
npm test                 # unit tests (a fake signal-cli stands in for the real one)
npm run test:coverage    # the same, failing below the coverage thresholds CI uses
npx tsc --noEmit && npm run lint
npx ray build -e dist -o /tmp/signal-build   # plain `ray build` replaces the dev install
SIGNAL_CLI=/opt/homebrew/bin/signal-cli npm run test:contract   # checks the real signal-cli; never touches your account
npm run demo:on          # made-up chats for screenshots (development builds only); demo:off to go back
```

- `src/signal/` holds the Signal logic: signal-cli calls, the SQLite store, setup and the demo data. It doesn't use
  Raycast, so the tests run it against a fake signal-cli in `test/fixtures/`.
- CI (`.forgejo/workflows/test.yml`) runs on Node 24 and 26. A separate job downloads the latest signal-cli release and
  checks its commands, flags, JSON-RPC methods and JSON schemas against what the extension expects.
