# Prune

Scan development files and inspect disk space in Raycast. Prune runs locally on macOS.

## Setup

Install Prune CLI 0.1.15 or later:

    brew install gh0styx/tap/prune

If Prune CLI is already installed:

    brew upgrade gh0styx/tap/prune

Raycast finds the standard Homebrew installation automatically. Set **Prune CLI Path** in the extension preferences only if your installation is somewhere else.

## Commands

- **Developer Cleanup** scans for project dependencies, build output, Xcode files, local Docker storage, and package caches. Choose one project folder or scan the configured development locations.
- **Dev Servers** lists local processes, listening ports, and memory use.
- **Analyze Folder**, **Scan Mac**, and **Disk Status** show disk usage and cleanup candidates.
- **Find Duplicates** and **Find Similar Photos** group matching files in a folder.
- **Uninstall Apps** previews an app and its related data. Eligible files and apps move to the Trash only after confirmation.
- **Cleanup History** shows previous cleanups and lets you restore individual files. Prune does not overwrite an occupied original path.
- **Prune Tools** shows system reports. A compatible Prune.app is optional and enables shortcuts into the desktop app.

macOS can restrict some folders. Scan results cover only accessible items, and Prune displays **Partial Scan** if macOS denies access to protected locations. The extension does not upload scan data.

[Prune source and documentation](https://github.com/gh0styx/prune)
