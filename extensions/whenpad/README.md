# WhenPad for Raycast

Add tasks in your own words, see what’s coming up and decide what can wait. The extension works offline with [WhenPad for Mac](https://whenpad.app). Local use is free and requires no account. Sync across devices requires [WhenPad Pro](https://whenpad.app/pro), an optional paid plan.

## Connect your Mac

1. [Download WhenPad](https://whenpad.app/updates/mac/WhenPad.dmg), drag it to Applications and open it once. You need WhenPad 1.0.18 or later on an Apple silicon Mac running macOS 15 or later.
2. In WhenPad, open **Settings → Privacy → Raycast** and choose **Enable and copy key**.
3. Open **Quick Capture** in Raycast and paste the key into **WhenPad Access Key** within one minute. Keep the key private.
4. Try “Water the ferns tomorrow”. Check that the horizon says **Automatic · Tomorrow**, then press ⌘Return to save.

If you previously installed WhenPad from a ZIP, remove the old extension in Raycast Settings to avoid duplicate commands.

## Commands

| Command | How to use it |
| --- | --- |
| Quick Capture | Type a date or select a horizon. Automatic follows your wording and defaults to Today. A manual choice overrides the date. Saving opens Today and Echoes. |
| Show Today and Echoes | Today appears first, followed by upcoming tasks called Echoes. Press Return to finish an eligible task in Today. On an Echo, Return opens it and ⌘Return brings it to Today. Use the top-right menu to focus on one list, including Purgatory. |
| Search Tasks | Type a word from a title or note to find open tasks across all lists, including Purgatory. Return opens a result in WhenPad. ⌘Return completes an eligible task. |

Founders Club feedback opens in WhenPad and can’t be completed from Raycast.

In either list, press **⌘N** to add a task, **⌘R** to refresh or **⌘O** to open a task in WhenPad. Results are limited to 100 matches. Narrow your search to see more.

## Punt or move

Choose **Punt or Move** from the Actions menu (⌘K) or press ⌘⇧P on an active task. Moving to a later horizon counts as a punt. Moving earlier keeps your punt count.

- **Punt limit** means the next punt or missed deadline sends the task to Purgatory. Raycast asks for confirmation before that punt.
- **Probation** means you can reschedule a rescued task, but missing its deadline returns it to Purgatory.

If Raycast can’t confirm a save, check your pad before trying again. The extension never retries a write automatically.

## Privacy and access

The extension verifies the signed Mac app before sending your key. Anyone with the key on this Mac can search, add, move, punt and complete tasks. Raycast sees matching titles and task IDs. WhenPad searches notes locally without returning their text, so a search can reveal whether a word appears in a note.

Tasks save on your Mac. If WhenPad is closed, open it again to sync with other devices. Signing out of sync keeps local access. To disconnect Raycast, choose **Revoke access** in WhenPad’s Privacy settings. Choose **Replace and copy key** to invalidate an existing key and reconnect. Pair again after first linking a pad to sync or switching accounts.

[Learn more about privacy in WhenPad](https://whenpad.app/privacy#raycast)
