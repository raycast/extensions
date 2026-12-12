# Bellhop architecture

Bellhop has three execution environments. Raycast renders interactive commands and Root Search cards. Node handles local storage, policy and subprocesses. A short-lived Swift helper renders feedback on macOS. Only the clear command path can apply a deletion plan.

## Code map

| Boundary | Files | Responsibility |
| --- | --- | --- |
| Command coordinator | `src/clear-notifications.ts`, `src/feedback.ts` | First-use disclosure, scope selection, serialization, result and fallback |
| App views | `src/clear-notifications-by-app.tsx`, `src/app-selection.tsx`, `src/notification-groups.tsx` | Selection, review, explicit overrides and group changes |
| Scope and storage | `src/lib/identifiers.ts`, `rules.ts`, `groups.ts` and their Raycast adapters | Stable keys, versioned documents, stale-edit detection |
| Store engine | `src/lib/engine.ts`, `database.ts`, `remote-store.ts` | Preflight, database statement, guarded archive replacement, combined report |
| Process boundary | `src/lib/exec.ts`, `services.ts`, `lock.ts` | Argument vectors, deadlines, per-session launchd labels and writer exclusion |
| Widgets | `src/widgets/`, `src/widget-support.ts`, `src/lib/widget-settings.ts` | Read-only snapshots, visibility, presentation and action callbacks |
| Reports | `src/lib/statistics.ts`, `insights.ts`, `breakdown.ts` | Calendar windows, totals, last result and panel frames |
| Native presentation | `src/lib/panel.ts`, `src/summary-panel.ts`, `BellhopPanel/` | Process lifetime, JSON frames, native window and accessibility |

## Scope and protection

Each source has a bundle identifier, possibly empty. The database can contain multiple app IDs for differently cased identifiers. Case-insensitive comparison joins them for display and targeting. Names, file icons and paths are presentation data. They never become SQL identifiers or match expressions.

An omitted selection permits a general clear with exclusions. An explicit empty list selects nothing. The direct single-app and reviewed multi-app commands can override a standing rule. The favorite command and saved-group review always apply protection. A review intersects the confirmed identifiers with the current group and current rules. A changed group causes an error before mutation.

Before an ordinary clear, Bellhop asks once for an acknowledgement and stores a version marker. The current app is resolved before presenting any prompt. The coordinator acquires a nonblocking file lock with `lockf` on an inherited descriptor. A competing operation gets a busy result. Closing the descriptor in `finally` or terminating the process releases the kernel lock. The lock file itself can remain. The lock serializes Bellhop commands, not macOS or other programs.

## Store protocol

1. Locate the database under `~/Library/Group Containers/group.com.apple.usernoted/db2/db`. Only an absent path permits the fallback under `getconf DARWIN_USER_DIR`. Access denial never triggers a broader search.
2. Inspect the recognized tables in read-only SQLite mode while scanning the delivered archives under the current account’s UserNotifications group container. For ordinary clear targets, verify directory access and the binary plist header. Skip hidden directories and symbolic links. A header match is not a full archive decode.
3. Require a recognized record key and an app key. App-scoped clears additionally require an identifier mapping. Age mode requires delivery timestamps and usable keys for every participating list table.
4. Pass app filters to the SQLite CLI as bound values. JSON arrays travel as hex-encoded blobs through `.parameter` and are cast to text only inside the statement. Trigger definitions cannot use host parameters directly, so the trigger reads the checked row through `NEW`. Missing parameters cannot fire the trigger. The CLI’s temporary parameter table must survive until execution.
5. An insertion into a temporary table fires one trigger. That trigger records counts, deletes the scoped rows from `record`, `delivered` and `displayed`, counts remaining records and writes a completion marker. A later WAL checkpoint is best effort. The marker distinguishes a confirmed deletion from a failed script even on SQLite clients that continue after errors. No other persistent tables are targeted.
6. After database success or confirmed absence, replace the selected archives. With backups enabled, copy each to a restricted directory before replacement. Retain only the latest five Bellhop backup runs. Each replacement uses a same-directory temporary file and atomic rename. Recheck file identity, size and modification time immediately before rename.
7. Refresh the visible notification list after changes. A full refresh also restarts the account’s two background agents. Refresh timings and status are recorded independently of store outcomes.

### Limits of atomicity

The database statement is atomic. SQLite and the filesystem do not share a transaction. A filesystem race can still occur between the last check and rename. Each failure is surfaced rather than retried automatically. A new delivery after the statement can legitimately remain visible. If the CLI loses its output after a commit, the outcome can be uncertain. Inspect the stores before deciding whether to retry. Missing permission, a busy database and unreadable archives must never be reported as an empty inbox.

Age mode first materializes the eligible app IDs inside the same trigger. Every delivery for a case-insensitive identifier must have a valid timestamp strictly before the cutoff. Unattributed records and apps with pending archives are excluded. No archive is rewritten in age mode. This avoids deleting the bookkeeping for a mixed-age group.

### Refresh behavior

A full refresh targets `com.apple.notificationcenterui.agent`, `com.apple.UserNotificationCenterAgent` and `com.apple.usernoted` under the current GUI domain. The final request sends SIGTERM to the specific keep-alive service. No command opens Notification Center or scripts the menu bar. A successful launchd request confirms acceptance of the request, not the instant the screen repaints.

macOS throttles repeated background restarts. For 11 seconds after a successful full refresh, a changed store only needs a UI refresh under the default policy. An empty repeat is skipped. UI-only success does not extend the window. Failure, an invalid clock or a missing cache entry forces the conservative path on the next applicable clear. A general clear outside the window refreshes even when empty to handle stale UI state.

## Persisted data

| Key or location | Contents | Recovery |
| --- | --- | --- |
| `clear-disclosure-v1` | First-clear acknowledgement | A failed write stops the operation |
| `kept-apps` | Original string array or version 2 rules with exclusive expiration times | Invalid rules block general clears and ordinary edits |
| `notification-groups-v1` | Named app lists, stable IDs, optional favorite | Reset rechecks malformed data after confirmation |
| `bellhop-widget-v1` | Pin order, hidden identifiers and display options | Invalid data shows a recovery action, never an unrestricted list |
| `notification-statistics-v1` | Lifetime counts, daily buckets, replay and timing | Retain undated counts, pause or explicitly reset |
| Raycast cache | Installed app display names, last completed full refresh time | Rebuild display data or perform a full refresh |
| Extension support folder | Lock file and optional raw delivery archives | Disabling backups leaves existing copies intact |

Rule expiration uses an absolute timestamp. “Until tomorrow” is the next local midnight, including daylight-saving transitions. Batch edits extend existing rules. The app list and group screens schedule a single revalidation at the nearest expiration.

## Root Search cards

The Notifications and Counts widgets read only aggregate metadata. Apply the selected audience and hidden list before computing totals or truncating the card. Quiet pins can remain visible at zero. An archive-only sender has an unknown count. Such a source contributes a lower bound, never a fabricated number or ratio. A missing group and an empty pinned set both stay empty.

The Activity widget reads statistics only. It never queries macOS notification stores. A widget snapshot completes with `isLoading={false}`, including errors. Timers stop when the component unmounts. Only explicit action callbacks can save display preferences or open another view. A launch context may prefill an app search and cannot trigger deletion. Raycast controls card sizes and caches the last rendered snapshot.

## Native feedback

The Raycast CLI discovers `BellhopPanel/Package.swift` through the Swift import in `src/summary-panel.ts`. It compiles the single executable into the generated `assets/compiled_raycast_swift/` directory. The executable has no package dependencies. The TypeScript bridge uses stdin rather than putting private identifiers in process arguments.

A normal invocation receives one UTF-8 JSON frame. A slow clear uses `--live`, a pending frame, a newline, and a final frame. The helper validates the wire size, row count, text lengths, enum values and chart series. It emits only `pending` and `ready` acknowledgements. Invalid input exits without displaying a result. The caller falls back to one compact HUD if the helper fails. That fallback cannot replay a mutation.

AppKit owns one non-activating, mouse-transparent panel. SwiftUI renders the model inside it. New panels supersede old ones using a distributed notification containing only the process ID. A deadline prevents an abandoned progress presentation from persisting. The test renderer uses a flat surface without sampling the desktop.
