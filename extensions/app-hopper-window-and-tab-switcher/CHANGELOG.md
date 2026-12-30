# App Hopper Changelog

## [New icon] - {PR_MERGE_DATE}

- App Hopper has a new rabbit icon that is easier to recognize at small sizes.

## [Browser companion updates] - 2026-12-30

- Firefox and Zen setup now verify the signed download against the version and checksum shipped with App Hopper.
- Search setup installs the bundled companion offline. Update App Hopper to get new companion versions.

## [Faster list refresh] - 2026-12-21

- The app and window list refreshes faster while App Hopper stays open.

## [Faster and more reliable switching] - 2026-12-19

- Switching to a window or tab on another macOS desktop no longer fails intermittently when a different app is in front on that desktop.
- Switching to an app whose window is closed, such as Finder or Spotify after closing the window, is faster.

## [App actions and browser tab switching] - 2026-12-13

- Press **⌘K** on an app to hide, quit, or force quit it. App Hopper asks before force quitting or quitting multiple instances.
- Refresh windows and tabs automatically when you reopen Raycast.
- Switch to pinned tabs across Search Spaces and macOS desktops without expanding the sidebar. App Hopper keeps your selection when it can match a preview to a live tab.
- Select Search and choose **⌘K → Set up Search Integration → Prepare Search Companion** to download the optional companion or use the bundled copy offline. Load the folder in Search under **Settings → Extensions**.
- Choose **Update Search Companion** when available, reload the extension in Search, then choose **Check Connection** in App Hopper.
- **Manage Browser Integrations** now includes Search. **Remove All Browser Integrations** clears local files for all three browsers. Use each browser’s setup screen to remove just one.
- Updating the shared Firefox and Zen companion keeps a working local helper in place.
- Search other Zen Spaces with the sidebar hidden using the optional **Workspace Bridge**. Installing it modifies `Zen.app` and disables the AutoConfig sandbox for all profiles using that copy of Zen.

## [Firefox and Zen companion updates] - 2026-12-02

- Firefox and Zen setup can install or update to the latest compatible signed companion, including version 1.0.4.

## [Search and Zen Spaces] - 2026-12-02

- Browse Search tabs grouped by Space, search across Spaces by relevance, and switch directly to a matching tab.
- Search Zen tabs by Space name or tab title and switch to the selected tab when the sidebar and its Space buttons are visible.
- Use **Remove All Browser Integrations** in the action menu to clean up the optional Firefox and Zen integrations together.

## [Initial Version] - 2026-11-23

- Search running macOS apps, windows, and browser tabs from Raycast.
- Switch to a selected app, window, or tab.
- Arrange apps by recent use, name, browser type, or macOS Space.
- Keep results in place while browser tabs load in the background.
- Browse Opera tabs alongside the other built-in browser integrations.
- Connect the optional shared Firefox/Zen companion for live background tab URLs.
