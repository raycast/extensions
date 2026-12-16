# Google Meet Changelog

## [Search Support] - {PR_MERGE_DATE}

- Add Search (searchbrowser.app) as a supported browser. Search's AppleScript dictionary speaks Safari's words (`windows`, `tabs`, `URL`), so it uses the same adapter as Safari, which reads every tab of every window. It is matched and scripted by its bundle id, `com.officecommun.search`, since a build of Search can carry another display name. Previously, Search as the default browser failed with "isn't a supported browser".
- Safari and Search: meeting links already open in a tab are recorded before the new meeting is created and left out, so a meeting tab left open is never copied as the new meeting.

## [Ardia Support] - 2026-11-20

- Add Ardia as a supported browser. Ardia's AppleScript dictionary mirrors Dia's (windows expose an `active tab`, but there's no Chromium `mode` property), so it uses the Arc/Dia adapter, which reads the active tab of each window. Previously, Ardia as the default browser failed with `"Ardia" isn't a supported browser`.

## [Improve README] - 2026-11-20

- Rewrite the README to explain what each command does.

## [Yab Support] - 2026-11-11

- Add Yab as a supported browser. Yab speaks the same AppleScript dictionary as Chrome, so the meeting opens in a tab of its own and the link is read from that tab. Previously, Yab as the default browser failed with `"yab" isn't a supported browser`.
- Accept UUID tab ids from Chromium-based browsers that use them, alongside numeric ones.

## [Helium Support & Meet Link Detection Fix] - 2026-10-29

- Add Helium as a supported browser. Helium is Chromium-based, so meeting links are read from its tabs the same way as Chrome, Brave, and Edge. Previously, Helium as the default browser failed with "isn't a supported browser".
- Fix meeting links never being copied once Meet redirects `/new` through `/meet/new` to `/meet/<code>`. Only `/<code>` was accepted, so detection timed out on a meeting that had already opened. Both forms are now accepted, and the link is still copied as `https://meet.google.com/<code>`.
- Fix an older meeting's link being copied instead of the new one in Chromium-based browsers other than Arc and Dia. Every tab was searched for a meeting link, so a meeting tab left open from an earlier call, or restored by the browser, matched first. These browsers now open the meeting in a tab of their own and read the link only from that tab.

## [Safari Web App Support & Per-Profile Open In] - 2026-10-13

- Create meetings directly inside a Google Meet Safari web app (File → Add to Dock) when "Open Meetings In" is set to the PWA. The meeting link is read from the web app's window title ("Meet - <code>") through System Events, so no browser tab is opened and neither the preferred nor the default browser is consulted. A default browser that isn't a supported browser, such as a link router like Finicky, no longer causes "isn't a supported browser" in this mode.
- Detect Safari web apps by their `com.apple.Safari.WebApp.` bundle identifier prefix, alongside the Chromium PWA prefixes.
- Ignore meeting codes already showing in the web app before the command ran, so a meeting window left open from an earlier call is never copied instead of the new one.
- Wait up to 30 seconds for the web app to show its meeting code, regardless of the timeout preference, since Meet takes 6–15+ seconds to get from `/new` to a meeting there. Requires Accessibility permission for Raycast.
- Let each saved profile choose where its meetings open — Preferred Browser, Google Meet PWA, or the extension's Open Meetings In setting — with a new Open In field when adding a profile and a Set Where Meetings Open action on existing ones. Profiles saved before this release keep following the extension setting.

## [Added Aside support] - 2026-09-29

## [Fix Arc Detection] - 2026-08-07

- Fix meeting links never being copied in Arc, which failed by asserting the meeting had opened in Little Arc even when Little Arc was disabled. Arc's `URL of active tab` raises a `-1728` error for perfectly normal, visible windows — right after a tab opens, and whenever the active tab isn't a web page — and returns a URL again milliseconds later. The previous release treated any such error as a Little Arc signature and threw a fatal error, which aborted the entire detection window on the very first poll instead of letting the next one (300ms later) succeed. Arc also enumerates one `window` per space and those entries mirror the same active tab, so a single blip marks every window at once.
- Report an unreadable Arc window as a transient state and keep polling, and surface it only if the detection deadline expires without a single poll ever having read a URL — a lone unreadable sample, even the one crossing the deadline, proves nothing. The error now states what was actually observed ("couldn't read the meeting link from any Arc window") instead of diagnosing Little Arc, which can't be told apart from an ordinary window that never exposed a URL; Little Arc is offered as the likely cause in the recovery text. Adapters refine an expired deadline through a new optional `describeTimeout` hook, so this still beats a bare timeout.
- Mark an empty or `missing value` active-tab URL the same way as an unreadable window, keeping the number of reported entries equal to the number of windows Arc actually has. The System Events cross-check compares against that count, so silently dropping empty entries had been skewing it toward false positives too.
- Read only the active tab of each Arc/Dia window, never the full tab list. Enumerating tabs would match a stale `meet.google.com/xxx-xxxx-xxx` tab left open from an earlier meeting and copy that old link instead of the one just created.

## [Fix Browser Launch] - 2026-08-06

- Fix meetings opening in the wrong application when the chosen browser's name is a substring of another installed app's name. The creation URL was opened by passing the browser's display name to `open()`, which has to match that name back to an application — and `Dia` matches `Obsidian`, so meetings opened in Obsidian, launching it even when it wasn't running. The resolved `Application` is now passed instead, so the exact bundle is opened. The browser's name is still what selects the adapter and addresses the app in AppleScript, which needs the name macOS installs it under.

## [Fix Brave Support] - 2026-08-05

- Fix Brave being rejected with "isn't a supported browser". macOS installs Brave as `Brave Browser.app` and reports it under that name, but the supported-browser list held `Brave`, so the exact-match check added in the previous release failed for it.

## [Reliability Overhaul & PWA Support] - 2026-08-03

- Replace the fixed-delay, unbounded-recursion URL lookup with a single shared `createMeeting` pipeline used by all four commands: it polls for the generated link at a fixed interval with a hard deadline instead of guessing a one-shot sleep, and never casts a missing URL to `string`.
- Search every window (and every tab, where the browser's scripting dictionary supports it) instead of only the active tab of the front window, so a meeting opened in a background tab or a non-frontmost window is still found. Applies to Safari, Chrome and other Chromium-family browsers, and Arc/Dia.
- Validate and normalize every candidate URL (`https`, `meet.google.com`, a real generated meeting code) before copying it, rejecting `/new` and unrelated Meet pages instead of trusting anything containing the text `meet.google.com`.
- Replace the previous "everything is a clipboard error" catch-all with typed, actionable errors (e.g. missing Automation/Accessibility permission, unsupported browser, meeting URL timeout, invalid URL, PWA not installed) shown with recovery instructions; the raw AppleScript error is still logged for development, never shown as the headline message. A failure after the link is already copied (refocus, or opening the PWA) is never reported as if nothing was copied.
- Add an actionable, specific error for Arc's "Air Traffic Control" routing a meeting into a Little Arc window, instead of a generic timeout or a misleading clipboard failure, since Little Arc doesn't expose its URL through Arc's normal scripting interface.
- Add an "Open Meetings In" preference to open meetings in the installed Google Meet PWA. The link is still resolved and copied through a real, scriptable browser first (PWA wrapper apps aren't reliably scriptable across Chrome/Edge/Brave), then opened in the PWA as a convenience; failing to open the PWA never prevents the link from being copied.
- Reinterpret the timeout preference as an overall detection deadline (default raised from 500ms to 8 seconds) rather than a single fixed sleep before one lookup attempt; out-of-range values are clamped instead of silently misbehaving.
- Preserve the clipboard's previous contents when using Firefox's keyboard-driven fallback, restoring them if meeting creation ultimately fails instead of leaving an intermediate URL behind.

## [New Command & Bug Fix] - 2026-04-28

- Add "Create Meet and Refocus with Specified Profile" command — creates a meeting using a selected profile, copies the link, and refocuses the previous app
- A refocus failure (e.g. the keystroke can't be sent) no longer reports a clipboard failure when the link was already copied. Also aligned the profile-list failure toast with the one used by the refocus command for consistency.
- Fix "Couldn't copy to clipboard" error on Dia browser. Dia's AppleScript dictionary rejects the flat `active tab of front window` form used for most Chromium browsers and throws a coercion error. Route Dia through the nested `tell front window` form (previously only used for Arc). Both browsers are from The Browser Company and share the same scripting quirk.
- Fix frontmost-browser detection. The previous `lsappinfo metainfo | grep` approach returned the first supported-browser name found anywhere in the metadata dump, so a background Chrome process or an Electron app whose bundle path contains "Google Chrome Framework" would be reported as the frontmost browser even when a different browser was actually in use. Replaced with a System Events query for the actual frontmost process name.

## [New Command] - 2026-04-12

- Add "Create Meet and Refocus" command that creates a meeting, copies the link, and switches back to your previous app
- Add Dia browser support

## [Improvement] - 2026-02-13

- Make delay configurable by user
- Add support for Zen Browser

## [Improvement] - 2024-10-22

- Add delay before reading meeting URL from browser

## [Improvement] - 2024-07-19

- Change the way to get the URL in some Chromium-based browsers

## [Improvement] - 2024-05-29

- Change the way to get the URL in Arc Browser

## [Bug fix] - 2024-01-05

- Open Arc's location bar before attempting to copy the URL

## [New Preference] - 2023-07-31

- Now it's possible to select a preferred browser, meaning that if you have multiple browsers and want to customize whether it opens on default application or a custom. By default it will always open with the default browser, but you can now override the value on preferences. Don't forget to only choose valid browsers.

FYI: For some reason, as of now, Vivaldi is not being able to be selected, even thought is a valid browser

## [Bug fix] - 2023-07-29

- Sometimes when trying to copy from a browser it didn't copy and also got stuck on `Creating meet...` on Raycast, specially on Firefox and Firefox Developer Edition.
- Copy url now works on Arc Browser as expected. It's also good to point out that it uses the native and default way to copy the URL from the browser using the `cmd + shift + c` combination, for now it only will work with this combination since it's the default one and should be the most used accross users.

## [New Commands] - 2022-10-21

Now it's possible to create multiple profiles and select one of them to start a new google meet call

## [New Additions] - 2022-09-07

When the meet is created, it will copy the generated url to the clipboard. (Not all browsers are supported)

## [Added Google Meet] - 2022-03-06

Initial version code
