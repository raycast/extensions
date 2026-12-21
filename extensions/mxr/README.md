# mxr for Raycast

Search your mail, read a conversation or reply without leaving Raycast. [mxr](https://mxr.sh/) syncs Gmail, Outlook and IMAP on your Mac or on a paired remote host. Raycast connects to the local daemon or to the host selected by `mxr connect`.

![Two failed builds in Inbox with one GitHub message open beside the results](media/search.jpg)

## Set up mxr on your Mac

If you already use mxr, open the Mac app or start the daemon with `mxr daemon`. Then run **Inbox** in Raycast.

If you’re new to mxr, [download the Mac app](https://mxr.sh/guides/desktop-app/) or install the CLI with Homebrew.

```sh
brew install planetaryescape/mxr/mxr
```

[Connect an account](https://mxr.sh/getting-started/quick-start/#2-add-your-account) in mxr. Run `mxr status` to check the sync. The extension uses the local HTTP bridge, which mxr enables by default. You do not need to sign in again in Raycast.

## Use a remote mxr host

If another computer runs your canonical mxr daemon behind private HTTPS, pair your Mac with `mxr connect` instead of running a second daemon locally:

```sh
mxr connect https://mail-host.example-tailnet.ts.net:8443 --name "My Mac" --confirm --format json
```

Approve the pairing on the host, then repeat the `mxr connect` command to save the selection in `client-connection.json`. Raycast reads that saved connection automatically and sends your paired credential over HTTPS. You do not need a local daemon or separate URL preferences in Raycast.

Default pairings are read-only (`mail_read`): Inbox, search, thread reading, modes and widgets work without write access. Add `--allow-triage`, `--allow-send` or `--allow-ai` when pairing if you want Sync Now, Copy Latest Code refresh, triage actions, replies or writing help from Raycast. Start `mxr serve` with `--public-origin` on the host if you also want **Open in mxr** to open the hosted web app. If you switch connections with `mxr connect` while a command is open, close and reopen the command so data stays in one workspace. See the [remote mailbox guide](https://mxr.sh/guides/remote-mailbox/) for full host setup.

## Try it with sample mail

You can try the extension without connecting an account. If you already have a demo, check `mxr demo status` first. Changing the message count resets the demo.

1. Run `mxr demo --messages 2000 --no-tui` in Terminal.
2. In Raycast’s extension settings, note the current **mxr Data Directory**. Run `mxr demo status` and set the preference to the folder on the `data` line.
3. Open **Inbox** in Raycast. Search for `from:notifications@github.com subject:failed`.
4. Press **⌘D** to read beside the results. Use the arrow keys to switch between the two failed builds.

While the demo runs, the CLI uses sample mail. Raycast uses the folder you picked. When you finish, run `mxr demo stop` and restore the previous folder. If the field was blank, clear it.

## Add a widget to Root Search

In Raycast 2.16 or later, run **Manage Widgets** and click a widget below **Add Widgets**. Click **Done**, then open Raycast with an empty search bar.

| Widget | What you see | What a click does |
| --- | --- | --- |
| Mail Overview | Counts for Your Turn, tasks due soon and messages in the latest digest | Opens Messages, Todos or Notices for that count |
| Your Turn | Up to three conversations from Now, each with a message time | Selects the conversation in Now |
| Due Soon | When to act on the first three tasks in Now | Selects the task in Now |

All three widgets read mail across your accounts from the selected local or remote mxr daemon. Selecting a row leaves unread mail unread and tasks open.

To refresh a widget, select it, press **⌘K** and choose **Refresh**. If the card says **Mail unavailable**, start mxr, check the data folder and choose **Retry**.

Raycast saves the last card to disk. **Your Turn** hides names and **Due Soon** hides task titles by default. If you want those details on the card, use **Configure Widget** in the widget’s action menu.

![All three widgets in Raycast with names and task titles enabled for sample mail](media/widgets.jpg)

## Opening Raycast syncs your mail

When you open Raycast, mxr starts a sync. You do not need a widget or a command for this. mxr checks for the extension every five minutes, so wait that long after you first install it. mxr checks once a second whether the Raycast window is open, and it starts one sync at most every ten seconds. macOS asks for no extra permission.

## Pick a command

![Now shows who needs a reply, what is due and which updates need a look](media/now.jpg)

| Command | Use it to |
| --- | --- |
| Now | See who’s waiting for a reply and what’s due. |
| Inbox | Search across mail, open a thread or reply. |
| Messages | Work through conversations with people. |
| Todos | Find tasks in your mail and mark them complete. |
| Notices | Review alerts, delivery updates and automated mail. |
| Newsletters | Read newsletters or save them for later. |
| Records | Find receipts, bookings and documents. |
| Copy Latest Code | Copy the latest valid sign-in code to the clipboard. |
| Sync Now | Fetch new mail for all enabled accounts. |

Press **⌘K** for actions on the selected item. **⌘D** opens the reading pane in Inbox, Messages, Notices and Newsletters. The pane leaves unread mail unread.

![The Inbox actions menu in Raycast](media/actions.jpg)

## Write a reply

![A sample reply on the left with recipients, subject and the original message on the right](media/reply.png)

Press **⌘R** to reply or **⌘⇧R** to reply to everyone. Write on the left. Check the addresses, subject and original message on the right. Resize the window for a longer reply. Use **⌘B** for bold and **⌘I** for italic.

Press **Esc** to keep writing in the Raycast form. **⌘⇧E** opens the side-by-side editor again. In the form, press **⌘D** to preview the reply. Press **⌘D** again to edit.

Press **⌘↩** in either editor to check and send the reply. To start in the form every time, set **Reply Editor** to **Raycast Form** in the extension preferences.

## Where the data goes

The extension connects to the local mxr daemon or to the remote host saved in `client-connection.json` by `mxr connect`. It reads connection details from `~/Library/Application Support/mxr` (or `MXR_CONFIG_DIR`) unless you choose another data folder. When a remote connection is saved, the extension uses a local bridge only if that local daemon matches the saved workspace and recovery generation. It remembers which reading panes you opened. The commands keep mail and sign-in codes out of Raycast’s persistent cache. Copy Latest Code uses Raycast’s concealed clipboard option.

If a command cannot connect, start mxr, check the data folder or inspect the saved connection with `mxr connect --status`. See the [Raycast guide](https://mxr.sh/guides/raycast/) for shortcuts, replies and settings.
