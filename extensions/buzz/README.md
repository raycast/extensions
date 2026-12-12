# Buzz

![Raycast](https://img.shields.io/badge/Raycast-black?logo=raycast&style=flat)
![React](https://img.shields.io/badge/React-black?logo=react&style=flat)
![TypeScript](https://img.shields.io/badge/TypeScript-black?logo=typescript&style=flat)

Use [Buzz](https://buzz.xyz/), the self-hostable workspace for people and agents, from Raycast. Keep your unread messages, mentions, and conversations in widgets at the top of the window, find the message someone tagged you in, search and send messages, and set your status.

![Root Search with two Buzz widgets, Recent Mentions and Unread Messages, above the extension's commands](./media/buzz-1.png)

The extension talks straight to your Buzz relay, the server your workspace runs on, so there is no command-line tool to install. You only need the Buzz desktop app for `Open in Buzz`.

## Install

Get it from the [Raycast Store](https://www.raycast.com/caasols/buzz), then enter your relay URL and private key under [Preferences](#preferences).

## Features

- Four widgets for Root Search: unread messages, mentions, direct messages, and one channel you choose
- Unread counts for channels and direct messages, based on what you have read in Buzz
- Your latest 100 mentions, searchable by person, channel, or words
- Every channel on your relay, with its recent messages and reply counts
- Full-text search across the channels you can access
- Messages to a channel, an existing conversation, or any person or agent you find by name
- Status presets with an emoji and a duration, such as Lunch for one hour
- Links that open a channel or message in the Buzz app

## Commands

| Command                  | Description                                                               |
| ------------------------ | ------------------------------------------------------------------------- |
| `Browse Unread Messages` | Channels and conversations with unread messages, and how many mention you |
| `Search Mentions`        | The latest 100 messages that tag you, whether you have read them or not   |
| `Search Channels`        | Every channel on your relay. Open one in Buzz or read its recent messages |
| `Search Messages`        | Full-text search across the channels you can access                       |
| `Send Message`           | Write to a channel, a conversation, or a person or agent                  |
| `Set Status`             | See your status, set one from a preset, or write your own                 |

Select an item and press `Enter` for its main action, or `Cmd K` to see all of them:

| Action                 | Where                                   | What it does                                 |
| ---------------------- | --------------------------------------- | -------------------------------------------- |
| `Open in Buzz`         | Channels, conversations, and messages   | Opens it in the Buzz app                     |
| `Show Messages`        | Browse Unread Messages, Search Channels | Lists the latest messages inside Raycast     |
| `Show in Channel Feed` | Search Channels                         | Makes it the channel the widget follows      |
| `React (Like)`         | Show Messages                           | Adds a like to the message                   |
| `Copy Link`            | Messages                                | Copies a link that opens the message in Buzz |
| `Copy Message`         | Messages                                | Copies the text                              |
| `Refresh`              | Browse Unread Messages, Search Mentions | Loads the list again (`Cmd R`)               |

### Browse Unread Messages

![Browse Unread Messages: three direct messages and a channel, with how many messages are unread in each](./media/buzz-2.png)

The command only reads. To mark a message as read, open its channel in Buzz.

Counts follow the same rules as the Buzz app:

- Thread replies count only in threads you are part of or follow.
- Muted channels show only what is meant for you.
- Anything older than 30 days counts as read.

Buzz keeps a few read marks only on the device that made them, so a mention you glanced at without opening its channel can still be counted here.

### Search Mentions

![Search Mentions: messages that tag you, with who sent each one and where](./media/buzz-3.png)

Use it when you remember who tagged you but not where. Type any mix of a name, a channel, and words from the message, in any order. Capitals and accents don't matter.

Archived channels and direct messages are included. Replies that don't tag you are left out, and so are workflow messages that only name you as their owner. If you have more than 100 mentions, the list says so, and `Search Messages` can find the older ones by their words.

### Search Channels

`Show Messages` lists the conversations in a channel, newest first, and loads older ones as you scroll. Thread replies are counted on the message they belong to, as in Buzz.

### Set Status

![Set Status: the current status above a list of presets](./media/buzz-4.png)

A status can clear itself after 1 hour, after 8 hours, at the end of today or this week, or at a time you choose. The end time is stored with the status, so Raycast doesn't have to be running.

Each preset remembers its own duration and doesn't clear until you give it one. A custom status ends today unless you change it.

| Action              | Shortcut      | What it does                         |
| ------------------- | ------------- | ------------------------------------ |
| `Set This Status`   | `Enter`       | Sets the selected preset             |
| `Set Custom Status` | `Cmd N`       | Sets a status you write yourself     |
| `Create Preset`     | `Cmd Shift N` | Adds a preset to the list            |
| `Edit Preset`       | `Cmd E`       | Changes its text, emoji, or duration |
| `Clear Status`      | `Ctrl X`      | Removes your current status          |
| `Delete Preset`     | `Ctrl X`      | Deletes the selected preset          |

## Widgets

Widgets are cards at the top of Root Search, the window Raycast opens with. Run Raycast's `Manage Widgets` command to add them.

![Root Search with two more widgets: Recent Direct Messages, and Channel Feed following one channel](./media/buzz-5.png)

| Widget                   | What it shows                                                 | `Enter` on the card          |
| ------------------------ | ------------------------------------------------------------- | ---------------------------- |
| `Unread Messages`        | Unread and mention counts, direct messages and mentions first | Opens Browse Unread Messages |
| `Recent Mentions`        | Who tagged you, what they said, and how long ago              | Opens Search Mentions        |
| `Recent Direct Messages` | Your latest conversations, with the last message in each      | Opens Send Message           |
| `Channel Feed`           | The latest messages in one channel, with their reply counts   | Opens the channel in Buzz    |

Click a row, or press `Cmd 1` to `Cmd 9`, to open it in Buzz. If only one row is showing, `Enter` opens that row instead. A card holds up to 12 rows, and a wider one shows more of them at once.

To choose what `Channel Feed` shows, press `Enter` on the empty card and pick a channel from the list. `Change Channel` in its `Cmd K` menu, or `Show in Channel Feed` in Search Channels, changes it later.

To reply from Raycast, use `Write Message`. It is in the `Cmd K` menu of `Channel Feed` and of each conversation in `Recent Direct Messages`.

In `Unread Messages`, the number beside a name is how many messages you haven't read:

| You see | It means                                                                              |
| ------- | ------------------------------------------------------------------------------------- |
| `5`     | Five unread messages                                                                  |
| `@ 2`   | Two messages mention you. With no number after it, those are all your unread messages |
| `5+`    | At least five, because there were more messages than the widget could read            |
| `~5`    | Five or fewer, because some of your read marks didn't load                            |
| A dot   | Nothing new, but you marked it as unread in Buzz                                      |

Cards load again each time Raycast shows them, and every 10 minutes while it is hidden. If one can't reach your relay, it says why, and `Enter` tries again.

## Preferences

Both preferences are required. If one is missing or malformed, every command and widget tells you and links to the preferences screen.

| Preference    | Value                                                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `Relay URL`   | Your relay's address, such as `https://relay.example.com`. A `wss://` address works too                                     |
| `Private Key` | The Nostr secret key of your Buzz account, as `nsec1...` or 64 hexadecimal characters. The same value as `BUZZ_PRIVATE_KEY` |

## Privacy and limits

Your private key stays on your Mac. Raycast stores it as a password preference, and the extension uses it to sign each request (NIP-98) and to decrypt your read positions. The relay receives signatures, never the key, and error messages never include your key or the contents of a request.

The extension has no telemetry and contacts no host other than your relay.

Widgets show names and message text in Root Search, and Raycast keeps the last version of each card on your Mac.

- Direct messages are private but not end-to-end encrypted. Your relay controls who can read them, and the relay itself can read their content. This is how Buzz works, with or without this extension.
- `Browse Unread Messages` needs a relay that can report read positions. On an older one it shows an error instead of guessing.
- Lists cover up to 20,000 channel and conversation records. When there are more, or an older relay can't return them all, the list is marked "May be incomplete".
- Archived channels and conversations you closed in Buzz are left out of the channel and conversation lists.
- Online presence and live updates are not available, because the relay offers them only over an authenticated WebSocket (NIP-42) and this extension uses HTTP.

## Contributing

Report bugs and suggest improvements in [GitHub issues](https://github.com/caasols/raycast-buzz/issues). Pull requests are welcome. For a larger change, please open an issue first so we can agree on the approach.

If you find the extension useful, star the [GitHub repository](https://github.com/caasols/raycast-buzz) or share it with a colleague who uses Buzz.

## License

Released under the [MIT License](./LICENSE).
