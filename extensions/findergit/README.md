# FinderGit for Raycast

> **This extension needs the free FinderGit app for macOS.** It shows in Raycast the repositories FinderGit follows, and has nothing to show without it.
>
> **[Download FinderGit](https://findergit.app/download)** · free · macOS 15 Sequoia or later · Universal · signed and notarized · [findergit.app](https://findergit.app)

![FinderGit, the Git-aware file browser for macOS](media/findergit-app.png)

[FinderGit](https://findergit.app) is a native macOS app that browses your folders and knows Git: every repository with its branch, its changes, what is to push or pull and the checks on its remote.

This extension answers the quick questions from Raycast. _What did I leave uncommitted? Is everything pushed? Where is that repository on this Mac?_

## Watch it in 42 seconds

[![FinderGit for Raycast, in 42 seconds](media/video-promo.jpg)](https://www.youtube.com/watch?v=wf0_Ieoo5n8)

## Get started

1. **[Download FinderGit](https://findergit.app/download)**, open it, and add the folder that holds your repositories: [Getting started](https://findergit.app/docs/getting-started).
2. Run **Repositories** in Raycast.

**Requires FinderGit 0.84 or later, and Raycast 2**, which runs on macOS Tahoe with Apple silicon. There is nothing else to install: the extension asks the app through its own [`findergit` command](https://findergit.app/docs/command-line), whether or not you have put it on your `PATH`. When FinderGit is missing or too old, each command says so, with the way out.

## Commands

### Repositories

Every repository FinderGit follows. What waits for you comes first: uncommitted changes, commits to push, commits to pull. Search by any part of a name, a branch or a folder.

- `↵` opens the repository in FinderGit, `⌘↵` its uncommitted changes when there are some
- open it in your editor (`⌘⇧E`) or your terminal (`⌘⇧T`), once you have chosen them in the preferences, or in any app with Open With
- open its web page (`⌘⇧G`), or the checks on GitHub (`⌘⇧K`)
- copy its path, its name or its branch
- filter by changes, to push, to pull, no remote branch, or checks failing
- `⌘⇧D` shows the details in a side pane

While it is open the list keeps itself up to date.

### Waiting Repositories Menu Bar

How many repositories have something to commit, push or pull, and which. Below them, how many have no remote branch to count against. One look before you close the Mac. A click opens one in FinderGit. It asks every five minutes and each time you open the menu. Leave it always there, or show it only when something waits.

### Open in FinderGit

What is selected in the Finder (the first item, when there are several), or the folder in front. Or type a path after the command: `~/Developer/site`.

## What it does not know, it says

FinderGit follows your repositories while one of its windows is open. With none open, the list says when it was last true, and the menu bar shows a question mark and no number.

- A repository FinderGit has not read yet reads **Not read yet**, never _clean_.
- A branch with no remote branch has nothing to count against. What was never pushed from it is in no number, so the list says **No remote branch**, a filter finds them all, and the menu bar says how many there are.
- What is to push or pull is as of the last fetch. FinderGit can [fetch by itself](https://findergit.app/docs/settings).
- The checks come from GitHub only. They are those on the remote's default branch, not on your local work, and the details say when they were read.

## Ask `@findergit`

In Raycast AI, which is part of Raycast Pro:

- "Which repositories have uncommitted work?"
- "Is there anything I have not pushed?"
- "Where are the checks failing?"
- "What is left to do before I close the day?"

Its one tool is read-only.

## Preferences

- **Editor** and **Terminal**: the apps for the two actions of that name. Left empty, the actions are not there and Open With is.
- **Waiting Repositories Menu Bar**: show the icon only when something waits. It stays while that is not known, as with no FinderGit window open. A missing remote branch alone does not keep it there.

## Privacy

- **It changes nothing in your repositories.** It runs no Git and reads the list FinderGit keeps. To find a web page it reads the repository's own Git configuration, and only when you open that page or the checks.
- **Nothing leaves your Mac**, unless you ask `@findergit`: then Raycast AI receives what the tool returns, names, folders and branches included, as with any AI extension.
- Between two runs of the menu bar it keeps one number and the time it was read, and it remembers whether the side pane is open. Nothing else.

## Links

- [findergit.app](https://findergit.app) · [Download](https://findergit.app/download) · [Documentation](https://findergit.app/docs) · [Privacy](https://findergit.app/docs/privacy)
- [The findergit command](https://findergit.app/docs/command-line) · [Repository List](https://findergit.app/docs/repository-list)
- [FinderGit Tutorials on YouTube](https://www.youtube.com/playlist?list=PLJUGERD4xMGs) · [@gfazioli on X](https://x.com/gfazioli)
- FinderGit is free. If you find it useful, consider [sponsoring it](https://github.com/sponsors/gfazioli).
