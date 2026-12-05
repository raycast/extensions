# App Hopper

Find and switch between running apps, windows, and browser tabs from Raycast on macOS.

## Usage

1. Open **App Hopper** in Raycast. On first use, allow **Raycast** in **System Settings → Privacy & Security → Accessibility**, then choose **Check Again**.
2. Type an app name, window title, tab title, or domain. You can also select a browser to browse its open tabs.
3. Use **↑ / ↓** to select a result and press **Return** to open it. Press **⌘R** to refresh.

Use the dropdown to sort apps by recent use, name, browser type, or macOS Space. Typing a query ranks results by relevance.

## Browser support

| Browser                                            | What you can search                                                                                                         |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Chrome, Edge, Brave, Vivaldi, Opera, Safari, Orion | Tabs by title and available URL.                                                                                            |
| Search                                             | Tabs across browser Spaces. Try `Work inbox` to find an inbox tab in the Work Space.                                        |
| Firefox                                            | Tabs by title. Add the optional companion to search background URLs.                                                        |
| Zen                                                | Space names and tab titles when the sidebar and its Space buttons are visible. The optional companion adds background URLs. |

For History, Settings, or a blank tab in Search, **Select Manually in Search** opens its window and Space so you can select the tab there.

For background URLs, select Firefox or Zen, press **⌘K**, and choose its setup action. Choose **Enable Firefox Integration** or **Enable Zen Integration**, confirm in the browser, then choose **Check Connection** in Raycast. [Firefox guide](https://github.com/chenghsj/app-hopper/blob/main/docs/firefox-integration.md) · [Zen guide](https://github.com/chenghsj/app-hopper/blob/main/docs/zen-integration.md)

Before uninstalling App Hopper, press **⌘K** on an app in the main list and choose **Remove All Browser Integrations** if you installed either integration.

[Compatibility](https://github.com/chenghsj/app-hopper/blob/main/docs/compatibility.md) · [Development](https://github.com/chenghsj/app-hopper/blob/main/docs/development.md) · [MIT license](https://github.com/chenghsj/app-hopper/blob/main/LICENSE)
