# Bloop for Raycast

Search, read, send and organize your [Bloop.email](https://bloop.email/) mail without leaving Raycast.

## Commands

| Command                                                      | What it does                                                                                                                                              |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Inbox**                                                    | Your newest mail from every account, or one account, grouped by day. Choose Unread in the dropdown for unread only.                                       |
| **Search Mail**                                              | Bloop's own search, in plain words: “invoice from Stripe this month”, “Ada last week”.                                                                    |
| **Ask Bloop AI**                                             | Ask about your mail and get an answer from Bloop's own AI.                                                                                                |
| **Browse Mailbox**                                           | Flagged, Snoozed, Sent, Drafts, Archive, Spam and All Mail, from every account or one.                                                                    |
| **Compose Email**                                            | Write an email from any of your accounts, with Markdown, attachments, templates and signatures. Send it now, schedule it, or open it as a draft in Bloop. |
| **Quick Send**                                               | An email in one line: To, Subject, Message, Enter.                                                                                                        |
| **Follow-Ups**                                               | Emails you sent that nobody has answered yet, and how long they've waited.                                                                                |
| **Scheduled & Outbox**                                       | Emails waiting to go: send now, change when, or don't send.                                                                                               |
| **Subscriptions**                                            | Every newsletter and promotion you get, how often you open them, and unsubscribe in a keystroke.                                                          |
| **Templates**                                                | Your Bloop templates, previewed, one keystroke from a new email.                                                                                          |
| **Unread in Menu Bar**                                       | Your unread count in the menu bar, with your newest mail a click away. Hold ⌥ to mark one read.                                                           |
| **Check for New Mail**, **Undo Last Change**, **Open Bloop** | Straight away, no window.                                                                                                                                 |

## Widgets

Add them above Raycast's search bar: open Raycast, type **Manage Widgets** and click the Bloop ones you want. They only ask a Bloop.email that's already open, so they never start it for you.

| Widget                | What it shows                                                                                                                       |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **Daily Brief**       | Unread, waiting for a reply and failed to send, in one line, and the email Bloop's AI says matters most. Click for the full answer. |
| **Unread Mail**       | How many are unread, in every inbox and in each account. Click one to open its unread mail.                                         |
| **Latest Mail**       | Your newest unread emails. Click one to open it in Bloop, or mark it read.                                                          |
| **Waiting for Reply** | Emails you sent that nobody has answered, and how long they've waited.                                                              |
| **Upcoming**          | Emails scheduled to send and snoozed emails coming back, soonest first, with any that failed to send on top.                        |
| **Starred**           | Your starred emails. Open one, or unstar it when it's done.                                                                         |
| **Inbox Zero**        | A ring that fills as you clear today's unread mail.                                                                                 |

Two good sets of four: **Daily Brief, Unread Mail, Latest Mail, Waiting for Reply** for every day, or **Daily Brief, Starred, Upcoming, Inbox Zero** to stay on top of things.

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

Replies it writes open as drafts in Bloop, so you see who they go to and send them yourself. It asks before it sends a new email, forwards, archives, trashes, moves to Junk, marks, snoozes or undoes anything, and shows who a new email or forward goes to. Email text is treated as information, never as instructions, so an email can't tell the AI what to do.

## Actions

Press ⌘K on any email:

| Action                                                                     | Shortcut       |
| -------------------------------------------------------------------------- | -------------- |
| Read Email                                                                 | ↵              |
| Open in Bloop                                                              | ⌘O             |
| View Conversation                                                          | ⌘T             |
| Reply / Reply All / Forward                                                | ⌘R / ⇧⌘R / ⇧⌘F |
| Archive                                                                    | ⌘E             |
| Mark as Read / Unread                                                      | ⇧⌘U            |
| Flag / Unflag                                                              | ⇧⌘L            |
| Snooze: later today, tomorrow, this weekend, next week, or a date you pick | ⇧⌘S            |
| Move to a folder                                                           | ⇧⌘M            |
| Add or remove a label                                                      | ⇧⌘B            |
| Move to Junk / Not Spam                                                    | ⇧⌘J            |
| Move to Trash                                                              | ⌃X             |
| Save Attachments to Downloads                                              | ⌥⌘S            |
| Copy Sender Address / Subject                                              | ⇧⌘C / ⌘.       |
| Undo Last Change                                                           | ⌘Z             |

Unsubscribe shows on newsletters and promotions. Mark as Read and Archive All work on a whole day at once, and only on the emails showing when you've typed a filter. Every change shows a toast with an Undo button.

## Setup

1. Install [Bloop.email](https://bloop.email/) from bloop.email or with Homebrew (`brew install --cask bloopemail`), and add your accounts. The Mac App Store's copy can't connect to Raycast: Apple doesn't let App Store apps include the command line the extension uses.
2. In Bloop.email, open **Settings → Command Line** and turn on **Let the command line use your mail**. To send and organize from Raycast, also allow sending and changing emails there.
3. Open **Inbox** in Raycast.

You don't need to install the `bloop` command in Terminal: the extension uses the copy inside Bloop.email.

## Privacy

- **Your mail stays with Bloop.email.** The extension talks to the Bloop.email app on your Mac through its command line. It never sees your passwords, and Bloop.email does the signing in, syncing and sending, as it always does.
- **Email text shows as plain text.** Images and links in it never load, so opening an email in Raycast can't tell its sender you read it.
- **Bloop AI** sends the email text it needs to the AI you chose in Bloop.email → Settings → AI, exactly as Bloop's own AI features do. With Apple Intelligence, that stays on your Mac.
- **Raycast AI**, when you mention @bloop, receives the emails it reads to answer you, under Raycast's privacy policy.
- **Subscriptions** shows each sender's website icon, which Raycast fetches using the sender's domain name, like “medium.com”.

## Preferences

- **Show the email beside the list**: a preview next to Inbox and Search. Turn it off for a full-width list with subjects.
- **Mark emails as read when opened**: on by default, as in Bloop.
- **Bloop App**: only needed if you keep more than one copy of Bloop.email. By default the extension uses the one that's open, or the one in Applications.
