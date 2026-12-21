# Prune for Raycast

See what's taking up space on your Mac without leaving Raycast. Start with **Developer Cleanup** to check one project or scan your usual development folders.

## What you can do

- **Find developer leftovers.** Review `node_modules`, build output, Xcode files, package caches, and local Docker storage.
- **Find large and duplicate files.** See what's taking up space in a folder, group duplicates, or review similar photos.
- **Review before you remove.** See what an uninstaller found, preview eligible items before moving them to the Trash, and restore individual files from **Cleanup History**.
- **Check disk space and local ports.** See free space or find which dev server is still listening and how much memory it uses.

## Get started

1. Install **Prune CLI 0.1.15 or newer** with `brew install gh0styx/tap/prune`. Homebrew currently builds it from source and needs **Xcode 16 or newer**. Already installed? Update it with `brew upgrade gh0styx/tap/prune`.
2. In Raycast, open **Developer Cleanup → Scan a Project Folder**. Prune finds the standard Homebrew installation automatically; set **Prune CLI Path** only if you installed it somewhere else.

**Prune.app is optional** for these commands. Scans run locally, and nothing is uploaded. If you see **Partial Scan**, some protected locations were skipped. You can still use the results; to include more locations, review Raycast's access under **System Settings → Privacy & Security → Full Disk Access**.

[Prune website](https://prune.gh0styx.com/) · [Source code](https://github.com/gh0styx/prune)
