# mxr changelog

## [Clearer alert errors] - {PR_MERGE_DATE}

- See an error message when a flagged message cannot be dismissed.
- Connect to mxr through the published mxr SDK.

## [Needs Attention in Now] - 2026-12-22

- See urgent and important mail at the top of Now, with the reason it was flagged and the total count.
- Dismiss a flagged message from its actions once you have dealt with it.
- See how much unread mail sits outside Now and open the inbox from there.
- See mail that arrived since the last digest in Notices.

## [Brand Icon Update] - 2026-12-21

- Update the extension icon to the new Terminal Mail Primitive mxr logo used across the iOS, macOS, and web apps.

## [Side-by-side replies] - 2026-12-21

- Write replies in a resizable window with the original message, subject and addresses alongside your draft.
- Press Esc to keep editing in Raycast or ⌘⇧E to reopen the window. Set Reply Editor to Raycast Form if you prefer to start there.

## [Remote daemon support] - 2026-12-17

- Read the remote daemon selected by `mxr connect` from `client-connection.json` without running a local mxr daemon on your Mac.
- Verify local workspace identity before taking the own-host local bridge shortcut so an unrelated local daemon cannot override a paired remote mailbox.
- Pin the resolved target and selection generation per active command so switching connections does not mix mailbox data or drafts between workspaces.
- Verify remote readiness and surface actionable errors for revoked, expired, stopping, incompatible, unreachable, or grant-limited connections.
- Hide Open in mxr when a remote host runs bare `mxr serve` without `--public-origin`.
- Sort overdue tasks first and highlight overdue due dates in red across Now, Todos and the Due Soon widget.

## [Initial release] - 2026-12-15

- Search synced email and read conversations in Raycast.
- Add Mail Overview, Your Turn and Due Soon to Root Search.
- Reply to messages, work through tasks and save newsletters for later.
- Copy the latest sign-in code or sync mail without opening a window.
- Open Raycast to start a sync in mxr.
