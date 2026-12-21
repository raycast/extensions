# Deep Work Focus

Save a set of apps and websites as a focus preset, cover every display with art, and run a Shortcut or another Raycast command when your session ends. The timer and blocking continue after you close Raycast.

## Start your first session

Use Raycast on macOS 13 or later. No separate browser extension or account is required for blocking.

1. Open **Start Focus Session**. Choose **Morning Journal** (20 minutes with the Art Curtain), **Deep Work** (150 minutes without it), or **Skip Setup** for a custom session.
2. Review the apps and websites in the form. Both starter presets block Social Media, Messaging, Email, News, and Video & Entertainment. In **Allow** mode, include the browser itself as well as any sites you need.
3. Select **Start Focus Session** when ready. Hold **Escape for three seconds** to hide the curtain while keeping the timer running. Open **Menu Bar Focus Timer** for controls and permission warnings.

## Permissions

App blocking works without extra permissions. For websites, open **Run Setup** from the session form’s Actions menu, or **Check Permissions** during a session. Both actions link to **System Settings → Privacy & Security**.

- **Automation** lets Deep Work Focus read the active tab in a supported browser. Open the browser and choose **Recheck Permissions** (⌘R). Only running, compatible browsers appear. If consent is needed, start a session with website rules and bring the browser forward. Approve the macOS request for each browser you use.
- **Accessibility** lets Deep Work Focus read the website when Automation is unavailable and helps locate browser windows. Firefox and Zen require it. Enable the requester macOS identifies, typically **Deep Work Focus Daemon** or **Raycast**.
- After changing access, switch away from the browser and back, then recheck. An unknown result means the check could not confirm permission. If Deep Work Focus cannot read a URL, the site may remain accessible. App rules still apply.

## Privacy

Session state, goals, rules, and artwork caches stay on your Mac. Deep Work Focus has no external analytics. Optional features have specific data flows.

- **Museum Art** is on by default. The Art Curtain contacts the Art Institute of Chicago and The Met only to search for and download artwork. Searches include the selected theme or custom art prompt. Turn off **Include Museum Artwork** before starting to use local art only.
- **Generate Suggestions** uses Raycast AI when available and sends your category prompt and up to 400 installed app names. If AI is unavailable or fails, suggestions use the local catalog. Review the results before saving. Create a category manually to avoid AI.
- **Hooks** can pass events including your goal to scripts, Shortcuts, and other extensions you enable. Use trusted targets. The optional Markdown log writes to your selected folder, which may sync through another service.

## Commands

| Command | Use it to |
| --- | --- |
| Start Focus Session | Choose a preset or set a goal, duration, rules, and curtain. During a session, edit it, cancel it, or recover the daemon. |
| Toggle Focus Session | Repeat the last session settings or complete a running or paused session with one hotkey. First use defaults to a 25-minute timer. |
| Pause or Resume Focus Session | Suspend or resume the timer and blocking. |
| Complete Focus Session | Finish early and run completion hooks. |
| Manage Focus Categories | Duplicate a built-in group or combine apps and sites in your own category. |
| Manage Presets | Save, edit, or start reusable sessions. |
| Manage Hooks | Connect session events to Raycast commands, deep links, Shortcuts, AppleScript, or shell scripts. |
| Menu Bar Focus Timer | See time, snooze status, blocks, and warnings. Show or hide the curtain. |
| Focus API | Provide cross-extension controls and status, and wake Raycast to process pending events. |

## Browser Limitations

- **Safari, Orion, Chrome, Arc, Brave, Edge, Vivaldi, Helium, and Chromium** support active-tab checks through Automation, with Accessibility as a fallback. This includes Chrome Canary and Chrome for Testing, Brave Beta and Nightly, and Edge Beta and Dev.
- **Firefox** (including Developer Edition and Nightly) and **Zen** require Accessibility to read the address bar.
- For **Chromium web apps** installed by a supported browser, the daemon checks the host browser’s front window and can fall back to the app’s installation URL. The installation URL may differ from the current page.
- If the browser does not expose a URL or permission is denied, a page may remain unblocked.
- The blocker can cover the entire browser window. Use **Snooze** for a five-minute break or **End Session** to finish.
- Internal browser pages (`about:*`, `chrome://*`, `arc://*`, `brave://*`, `edge://*`, `file://*`, extension pages) are intentionally ignored.
- Website patterns accept bare hosts (`x.com`) or HTTP(S) URLs with optional case-sensitive path prefixes (`youtube.com/shorts`). Wildcards (`*`), credentials (`user@host`), and non-HTTP(S) schemes are rejected.
- In **Allow** mode, include your browser's app bundle ID as well as the websites you want to allow, because app rules are evaluated before website rules.

---

## Art Curtain and session logs

Choose an **Art Folder** for local images and set the rotation interval in extension preferences. Presets can override the theme and interval. To log completed and canceled sessions, choose a **Log Folder** and enable **Save Sessions to Markdown**. Each entry in `Deep Work Focus.md` includes the goal, outcome, elapsed time, and block count.

Deep Work Focus is a voluntary focus aid. If session controls stop responding, use **Recover Daemon** in the session form. You can also quit the Deep Work Focus worker in Activity Monitor.

## Hook Trust & Security Model

- All hooks default to **Disabled** and require explicit local opt-in via **Manage Hooks**.
- Only the local UI can create or edit hooks; the cross-extension API cannot read or modify hooks.
- Extension commands receive `EventV1` in `launchContext.event`. The JSON fields are `v`, `eventId`, `sessionId`, `rev`, `at` (Unix milliseconds), `event`, `goal`, `elapsedMs`, and `blockedCount`. Block events also include `resource` (`app` or `site`). The blocked target stays private. Deeplinks open as configured without event data.
- Recursive hooks targeting `aesadde/deep-work-focus` are rejected.
- Shell (`/bin/zsh`), AppleScript (`/usr/bin/osascript`), and Apple Shortcuts (`/usr/bin/shortcuts`) receive the structured `EventV1` JSON on **stdin** with a **10-second timeout**. Deep Work Focus never interpolates goals, URLs, or session fields into script code or deeplinks.
- Each `(eventId, hookId)` execution is claimed atomically before dispatch so crashes never auto-retry ambiguous side effects. Failed and interrupted deliveries appear in **Manage Hooks**.

---

## Local Data, Caching & Cleanup

The helper stores session files privately (`0700` dirs / `0600` files) inside Raycast's extension support directory (`environment.supportPath`, typically `~/Library/Application Support/com.raycast.macos/extensions/deep-work-focus/`):

- `catalog.json`: Categories, presets, and hooks
- `session.json`: Latest session snapshot
- `health.json`: Daemon heartbeat
- `requests/`, `replies/`, `events/`, `hook-claims/`, `api-cache/`: Local IPC and delivery tracking. Resolved API results, replies and completed hook claims are eligible for cleanup after 24 hours. Interrupted claims remain to prevent duplicate side effects.
- `art-cache/`: Cached museum artwork, automatically LRU-evicted above 250 MB

Deep Work Focus never stores browsing history or full visited URLs in events or logs. To remove all local data, ensure no session is running and delete the extension's support directory (and `Deep Work Focus.md` if you enabled Markdown logging).

---

## Museum Art Traffic & Credits

When the curtain is visible and **Include Museum Artwork** is enabled (default on), the daemon fetches public-domain artworks over HTTPS only from:

- **Art Institute of Chicago API** (`api.artic.edu` / `*.artic.edu`) — seeded with *A Sunday on La Grande Jatte — 1884* by Georges Seurat (`27992`, CC0 Public Domain)
- **The Metropolitan Museum of Art Collection API** (`collectionapi.metmuseum.org` / `images.metmuseum.org`) — seeded with *Wheat Field with Cypresses* by Vincent van Gogh (`436535`, CC0 1.0 Open Access)

Downloads are capped at 20 MB and 10 seconds, redirects are strictly validated against museum HTTPS hosts, and images are decoded before caching. When **Include Museum Artwork** is turned **off**, the curtain makes no museum requests.

The offline image is the [Art Institute of Chicago rendition of Seurat’s painting](https://www.artic.edu/artworks/27992/a-sunday-on-la-grande-jatte-1884). See [credits](assets/art/credits.json). With museum art disabled, the curtain uses the selected local folder and falls back to a dark background.

---

## Cross-Extension API (`raycast-cross-extension`)

Keep **Focus API** enabled. It provides session controls and status to other extensions through [`raycast-cross-extension`](https://www.npmjs.com/package/raycast-cross-extension). The daemon also opens `raycast://extensions/aesadde/deep-work-focus/focus-api` without a payload to process pending events, including hooks and Markdown logging.

### 1. Declare Deep Work Focus in your consumer extension's `package.json`

```json
{
  "crossExtensions": ["aesadde/deep-work-focus"]
}
```

### 2. Call `focus-api` from your consumer command

```ts
import { randomUUID } from "node:crypto";
import { LaunchType } from "@raycast/api";
import { crossLaunchCommand } from "raycast-cross-extension";

await crossLaunchCommand(
  {
    ownerOrAuthorName: "aesadde",
    extensionName: "deep-work-focus",
    name: "focus-api",
    type: LaunchType.UserInitiated,
    context: {
      v: 1,
      requestId: randomUUID(),
      action: "start", // "start" | "stop" | "complete" | "cancel" | "toggle" | "pause" | "resume" | "status"
      presetId: "deep-work-150m",
    },
  },
  {
    name: "receive-focus", // Your callback command name
  },
);
```

### 3. Handle the callback in `receive-focus.ts`

```ts
import type { LaunchProps } from "@raycast/api";

export default async function ReceiveFocus(props: LaunchProps<{ launchContext?: { result?: unknown } }>) {
  const result = props.launchContext?.result;
  console.log("Deep Work Focus result:", result);
}
```

Save the request ID before launching, match it in the callback and handle installation errors or an absent callback. On timeout, request status with a new ID before deciding whether to act. Never retry a toggle with a fresh ID without checking the session first.

Responses (`ResultV1`) intentionally exclude goals, rules, scripts, and local file paths, returning only sanitized session status (`id`, `phase`, `endsAt`, `elapsedMs`, `blockedCount`, `snoozeUntil`, `curtainVisible`) or a typed error (`invalid`, `busy`, `stale`, `idle`, `expired`, `permission`, `unavailable`).

---

## Local development

Deep Work Focus runs on macOS 13 or later with Raycast. Building the extension requires Node.js 22.22.2+ and full Xcode 16.3+ with its command line tools selected. Open Xcode once to finish setup.

Both `npm run dev` and `npm run build` compile the daemon from source using Raycast’s Swift tools. The Swift package embeds the permission descriptions from `swift/Resources/Info.plist`. Generated executables stay out of Git.

```bash
npm install
npm run dev
```

To verify a release build, run these commands from the extension directory.

```bash
npm run build
npm test
npx tsc --noEmit
npm run lint
```

For Node tests alone, run `node --experimental-strip-types --test tests/*.test.ts`. Daemon integration tests skip until a Raycast build or SwiftPM debug build exists. Run `bash scripts/test-swift.sh` to check that Swift Testing executes the FocusCore suite.

## License

MIT License — see [`LICENSE`](LICENSE).
