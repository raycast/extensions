# GotEmail for Raycast

Search, read, file and write your mail in [GotEmail](https://gotemail.net) from Raycast.

The extension speaks to GotEmail's command line, `gotemail`, which is the app itself:
nothing leaves your Mac. Reads come from the mail GotEmail keeps on this Mac; sending,
moving and deleting wait for you in GotEmail.

## Before you start

1. Install GotEmail 1.7.0 or later.
2. In GotEmail → Settings → MCP, turn on "Let AI apps use your mail", and choose the
   accounts Raycast may see.
3. Install the command line there (Command Line → Install), or with Homebrew:
   `brew install --cask uaghazade1/tap/gotemail`.

## Commands

- **Search Mail**: words, `from:address`, `label:Name`; open, read, reply, archive, mark, star.
- **Unread Mail**: the unread mail of all your inboxes.
- **New Message**: a message from any of your accounts, shown to you in GotEmail before it goes.
- **Unread Mail in Menu Bar**: how much unread mail waits, and the newest.
