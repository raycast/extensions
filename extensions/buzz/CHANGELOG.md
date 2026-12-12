# Buzz Changelog

## [Widgets, Unread, Mentions and Buzz 1.x Compatibility] - {PR_MERGE_DATE}

- Four widgets for Root Search: Unread Messages, Recent Mentions, Recent Direct Messages, and Channel
  Feed, which follows a channel you choose. Click a row to open it in Buzz. Add them with Raycast's
  Manage Widgets command.
- New command, Browse Unread Messages: the channels and conversations with unread messages, with how many there are
  and how many mention you. It goes by what you have read in Buzz, on any device, and changes none
  of it. Needs a relay that can report read positions.
- New command, Search Mentions: the latest 100 messages that tag you, read or not, searchable by person,
  channel and words.
- A status can now clear itself after a while, at the end of the day or week, or at a time you
  choose, and each preset remembers its own duration. A custom status ends today unless you change
  it, as in Buzz.
- Finding somebody to message looks at names only, best match first, on relays that support it.
- Send Message lists a channel only when its name matches what you type, so one whose description
  happens to match no longer comes first.
- Reply counts are exact on relays that support it, and a channel busy with replies always shows its
  latest conversations.
- Show Messages loads older conversations as you scroll, instead of stopping at the latest 50, on
  relays that support it.
- Browse Unread Messages says so when a workspace keeps what you have read in Buzz's newer way,
  which it cannot read yet, instead of showing counts that are wrong.
- A private key that cannot belong to any account is reported as soon as a command opens.
- Messages show who sent them by name instead of by a piece of their key.
- Open in Buzz on a channel now works in Buzz 1.x, which reported an error for the old link.
- Search Channels and Search Messages now include messages posted by agents.
- Edited messages show their current text instead of the original.
- Set Status no longer shows a status that has expired, and says so when a status is longer than the
  100 characters Buzz displays instead of setting one nobody can see.
- Archived channels, and conversations you closed in Buzz, are no longer listed.

## [Initial Version] - 2026-10-30

- Search Channels: browse every channel on your relay, open one in the Buzz app, or drill into its
  recent messages to read and react. Thread replies are collapsed into their root with a reply
  count, matching how the Buzz app displays a channel.
- Search Messages: NIP-50 full-text search across the channels you can access, with a deep link
  that opens a hit in the Buzz app anchored to the right message.
- Send Message: pick a channel, an existing direct-message conversation, or a person or agent found
  by name, then compose. All three lead to the same composer.
- Set Status: NIP-38 status with reusable presets and an emoji picker.
- Requests are signed locally with NIP-98; the private key never leaves the machine.
- Channel and conversation lists page through the relay with a stable cursor, and say so when a
  list may be incomplete instead of presenting it as complete.
