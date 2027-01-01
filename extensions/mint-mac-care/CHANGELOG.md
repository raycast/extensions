# Mint Changelog

## [More space, nothing deleted] - {PR_MERGE_DATE}

- **AI Agents** shows what Claude Code, Codex, Cursor and your other AI tools keep on your Mac, worktrees included: what comes back with nothing deleted, what's safe to clean, and what's yours to decide.
- Press ↵ and watch the space come back. ⌘T lists the files, so you choose what goes.
- **AI on This Mac** puts it on Raycast's home screen: how much they keep, what they added this week, and what can come back.
- **Free Disk** lists what can come back by app and tool. Get back all of it, only Codex's, or only the parts of Codex you choose.
- **Get Back Space** now takes only what comes back with nothing deleted. To clean caches, use Free Disk, which asks first.
- **Mint Insights** is new: what is ready to come back with nothing deleted, what each AI tool added this week, and which idle apps hold your memory. Every row has its own button with the amount.
- **Organize a Folder** shows where your files go as soon as you change how it sorts them.

## [What Mint found, right away] - 2026-12-28

- Open Free Disk or Mac Status and what your last Scan found is already there, even when Mint is closed.
- AI Conversations opens with your conversations already listed.
- Mint comes up when you search for derived data, build cache and Cursor.
- Reliability improvements and bug fixes.

## [Easier to find] - 2026-12-21

- Mint comes up when you search for AI agents and Codex.

## [Nine commands, and Mac Status as a list] - 2026-12-20

- **Nine commands instead of 14**, so each one is a thing you came to do. Your hotkeys for the ones that stay keep working.
- **Mac Status** is now a list of what can come back: Optimizable and Safe to clean, idle apps, and each organized folder, each with its Auto Care on or off. ↵ opens it where you act on it; ⌘⇧A turns its Auto Care on or off.
- **Free Disk** works like Mint's Disk page: Optimizable, Safe to clean, Yours and Keep on the left, and the items of the one you pick on the right, each with its app's icon and its tick first. Everything in Safe to clean that can go now starts ticked, nothing in Yours. ↵ frees what you chose; Choose Items… (⌘T) lets you pick item by item; ⌘R scans again.
- **Get Back Space** gets space back from caches and duplicate copies in one step. Your files and apps stay.
- **Free Memory** lists every app, idle ones already chosen, so you pick exactly what quits.
- **Show Disk Growth** sorts what grew into Optimizable, Safe to clean, Yours and Keep, each with its line over 30 days; ⌘D opens it in Free Disk. @mint answers what grew the same way.
- **Uninstall App** sends an app that only your Mac password can remove, such as GarageBand, to Mint's own Uninstall page.
- **Mint History** shows what Mint can still put back, each with Put It Back, as Undo Mint Action did.
- **Auto Care** is set from Mac Status, beside the numbers it acts on.
- In **AI Conversations**, Optimize is now ⌘⇧M.
- **Empty Trash** and **File Handling** leave Raycast. Raycast has its own Empty Trash command, and the places Mint never touches are set in Mint's Settings.
- **Cleanup Rules** leaves Raycast. A rule you made with it stays in Mint and keeps working; `mint-cli rules list` shows it and `mint-cli rules remove --rule ID --confirm` removes it.
- Free Disk opens instantly with what you can get back.
- Uninstalling is faster, and an app you removed is one step from coming back.
- **No Mint yet?** Press ↵ to get it, with Homebrew or from your browser, and your command opens as soon as Mint is ready.
- Where a step needs Mint itself, ↵ opens Mint right there.
- Reliability improvements and bug fixes.

## [Everything Mint does, from Raycast] - 2026-11-11

- New commands:
  - **Auto Care**: turn Mint's automatic care for disk, memory and folders on or off, without opening Mint.
  - **Empty Trash**: see what's in the Trash, largest first, and delete what you pick.
  - **AI Conversations**: remove pictures from Codex and Claude Code conversations and keep the text, or delete Codex conversations.
  - **Mint History**: everything Mint cleaned, freed, organized or uninstalled.
  - **File Handling**: the places Mint never touches, and the ones it asks about first.
  - **Cleanup Rules**: see, preview, edit and add the rules behind Mint's cleanup.
- **Optimize Storage** now also compresses idle files in place, like the app. Nothing is deleted.
- **View Mac Status** leads with how much space you can get back, and how much of this week's free 1 GB is left.
- **Free Disk** finds what Mint's Disk page finds, similar photos included, counts each file once, and its progress bar no longer stalls halfway.
- **Organize a Folder** can stop managing a folder. Its files stay where they are.
- When this week's free 1 GB runs out, Raycast shows Mint's plan page: what the space Mint gives back is worth over 3 years, what is ready now, and Buy One-Time or Start Rent-to-Own, right there.
- Empty Trash, AI Conversations, File Handling and Cleanup Rules confirm in Mint's own window before they delete anything or let Mint do more. Auto Care asks in Raycast before it turns on anything that deletes or moves files or quits apps.
- ⌘↵ now only shows or opens. Actions that delete, move, quit or change a setting have their own keys: ⌃X to remove or move to the Trash, ⌃⇧X to empty the whole Trash, ⌘⇧O to optimize one source or archive, ⌘⇧X to quit chosen apps or turn off a folder's Auto Care, ⌘⇧A to organize a folder as files arrive.
- A new look to match Mint: fine dots instead of bars and rings, in light and dark.
- Update to Mint 1.2 to get all of this. With an older Mint, commands that need it ask you to update.

## [The current free allowance] - 2026-10-18

- The first page before Mint is installed states today's free use: cleaning, organizing, Optimize and app uninstall share one free 1 GB each week. It no longer promises a free first clean of any size, which Mint stopped offering in 1.0.97.

## [Easier to find] - 2026-10-16

- The listing says what Mint is for: Mac storage cleanup and optimization for you and your AI agents.
- Commands come up for more of what people search, like cleanup, deep clean, optimizer, Xcode, node_modules, Claude Code and Cursor.

## [Clearer access, recovery and AI answers] - 2026-10-12

- Installation guidance now explains Direct's weekly free allowances and the differences between editions.
- Undo guidance explains which actions can be recovered and when recovery is no longer possible.
- A new guide helps you check a slow Mac while AI tasks are running before quitting apps or cleaning files.
- When Mint does not answer, Raycast AI says so instead of saying the Mac has not been scanned.
- With an older Mint, disk sizes are read in the units Mint writes them, and a full disk's 0 bytes free is shown.
- Without Mint installed, asking Raycast AI to open a Mint command says how to get Mint instead of opening a command that cannot run.

## [Ask Mint in Raycast AI] - 2026-10-05

- Ask Mint in Raycast AI: "@mint what's taking up space?", "@mint which apps are using the most memory?", "@mint what grew on my disk this week?" The answers come from Mint and only read. To act, Mint opens Free Disk, Optimize Storage or Free Memory for you to review and confirm.
- The commands are easier to find in Raycast's search: cleaner, junk, disk space, duplicates, uninstaller, system data and more.
- Without Mint yet, the first page also offers one line for Homebrew: `brew install --cask dzg-studio/mint/mint`.

## [Optimize, Organize and a status at a glance] - 2026-10-01

- Every command is a list with a picture: groups on the left, what is in each on the right, ↵ acting on the whole group.
- View Mac Status is the Mint menu bar dropdown on one screen: Disk and Memory rings with their Auto Care, and your organized folders with how many files each would sort.
- Free Disk shows Mint's groups: ↵ optimizes every identical copy or deletes everything Safe to clean after one question; your own files are chosen one by one.
- New: Optimize Storage, by source (Codex, Claude, Cursor, your files, app data, temporary files), each with its duplicate files and their copies.
- Free Memory: ↵ on Idle quits every idle app. Sizes are Mint's own, scaled to the memory macOS reports in use, so they match the app.
- New: Organize a Folder, with how many files each folder would sort and where they go.
- Uninstall App shows the app and its leftovers with the total as you move through the list.
- Undo Mint Action shows which files each run moved and where.
- New: Show Disk Growth, what grew most this week by app and folder, category or AI tool, with a chart over every map Mint has drawn. It replaces Explain Disk Growth or File Activity.
- Long scans show a bar of how far Mint is and how many files it has read, never a clock. Free Disk and Optimize Storage list their groups from the first second and fill them as Mint answers.
- What goes is struck and folds away row by row, and what came back stays on screen. With Mint 1.0.81 the rows go while Mint works. Organizing a folder, uninstalling and undoing no longer close Raycast when they finish.
- Uninstall App: ↵ always uninstalls, even before Mint has finished looking at the app. A running app is asked to quit first, and nothing moves while it runs.
- Quick Redact and Full Redact are gone: Redact is no longer part of Mint. Review AI Agent Storage is gone too: what each AI tool can give back now leads Optimize Storage, where you can act on it.
- Requires Mint 1.0.80 or later from mintstorage.app. With Mint 1.0.81 or later, the progress bars are live, Free Disk uses the Disk page's own groups, and one scan serves every group.

## [AI Agent Storage and Mac Care] - 2026-09-04

- Review what Codex, Claude Code, Claude Desktop, Cursor, and other AI tools keep on this Mac.
- See conversation age, archived Codex storage, and media Mint could compress while keeping the text readable.
- Scan and clean disk space after reviewing every item.
- Release memory and uninstall apps with their leftovers.
- Undo recoverable Mint actions from Raycast.
- Keep Mint's Boundaries, plan allowance, history, and Developer ID checks across both interfaces.

## [Initial Version] - 2026-08-23

- View Mint disk status, recent activity, and managed folders.
- Run a read-only reclaimable-space scan.
- Explain storage growth or Mint activity involving a path.
- Verify Mint's Developer ID signature and CLI compatibility contract before execution.
