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

### Search

1. Select **Search** in App Hopper and choose **⌘K → Set up Search Integration → Prepare Search Companion**. App Hopper verifies the download from GitHub Releases and shows the folder in Finder. Offline setup uses the bundled copy.
2. In **Search → Settings → Extensions**, choose the **companion** folder under **Load an unpacked extension**. Confirm **Load Extension → Add Extension**, then choose **Check Connection** in Raycast.
3. When **Update Search Companion** appears, choose it and reload the extension in each Search profile. Choose **Check Connection** again to verify the running version. [Search setup and repair](https://github.com/chenghsj/app-hopper/blob/main/docs/browser-tab-switching.md#optional-search-companion)

The optional companion switches public tabs by ID. With one button per Search Space, App Hopper can switch Spaces and select your tab before bringing the window forward. When **Select Manually in Search** appears for an internal page or blank tab, App Hopper opens the owning window and Space.

### Firefox and Zen

Firefox and Zen share a Mozilla-signed add-on. Each browser has its own setup and updates independently of Search. To search background URLs, select Firefox or Zen, press **⌘K**, and choose its setup action. Choose **Enable Firefox Integration** or **Enable Zen Integration**, confirm in the browser, then choose **Check Connection** in Raycast. [Firefox guide](https://github.com/chenghsj/app-hopper/blob/main/docs/firefox-integration.md) · [Zen guide](https://github.com/chenghsj/app-hopper/blob/main/docs/zen-integration.md)

To search other Zen Spaces with the sidebar hidden, connect the companion, then choose **Install Workspace Bridge** in **Set up Zen Integration** and restart Zen. This optional [bridge](https://github.com/chenghsj/app-hopper/blob/main/docs/zen-integration.md#local-cross-workspace-bridge) writes two files inside `Zen.app` and **disables the AutoConfig sandbox** for all profiles using that copy of Zen. To keep the sandbox enabled, show the sidebar and its Space buttons.

### Removing integrations

Press **⌘K → Manage Browser Integrations** in the main list. Press **⌘K** again and choose a browser’s setup action to remove just that integration.

Before uninstalling App Hopper, open your Firefox and Zen profiles and choose **⌘K → Remove All Browser Integrations → Remove All Integrations** on the management screen. This removes the local helpers for all three browsers and the Zen Workspace Bridge across all copies of App Hopper. Remove **App Hopper for Search** in **Search → Settings → Extensions** and check `about:addons` in any disconnected Firefox or Zen profiles.

[Compatibility](https://github.com/chenghsj/app-hopper/blob/main/docs/compatibility.md) · [Development](https://github.com/chenghsj/app-hopper/blob/main/docs/development.md) · [MIT license](https://github.com/chenghsj/app-hopper/blob/main/LICENSE)
