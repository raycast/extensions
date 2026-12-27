# WhenPad for Raycast

Capture, review, punt, move and complete tasks inside Raycast. WhenPad for Mac supplies the local parser, database, rollover rules and sync queue. No WhenPad account is needed for a local pad.

## Get started

[Download WhenPad for Mac](https://whenpad.app/updates/mac/WhenPad.dmg) and drag it into Applications. You need WhenPad 1.0.18 or later on an Apple silicon Mac running macOS 15 or later. Open the app once to create your local pad.

If you installed this extension from the Raycast Store, go straight to pairing below. If you already use the source download, remove that development copy in Raycast Settings before installing the Store version to avoid duplicate commands.

## Connect this Mac

1. Open WhenPad in Applications at least once. The extension checks the code signature, application identity, team and protocol marker before sending the access key.
2. In WhenPad, open **Settings → Privacy → Raycast → Enable and copy key**. Anyone with this key on this Mac can use the local commands. Paste it only in the WhenPad extension’s password preference. The clipboard item is local, marked concealed and transient, and cleared after a minute if WhenPad is still running and the clipboard is unchanged.
3. Open Quick Capture in Raycast and paste the key into **WhenPad Access Key**. Try “Water the ferns tomorrow” and press ⌘Return.
4. Choose **Replace and copy key** to rotate it or **Revoke access** to stop future requests. Reconnect after first linking the pad to a sync account or switching accounts or servers. Revocation cannot erase results already displayed.

## Commands

| Command | Behavior |
| --- | --- |
| Quick Capture | Type “Water ferns tomorrow” to see **Automatic · Tomorrow** and the preview “Water ferns”. With no date, Automatic uses Today. A manual horizon replaces the parsed date. Choose Automatic to follow the text again. ⌘Return saves and Esc discards the draft. |
| Show Today and Echoes | See Today followed by upcoming tasks grouped by horizon. Filter by title or note, or use the top-right menu to view any single horizon or Purgatory. Return completes a Today or single-list task. On an Echo, Return opens it and ⌘Return moves it to Today. |
| Search Tasks | Search titles and notes across all open horizons, including Purgatory. Return opens the result in WhenPad. ⌘Return completes it. A blank search returns nothing. |

Press **⌘P** on an active task in either list to **Punt or Move**. You can also open Actions with ⌘K and choose **Punt or Move**. A later horizon counts as a punt. On probation you can reschedule, but a missed deadline sends the task back to Purgatory. Moving earlier keeps the current count. Raycast asks for confirmation before a punt sends a task to Purgatory.

From either list use ⌘N to add, ⌘R to refresh or ⌘O to open a task in WhenPad. Saving opens **Show Today and Echoes** with a fresh list, even when you started from Search. If you already started typing another task while saving, the new draft stays open. Esc returns to the previous view. Opening a Purgatory result takes you to the Purgatory list. Founders Club feedback opens its dedicated flow in WhenPad and cannot be completed from Raycast.

**Punt limit** means the next punt or missed deadline sends the task to Purgatory. **Probation** means a missed deadline sends a rescued task back to Purgatory. Hover over either warning for the rule.

Results are limited to the first 100 matches. Refine the query to narrow the list. While results refresh, the previous rows stay visible with actions disabled. Completed tasks disappear on refresh. A stale selection cannot move or complete a changed or already completed task. To reopen a task you just completed, choose **Open in WhenPad** on the confirmation and find it in **Completed Today**.

## Local data and permissions

The extension calls the signed Mac executable with a fixed `--raycast` argument. Each process reads one bounded JSON request on stdin and writes one JSON response to stdout before exiting. This path skips the GUI, global shortcuts, updater, sign-in and network setup. No socket, shell, direct database access from Raycast or extra sandbox entitlements are needed.

Raycast sees text entered there, the access key, the parsed preview and matching task titles, IDs, revision identifiers, horizons, warnings and note indicators. Search matches notes in WhenPad. A person with the key can infer words in notes by searching for them. No note bodies, account details or sync tokens are returned. Input history and drafts are disabled on the capture form. The extension does not log or cache tasks. Before opening an item link, the extension rechecks the signature and targets the same app in Applications. The link includes only the task ID.

The Mac app stores a SHA-256 verifier of the random key as local pad metadata. Signing out of sync keeps the local pad and its Raycast access. To disconnect Raycast, revoke its key in Settings. A paired command opens an existing pad only. Writes recheck access inside the SQLite transaction and use the existing WhenPadStore methods. If WhenPad is closed, changes stay on this Mac until the app runs and syncs. The extension never calls MCP or changes account, sharing or Pro permissions. An interrupted save may already have committed. Check the pad before retrying. There is no automatic write retry.

## Install from source

For the [direct download](https://whenpad.app/raycast), unzip the folder somewhere permanent. With Node.js 22.22.2 or later and npm, run `npm ci --ignore-scripts && npm run dev` in the folder. After Quick Capture appears, press Control-C. The commands stay installed. Repeat with the new files to update. Store installs update automatically.

Run `npm test` to build the commands and run synthetic tests with a mock Raycast host and Mac app. The tests never open your pad.
