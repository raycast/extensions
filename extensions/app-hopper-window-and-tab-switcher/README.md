# App Hopper

Find and switch between running apps, windows, and browser tabs from Raycast on macOS.

## Usage

1. Open **App Hopper** in Raycast. On first use, allow **Raycast** in **System Settings → Privacy & Security → Accessibility**, then choose **Check Again**.
2. Type an app name, window title, tab title, or domain. You can also select a browser to browse its open tabs.
3. Use **↑ / ↓** to select a result and press **Return** to open it. App Hopper refreshes when you reopen Raycast. Press **⌘R** to refresh manually.

Use the dropdown to sort apps by recent use, name, browser type, or macOS Space. Typing a query ranks results by relevance.

Select an application row and press **⌘K** to see these actions.

| Action                 | Shortcut |
| ---------------------- | -------- |
| Hide Application       | ⌘H       |
| Quit Application       | ⌃⇧Q      |
| Force Quit Application | ⌃⌥⇧Q     |

App Hopper asks for confirmation before force quitting or quitting multiple instances at once. Force quitting can discard unsaved changes.

## Browser support

| Browser                                            | What you can search                                                                                                         |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Chrome, Edge, Brave, Vivaldi, Opera, Safari, Orion | Tabs by title and available URL.                                                                                            |
| Search                                             | Tabs across browser Spaces. Try `Work inbox` to find an inbox tab in the Work Space.                                        |
| Firefox                                            | Tabs by title. Add the optional companion to search background URLs.                                                        |
| Zen                                                | Space names and tab titles when the sidebar and its Space buttons are visible. The optional companion adds background URLs. |

For History, Settings, or a blank tab in Search, **Select Manually in Search** opens its window and Space so you can select the tab there.

For background URLs, select Firefox or Zen, press **⌘K**, and choose its setup action. Choose **Enable Firefox Integration** or **Enable Zen Integration**, confirm in the browser, then choose **Check Connection** in Raycast. [Firefox guide](https://github.com/chenghsj/app-hopper/blob/main/docs/firefox-integration.md) · [Zen guide](https://github.com/chenghsj/app-hopper/blob/main/docs/zen-integration.md)

To search other Zen Spaces with the sidebar hidden, connect the companion, then choose **Install Workspace Bridge** in **Set up Zen Integration** and restart Zen. This optional [bridge](https://github.com/chenghsj/app-hopper/blob/main/docs/zen-integration.md#local-cross-workspace-bridge) writes two files inside `Zen.app` and **disables the AutoConfig sandbox** for all profiles using that copy of Zen. To keep the sandbox enabled, show the sidebar and its Space buttons.

To manage Firefox and Zen, press **⌘K → Manage Browser Integrations** in the main list. Before uninstalling App Hopper, open the profiles you use, then choose **⌘K → Remove All Browser Integrations** on that page. This affects all copies of App Hopper sharing these integrations.

[Compatibility](https://github.com/chenghsj/app-hopper/blob/main/docs/compatibility.md) · [Development](https://github.com/chenghsj/app-hopper/blob/main/docs/development.md) · [MIT license](https://github.com/chenghsj/app-hopper/blob/main/LICENSE)
