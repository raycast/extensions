# Shipmail for Raycast

Read and answer your [Shipmail](https://shipmail.to) email, copy login codes and booking links, and
join your next meeting, from Raycast.

## Install

The extension is awaiting review by the Raycast Store and is not listed yet. Once it is: open
Raycast, search for "Store", search the store for "Shipmail" and press Install.

## Commands

| Command           | What it does                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Inbox             | "Needs You" (waiting for your reply or a due follow-up), then the rest of the Inbox. Filter by mailbox.                              |
| Search Email      | Searches every folder of your mailboxes as you type.                                                                                 |
| Compose Email     | A new email from one of your mailboxes' own addresses, with the selected text as the message and the selected Finder files attached. |
| Copy Login Code   | Copies the sign-in code from an email of the last 15 minutes. Prefers the sender matching your browser's front tab.                  |
| Login Codes       | Lists the sign-in codes of the last 15 minutes, to choose one when several senders sent one.                                         |
| Copy Booking Link | Copies (Enter) or opens (Cmd+Enter) a booking page or open booking link.                                                             |
| Join Next Meeting | Opens the video call of a meeting in progress or starting within 15 minutes, or shows the next one.                                  |

In a conversation: Reply, Mark Done, Set Follow-Up (tomorrow at 9:00, next Monday at 9:00 or a
date), Archive, Move to Trash, Mark Read or Unread, Open in Shipmail and Copy Sender. Archive, Move
to Trash and Mark Read act on all of the conversation's messages in the Inbox, read when you run
them; on a Search Email result row, on the matching ones in the Inbox. Once you open a
conversation, they act on all of its messages in the Inbox. They change one message at a time and
stop at the first failure, saying how many changed ("Archived 3 of 5 messages"). Reply answers the
newest message someone else sent, at one address (its first Reply-To address, else its From), and
never prefills one of the mailbox's own addresses. A message Shipmail has not filed in a
conversation yet opens on its own, with Copy Sender first, then Archive, Move to Trash and Mark
Read. A message with an HTML version shows text converted from it, with links and without images;
a message without one shows its plain text.
When a page of Inbox or Search results fails to load, a Load More row retries it. Compose Email
sends from a mailbox's own address, never an alias, because the API sends from the mailbox address.

## Sign-in

The first command opens Shipmail in your browser. Approve the connection, choose its organizations
and permissions, and Raycast keeps a token that renews itself. The extension asks only for what its
commands use: read mailboxes, read and update messages, send email, save drafts, read booking pages
and read calendars. "Sign out", in every command's action panel, revokes the refresh token and
removes the tokens and cached data from your Mac. The access token it already holds stays valid
until it expires, within an hour, and the connection stays in Shipmail until you revoke it under
Developer → Connections.

When the connection covers several organizations, the extension asks which one to use and remembers
the choice. "Change Organization" switches later.

Email subjects, senders and bodies stay in memory and are never written to disk; only the mailbox
and booking page lists are cached, and a 401 or 403 from Shipmail clears that cache. Login codes are
copied as concealed clipboard items and never written to logs or caches. Shipmail
never reports a code for a message in Junk or held for security review.

## Development

This folder is a standalone npm project, as the Raycast Store requires; it is not part of the
repository's bun workspaces.

```sh
npm ci
npm run dev      # loads the extension into Raycast
npm run lint     # ESLint, Prettier and manifest checks
npm run build
```

The pure logic (grouping, reply recipients, message bodies, sequential writes, login code matching,
send retries) has `*.spec.ts`
tests. Run them from the repository root with `bun test ./extensions/raycast/src`; the repository's
own test lanes only collect `*.test.ts`, and they do not install this folder's dependencies.

The icon is `apps/mobile/assets/source/app-icon.svg` (the Shipmail app icon) with rounded corners,
rendered to 512×512.

The sign-in uses Shipmail's first-party OAuth client `shipmail-raycast`. `SCOPE` in
`src/lib/config.ts` must stay equal to its scopes in `src/lib/oauth-first-party-clients.ts` at the
repository root.

The Store lists the extension under the Raycast organization `shipmail` (`owner`), published by
`jcoulaud` (`author`). `access: "public"` keeps it in the public Store; without it an organization's
extension is private to its members.
