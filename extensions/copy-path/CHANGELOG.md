# Copy Path Changelog

## [Copying links in Radian] - {PR_MERGE_DATE}

- Improved safety when copying Radian links with tab titles or custom URL formats, including titles with quotes and line breaks.

## [Support Radian and improve copy tips] - 2026-12-30

- Copy the active URL in Radian, including the focused pane in a split view.
- Shorten long paths and URLs in the middle of copy tips, leaving room for the additional item count on the right.

## [Support Crest Browser] - 2026-12-18

- Add support for copying the active tab URL in Crest Browser via the macOS Accessibility API.

## [Copy faster] - 2026-12-04

- Read everything the command needs from the frontmost app at the same time instead of one script after another. In a browser the URL is now read about three times sooner, so switching tab right after the shortcut no longer copies the URL of the tab switched to. Other apps are faster in the same way.
- Notion: find the Copy Link menu item about three times faster.

## [Fix browsers with more than one running instance] - 2026-11-23

- Fix Chromium browsers: copy the URL of the tab in use, not the window title or the URL of a hidden page, while a second instance of the browser is running, such as the headless one that Playwright, Puppeteer or Selenium starts.

## [Fix Picture-in-Picture windows] - 2026-11-21

- Fix Chromium browsers: copy the URL of the tab in use instead of `about:blank` while a Picture-in-Picture window, such as Google Meet's floating mini-window, is open.

## [Support Notion] - 2026-11-21

- Copy the link of the current page from the Notion desktop app instead of the window title.

## [Improve picker copying and copy feedback] - 2026-10-28

- Copy selected item paths from focused native Open panels, preserving the existing fallback when no readable selection exists.
- Show an additional-item count in multi-path copy tips and shorten long display paths while retaining filename endings.
- Add a Show emoji preference for copy tips.
- Prefer QSpace’s unified selection interface when available and apply home-directory shortening to every copied path.
- Correct the contributor username to arjan.flac.

## [Support Little Arc and Peek] - 2026-09-19

- Fix Arc: copy the URL of a focused Little Arc window or Peek preview instead of the underlying tab of the main window (#12677)

## [Update extension icon] - 2026-08-08

- Updated the extension icon with a clear `~/` path mark designed to remain legible at Raycast's UI sizes.

## [Fix VS Code active file copy] - 2026-05-28

- Fixed copying the active file path from VS Code when AppleScript document lookup stalls.

## [Support QSpace Pro] - 2026-05-11

- Support copying selected item paths and the current location from QSpace Pro.

## [Fix browser support] - 2025-08-28

- Fix support for browsers.

## [Support document windows] - 2025-08-25

- Copy document paths from document windows.

## [Update] - 2025-03-14

- Update the Zen Browser name.
- Update the AppleScript for Firefox-based browsers.

## [Add Preference: Use tilde for home directory] - 2024-11-26

- Add Preference _Use tilde for home directory_: Use a tilde for the home directory in the copied path.

## [Support Zen Browser] - 2024-10-29

- Support Zen Browser

## [Support More Browsers] - 2024-07-04

- Now that there is no browser restriction, you can try to copy the URL in any Webkit or Chromium-based browser
- Copy the name, path or bundle identifier of the current window by setting the preference
- Other detail optimisation

## [Support More Browsers] - 2024-06-25

- Support Safari Web App and Firefox browser by using an alternative method

## [Copy Window Title] - 2024-06-06

- Copy the title of the current window when no path or URL is detected
- Copy tab title of the current browser window when copying the URL of the browser tab

## [Update Icon] - 2024-05-26

- Update the extension's icon

## [Optimize Copy URL] - 2024-02-27

- Add multiple setting items
- Optimize the ability to copy URLs

## [Copy Browser Tab URL] - 2023-10-10

- Added the ability to copy the URL of the current tab of the browser

## [Update Raycast API] - 2022-12-05

- Update Raycast API version to 1.44.0

## [Update extension icons] - 2022-05-23

- Update extension icons.

## [Fix the bug that // exists in the path] - 2022-05-19

- Fix the bug that // exists in the path.

## [Add Preference: Multi-path separator] - 2022-05-15

- Add Preference _Multi-path separator_: The separator between paths when copying multiple file paths.

## [Initial Version] - 2022-04-16

- Copy path of the selected files or the current Finder window.
