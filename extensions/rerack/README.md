# Rerack

Save your Mac workspace before you unplug a monitor. When you reconnect, open **Rerack** in Raycast, select a layout and press **Return** to restore it across your desktops.

## Set up

Rerack requires macOS 15 or later. The extension includes its Swift window manager. The standalone command-line tool is optional. To build from source, follow the [local installation instructions](https://github.com/ronaldtebrake/rerack#install-the-raycast-extension).

Open **Rerack** in Raycast. Press **⌘ K** in the layout list to see all actions.

1. Press **⌘ ⇧ A** for **Window Access**. Check Mission Control and the apps you want to save. For each missing permission, choose **Request Window Access**, review the macOS prompt and refresh the list with **⌘ R**.
2. Arrange your windows and return to the layout list. Press **⌘ N** or, for your first layout, **Return**. Name the layout and press **⌘ Return** to save.
3. Select a layout and press **⌘ ⇧ P** to preview or **Return** to restore. Let Rerack finish switching desktops.
4. To undo, open **Rerack** and press **⌘ Z**. This reverses placement for windows that still match. Reopened apps and windows stay open.

## Window access

Rerack uses macOS Accessibility to read and change window positions, sizes and minimized states. It uses Mission Control to switch desktops during restore. On macOS 27.3 or later, you can grant access per app. Earlier versions grant broader Accessibility access. Rerack only requests access when you choose **Request Window Access**. You can revoke it in **System Settings → Privacy & Security**.

## What to expect

Rerack visits existing desktops and tries to return you to the one you started on. It cannot create a missing desktop or force a window onto another Space. Moving an existing window back to its saved desktop before retrying can help. Full-screen and shared windows may be skipped. Desktop detection uses undocumented macOS window metadata and can vary by OS release.

Chrome can open a blank replacement window. Chrome manages its own tabs. Restoring a minimized window can reveal a private browser window.

Layouts stay on your Mac in `~/Library/Application Support/Rerack/layouts`. Rerack uses app and display identifiers, desktop identifiers and window geometry. It never saves window titles, URLs or page contents. It runs offline without Keychain access, browser Automation, a background service or telemetry.
