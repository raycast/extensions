# Mint for Raycast

**Get disk space back and use your Mac as usual. Mint finds what can take less space, app by app, and tells you how much before you press ↵.**

[Mint](https://mintstorage.app/r/raycast) is the storage expert for your Mac. It starts with the space you can have back with nothing deleted, and only then offers what your apps can make again.

Free to start: scan and free memory anytime, plus 1 GB a week to optimize, clean and organize.

## Same files, less space

**It works across all your apps and files.** Mint finds what can take less space and compresses it transparently: it stays where it is and opens as before. Nothing is deleted. In Free Disk this is **Optimizable**, with what each app can give back. On one Mac, 3,247 conversation files went from 9.7 GB to 3.8 GB this way: 61% less.

**AI conversations gain once more.** Mint has its own algorithms for them, on top of compression. In [a published test](https://mintstorage.app/guides/codex-optimization-case-study/), eight archived Codex conversations took 35% less space, and all 135 turns still matched. **AI Agents** shows what each tool can give back.

## It keeps up by itself

Mint looks about once an hour while your Mac is idle and plugged in, so what it found is ready when you open Raycast: press ↵ to get it back. Or turn on **Auto Care** in Mac Status, group by group, and Mint does it by itself. In Yours it takes only the types you name yourself, and it never deletes a conversation. After a Scan, a small capsule on your screen says what Mint found and how fast it is growing.

![Mint's capsule after a Scan: 7.1 GB found, up 5.8 GB in 30 days, with Xcode, Google Chrome and npm behind it](media/capsule-found.png)

![Mint's daily capsule: 3.6 GB of space back in the last 24 hours, with Auto Care on](media/capsule-auto-care.png)

## It says who, what and why

Every item says which app it comes from and what it is, so you decide with facts. **Show Disk Growth** says what grew this week in each group and what is behind it, with a line over 30 days.

## It warns you when memory is about to run out

When one app is taking too much, Mint tells you. One click quits it. This runs in the Mint app, from version 1.3. **Free Memory** shows what every app holds right now.

## What Mint may touch

| Group         | What it is                                             | What Mint does                                                 |
| ------------- | ------------------------------------------------------ | -------------------------------------------------------------- |
| Optimizable   | Files that can take less space                         | Shrinks them. Nothing is deleted.                              |
| Safe to clean | Caches, build files and leftovers your apps make again | Cleans them after one question, or by itself with Auto Care on |
| Yours         | Your own files, apps and conversations                 | Nothing until you choose. Then it goes to the Trash.           |
| Keep          | What is in use, or better left alone                   | Leaves it as it is, unless you choose otherwise                |

In our lab we deleted what Mint picks for Cursor and VS Code, then opened each app again. Both worked, and made their caches again.

## Commands

Every command is a list with a picture beside it: groups on the left, what is in the selected one on the right, and ↵ doing the obvious thing for that group.

- **Mac Status**: what can come back on your Mac, in three groups. Disk: Optimizable and Safe to clean. Memory: idle apps. Files: each organized folder with how many loose files it would sort. Each row shows its Auto Care, on or off. ↵ opens that row in Free Disk, Free Memory or Organize a Folder; ⌘⇧A turns its Auto Care on or off, and asks first for anything that deletes files, quits apps or moves files. Nothing is cleaned from this page.
- **Free Disk**: Mint's groups with what is in each: Optimizable, Safe to clean, Yours and Keep. Optimizable gets space back with nothing deleted. Safe to clean is deleted after one question. Yours starts with nothing chosen and goes to the Trash, so it can come back. Keep is listed and left as it is. While Mint scans, an estimated bar shows how far it is, and the last answer shows at once the next time you open it. Optimizable and Safe to clean are also listed by app and tool, such as Codex, Xcode or npm, each with how much comes back: ↵ takes that one alone, and ⌘↵ opens its parts so you choose which.
- **Get Back Space**: Get space back in one step, with nothing deleted. Your files and apps stay. Caches are cleaned in Free Disk, after one question.
- **Mint Insights**: a list of what your Mac shows, each row with one step and its amount. What files can give back with nothing deleted, in one step, and what your apps make again, on a row of its own that opens the list first; both from Mint's last hourly Scan. Auto Care for Optimizable and Safe to clean, each turned on or off by itself. Each AI tool that grew this week, and what can come back from it. Your memory day by day, and each idle app you can quit.
- **Free Memory**: Idle, In use and Ask first, each with its apps. ↵ on an app chooses it, and one Quit then frees what the chosen apps hold; apps Mint leaves running show a lock. Releasing memory quits apps: review any ongoing work before confirming.
- **Organize a Folder**: each folder with how many loose files it would sort and where they go. ⌘T sorts by type, date or source, and shows the new folders before anything moves. ↵ organizes it.
- **Show Disk Growth**: what grew most this week, in Free Disk's groups (Optimizable, Safe to clean, Yours, Keep), each with its line over the last 30 days. Until Mint has a Scan and a few days of records, it shows what grew by app and folder.
- **Uninstall App**: the selected app and everything it left behind, with the total. ↵ moves them to the Trash after one question.
- **AI Agents**: what Claude Code, Codex, Cursor and your other AI tools keep on this Mac, their worktrees included, by how it comes back. Optimizable takes less space with nothing deleted, and every conversation still opens. Safe to clean is caches they make again and finished worktrees. Yours is for you to decide: other worktrees, virtual machines, archived conversations. Keep stays. ↵ takes the next step and shows the space coming back; ⌘T lists the files, so you choose what goes. The sizes are there even before you install Mint.
- **AI Conversations**: optimize Codex conversations and archived ones so they take less space, remove pictures from Codex and Claude Code conversations and keep the text, or delete Codex conversations.
- **Mint History**: everything Mint cleaned, freed, organized or uninstalled, by you or by Auto Care. On top, what Mint can still put back, each with Put It Back. See the recovery limits below.

AI Conversations needs Mint 1.2; with an older Mint, ↵ updates it.

## On Raycast's home screen

**AI on This Mac** is a widget: how much your AI tools keep, what they added this week, what can come back, and what already has. Add it from Raycast's Manage Widgets. A click opens AI Agents.

## Ask Mint in Raycast AI

Type `@mint` in Raycast AI and ask in your own words:

- "@mint what's taking up space on my Mac?"
- "@mint how much space can I get back without deleting anything?"
- "@mint which apps are using the most memory right now?"
- "@mint what grew on my disk this week?"

The answers come from Mint and only read. When you want the space or memory back, Mint opens Free Disk or Free Memory, and you review and confirm it there.

## Requirements

**Mint Direct is required.** No Mint yet? Press ↵ on any command: with Homebrew, Mint installs right there through `brew install --cask dzg-studio/mint/mint`; otherwise your browser downloads it from [mintstorage.app](https://mintstorage.app/r/raycast-download), ↵ opens the installer, and you drag Mint into Applications. Your command opens as soon as Mint is ready. Finish setting up Mint when it suits you: it's the first row in Mac Status, one ↵ away. Everything here works with Mint 1.2; with an older Mint, some commands do less, and the ones that need a newer Mint say how to update it.

macOS 14 Sonoma or later.

## Free use and editions

In **Mint Direct**, disk scans and memory release are free and unlimited. Cleaning, organizing, Optimize and app uninstall share **one free 1 GB each week**. Cleanup, Optimize and app uninstall count the bytes they remove or rewrite; organizing counts the size of the files Mint moves. Setup does not count toward it. Auto Care is included and shares the same 1 GB with manual use, including Raycast. Mint Unlimited removes the limit.

The editions have different features and access. Checked November 9, 2026:

| Edition       | Works with this extension? | Features and access                                                                                                                                                                                                             |
| ------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Direct        | Yes                        | Storage care, organizing, Memory, Uninstall, CLI and MCP.                                                                                                                                                                       |
| Mac App Store | No                         | Storage care and organizing in the folders you allow; no Memory, Uninstall, CLI or MCP. Scans are free; cleaning and organizing share 1 GB each week. Monthly or Lifetime removes the limit.                                    |
| Setapp        | No                         | Storage care, organizing, Memory and Uninstall; no CLI or MCP. Access follows [Setapp's offer for Mint](https://setapp.com/apps/mint), with no Mint in-app cleanup or organizing allowance. Direct's free offer does not apply. |

See [current plans](https://mintstorage.app/pricing/) and [edition terms](https://mintstorage.app/terms/) for the version you use. Redact has been retired and is no longer part of Mint.

## What Put It Back can recover

Put It Back (in Mint History) can restore eligible file moves, items moved to Trash and supported archive optimizations while the required files and recovery records remain available. The operation journal keeps up to **90 days or 5,000 batches**, whichever limit is reached first; this is a history limit, not a promise that every action is reversible.

**Permanent deletion, emptied Trash and removed conversation media cannot be undone.** Quitting an app to free memory also cannot restore its running tasks. Review the action before confirming and keep backups of important files.

## Mac slow while AI tasks are running?

Start with [the memory-pressure guide](https://mintstorage.app/mac-slow-ai-tasks/) to distinguish memory, CPU and disk problems before acting. It links the memory research and explains what Mint can help with. A cleanup or memory release cannot guarantee an AI task will keep running.

## How it works

The extension never deletes or moves a file itself. It sends a short request to Mint's signed command-line tool after checking DZG Studio's Developer ID signature, and Mint checks every file again right before it acts. Paths on your Ignore list stay untouched. Paths, file names and scan results stay on this Mac; the extension sends nothing anywhere. When you ask Mint in Raycast AI, the answer (sizes, group names and app or folder names) goes to the model Raycast AI uses, like anything else you ask it.

## Usage data

Mint (the app, not this extension) records which command you ran, whether it worked and how long it took, so we can see what helps and fix what breaks. It never records your files, file names, paths, what you typed or what came back. It follows the Share my usage statistics switch on Mint's About page; turn it off there and nothing is recorded.
