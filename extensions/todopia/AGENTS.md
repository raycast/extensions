# integrations/raycast

- **What:** the todopia Raycast extension ([spec](../../docs/specs/2026-12-16-raycast-extension-design.md),
  [ADR 0080](../../docs/adr/0080-raycast-extension.md)). One command, **Quick Add Task**
  (`src/quick-add-task.tsx`, a `view` list: the search bar is the input, ↵ adds, ⌘↵ adds with notes; it sends the
  queue when it opens, lists what waits with Send Now, and shows the hotkey hint — ⌘⇧A, like TickTick — once after
  the first task added, `hotkey-hint-shown` in LocalStorage). No background command: the owner wanted one command
  (revision 2). One preference, **Server** (default `https://todopia.app`).
- **Standalone:** an npm package (the Raycast Store requires npm and `package-lock.json`), MIT (`LICENSE`; the icon
  is excluded: `LICENSE-ASSETS`). Imports nothing from `web/`, `server/` or `proto/`; nothing imports it. Its gate is
  `make check-raycast` (vitest, `ray build`, `ray lint`), not part of `make check` or hosted CI.
- **Layout:** `src/lib/` is plain TypeScript tested in Node (`*.test.ts`, vitest; `fake.test-util.ts` is a fake
  todopia behind `fetch` and LocalStorage as a Map); only `src/lib/raycast.ts` and the two commands import
  `@raycast/api`.
  - `capture.ts` — a capture (title trimmed, runs of spaces one, cut to 500 code points; notes) and its
    `create_tasks` arguments (one task, no list: the Inbox).
  - `queue.ts` — the queue in LocalStorage, one key per capture (`capture:<id>`), and the lease (`lease`, 30 s).
  - `mcp.ts` — one stateless JSON-RPC `tools/call` to `{server}/mcp`; `mayHaveArrived` (which failures may have made
    a change).
  - `auth.ts` — the token requests (form-encoded, `resource` = `{server}/mcp`), the refresh, the sign-in through the
    `Authorizer` (Raycast's PKCE client with `RedirectMethod.ClientIdMetadataDocument`).
  - `send.ts` — sending the queue (below). `words.ts` — the HUD's words.
- **Invariants:**
  - **No lost capture.** Quick Add stores the capture before anything else; a capture leaves the queue only when
    todopia answered that it has it (`done` non-empty), or when a run the person started handed a refused one to
    `onRefused` (the clipboard) first. The quiet run when Quick Add opens never opens a sign-in and never drops a capture.
  - **Never sent twice.** One run sends at a time (the lease). A capture is marked `sentAt` before its first send
    that may arrive; the mark is cleared when todopia answers or the failure proves nothing left the Mac
    (`mayHaveArrived` false). A marked capture is checked with `find_tasks` before it is sent again: a task of exactly
    its title whose UUIDv7 id is no older than `SKEW_MS` (5 min) before `sentAt` means it arrived.
  - **One capture, one call** (the tool refuses a whole call for one bad item).
  - The tool's refusals are told apart by todopia's own words (`server/internal/assistants/tools`: `errViewOnly`,
    `errPaymentRequired`, `errInternal`, `tooMany`): those keep the capture and stop the run; any other refusal is
    about the capture. A change of those words on the server must change `send.ts` too.
- **Non-obvious:**
  - The client id is Raycast's own document (`auth.ts` `CLIENT_ID` = `OAuth.clientIdMetadataDocument`), the same for
    every Raycast extension: todopia shows it as "Raycast", an app on this computer, and every sign-in is its own
    grant. `server/internal/api/mcpapi/raycast_integration_test.go` pins the document as served on 2026-12-16.
  - `ray lint` checks `author` against raycast.com: it is the owner's Raycast username (`dima_hinev`). The title stays lowercase
    "todopia" (its warning is expected: the Store allows lowercase brand names).
  - Store submission (`npm run publish`: a pull request to `raycast/extensions` from the owner's GitHub) and the
    screenshots (`metadata/`, 2000×1250, Raycast's Capture Window with "Save to Metadata") are the owner's steps.
