# Orb for Raycast

Search the tabs and Spaces of the Orb browser, open windows, and copy the front tab's link.

Requires [Orb](https://orb.surf) 0.2.0 or later.

## Search Tabs

Lists the tabs of every Space of the profile the front Orb window is on, by title and URL: pinned tabs, tabs in folders and tabs that are not loaded. Choosing one shows it in the front Orb window. Tabs in private windows are never listed. The first time, macOS asks whether Raycast may control Orb; allow it in System Settings > Privacy & Security > Automation.

## Search Spaces

Lists the Spaces of the profile the front Orb window is on, marks the one it shows, and switches the front window to the Space you pick.

## New Window and New Private Window

Open a new Orb window, or a private one, and bring Orb to the front.

## Copy Current Tab URL and Copy Current Tab as Markdown

Copy the address of the tab in the front Orb window, or a `[title](address)` link to it. Private windows are never read.

## Dump Page DOM and Copy CLI Path

For developers. Dump Page DOM loads an http or https address in a headless `orb-cli` session, separate from your Orb profile, and shows the rendered DOM. Copy CLI Path copies the path of `orb-cli` inside Orb, to give to Playwright, Puppeteer or any DevTools protocol client as the browser executable.

## Commands that need Orb 0.2.1

These use scripting terms Orb 0.2.1 adds. On an older Orb each one says so and does nothing.

- **Open in Space** opens an http or https address in a new tab of the Space you pick, in front or in the background. It also works as a fallback command for typed text.
- **Copy Clean Link** copies the front tab's address with tracking parameters removed by Orb's own cleaner, the one Copy URL in Orb uses.
- **Close Current Tab** and **Duplicate Current Tab**. Search Tabs also gains a Close Tab action.
- **Show Blocked Count** shows how many requests Orb's blocker stopped on the front tab's page. A script cannot turn the blocker off.
- **Toggle Tweak**, **Tweak This Site** and **Zap Element** act on the front tab's site.
- **Show What Orb Sends** opens Orb's window listing the requests Orb itself makes. The extension reads nothing from it.

None of them reads or changes a private window, and the ones that act on the front tab do nothing while a private window is in front.

## Widgets

Three widgets for the top of Raycast's root search. They ask Orb every two seconds while Raycast is open and never when it is closed, and they never read a private window.

- **Orb Tabs** lists the first twelve tabs of the Space the front Orb window shows and, with Orb 0.2.1, marks the front one. Click a tab to switch to it.
- **Orb Spaces** lists the Spaces with their tab counts and marks the current one. Click a Space to switch to it.
- **Orb Front Tab** shows the front tab and how many requests Orb's blocker stopped on it. Click it to copy the tab's clean link; Duplicate Tab, Toggle Tweak and Zap Element are in its actions. It needs Orb 0.2.1.

Add them with Raycast's Manage Widgets.

## Spaces Menu Bar

Puts Orb's Spaces and their tabs in the menu bar. It asks Orb only when you open the menu; it does not run in the background and keeps nothing on disk.

## Raycast AI

Mention `@orb` in Raycast AI to list Spaces and tabs or to switch to one. This is the only part of the extension that sends anything off your Mac: when you use it, the titles and URLs of your tabs go to the AI model Raycast runs. The tools cannot read page contents, open or close tabs, or see private windows, and Raycast asks you to confirm before a tool switches tab or Space. The commands above never send tab data anywhere.

## Profiles

Orb's Spaces scripting terms (`space`, `space tab`, `current space`, `select`) show a script only the Spaces of the profile the front Orb window is on. Searching across profiles through them, which includes tabs that are not loaded, needs **View > Developer > Let Scripts See Every Profile** turned on in Orb. It is off by default, it is kept in Orb's own encrypted store, and only a real click or key press in Orb changes it, not a scripted one. While it is off, a script that activates or opens a tab of another profile through the `window` and `tab` terms does not move the window to that profile.
