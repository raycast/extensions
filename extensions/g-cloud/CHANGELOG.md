# Google Cloud CLI Changelog

## [Add Cloud Composer] - {PR_MERGE_DATE}

- Added **Cloud Composer** (managed Airflow) to the service hub. Composer support is read-only: it never triggers, clears, pauses or edits anything
- Browse environments in the selected project and drill into DAGs, runs, task instances (mapped tasks are grouped), task logs (tail, errors only, tries) and XCom links. A task log that Airflow returned only in part is marked partial
- Switch project from the environment list and the DAG, run, task, failure, import error, performance and dataset lists with **Switch Project…** or the project dropdown; both use the hub's project list and selection
- Filter with search-bar tokens such as `env:` `dag:` `task:` `tag:` `owner:` `is:failed` `is:paused`; prefix a token with `-` to negate it
- View DAG and task performance history (p50/p90 duration charts, slow-run flags, a state grid, slowest tasks), recent failures, import errors and environment discovery across projects. Recent failures include runs that started before the window and failed inside it. A slow-run warning waits until the latest run has finished
- Empty and error states offer **Refresh**, **Retry** and **Switch Project…**. When the search hides every row, the list says how many are hidden and offers **Clear Filters**. Partial results (a capped failure list or task history, an unreadable dataset queue, DAGs whose latest run could not be read) are marked as incomplete, and a failed refresh is shown next to the results it left in place. Environments that cannot be browsed (not running, Composer 1, or Airflow 3) say why instead of opening
- Explore Airflow dataset (data-aware scheduling) lineage as lists, a graph drawn inside Raycast, or an interactive browser diagram
- Use **Save as Quicklink** to reopen any environment, DAG, run, task log (with the selected try) or lineage graph directly. A link to a project you have not used before asks for confirmation before opening it, and the project then counts as recently used
- Browse several projects at once: Composer lists environments in the current project plus your pinned projects, and DAG, failure and performance views span them. Pin or unpin a project from any environment. Views left open from a project you switched away from stop querying and offer **Switch Project…**
- The hub now selects the active gcloud configuration's project when no project has been chosen yet, instead of showing "No project selected"

## [Cross-Platform Keyboard Shortcuts] - 2026-11-30

- Switched actions to Raycast's common shortcuts wherever one fits (Open, Open With, New, Refresh, Copy, Copy Name, Duplicate, Remove), so they follow each platform's bindings
- Delete and remove actions now all use the common Remove shortcut (`⌃X` on macOS, `Ctrl+D` on Windows), and the "Copy … Name" actions use Copy Name (`⌘⌥C`)
- Gave every remaining shortcut an explicit Windows binding
- Moved **Clear Cache** off `⌘⇧C`, which is the copy shortcut, to `⌘⇧⌫`, and **Enable/Disable Service** to `⌘⇧E`
- Removed shortcuts that Raycast reserves and ignores (`⌘K` and `⌘Esc` on Cancel, `⌘⏎` on the file picker's submit) and the `⌘⇧C` Cancel shortcut in the bucket forms; Esc still cancels

## [Update Raycast API] - 2026-11-30

- Updated `@raycast/api` to 2.14.1 and `@raycast/utils` to 2.3.3, with `@types/node` and `@types/react` matching the Raycast 2 extension template
- Fixed a TypeScript error in the Hub's service counts that stopped the extension from building

## [Add Artifact Registry] - 2026-11-27

- Added **Artifact Registry** to the service hub — browse repositories across all regions with format, mode, and total size
- Added a **Docker Images** browser grouped by image name with All / Tagged / Untagged filtering, image details, copy actions for tagged pull URIs, digest URIs, and `docker pull` commands, and confirmed image deletion
- Added a **Packages & Versions** browser for non-Docker repositories (npm, Python, Maven, Go, APT, YUM, Generic) with version copy and confirmed deletion
- Added copy actions for repository registry URIs and `gcloud auth configure-docker` commands

## [Add Quick Access Recent Resources & Pinned Projects] - 2026-11-27

- Populated the Hub's **Quick Access** section automatically as you open VMs, Storage buckets, Cloud Run services, Cloud Functions, Cloud SQL instances, secrets, and VPC networks
- Added direct deep-linking from Quick Access into Storage buckets and Secret details, plus actions to remove individual items or clear Quick Access
- Added **Pinned Projects** so favorite projects stay pinned at the top of project dropdowns (with `Cmd+.` to pin/unpin the current project and a searchable **Manage Pinned Projects** view)

## [Fix Navigation, Project Switching & Config Cache Invalidation] - 2026-11-27

- Fixed Hub navigation to push service views onto the navigation stack so pressing Escape returns to the Hub instead of closing Raycast
- Fixed in-service project switching across all services to stay in the current service and sync the selected project with the Hub
- Cleared cached OAuth tokens, command results, auth state, and project caches (including `~/.raycast-gcloud-prefs.json`) when activating a named gcloud configuration or switching accounts, and synced the activated configuration's project

## [Delete Compute Engine Instances] - 2026-11-17

- Added a destructive action to permanently delete Compute Engine VM instances from the instance list or detail view
- Added confirmation and operation-status feedback, including a warning that auto-delete disks are also removed

## [Compute Engine Lifecycle Fixes] - 2026-09-23

- Fixed Compute Engine lifecycle actions to use state-aware verbs, including resuming suspended instances instead of trying to start them
- Added Compute Engine suspend and restart actions, improved transitional state handling, and refreshed instance detail state after power actions

## [Fix Silent Empty Lists When gcloud Credentials Expire] - 2026-09-09

- Fixed an expired gcloud session being treated as authenticated. `gcloud auth list` keeps reporting an account as `ACTIVE` after its refresh token has expired, so the extension stayed on the hub and every list — including the project dropdown — silently came back empty with no explanation. It now confirms the credentials still work and shows a **Session Expired** screen wired to the existing sign-in action. Failures that are not credential-related (a timeout, a network blip) are left alone so they still surface as real errors.

## [Add Cloud SQL] - 2026-09-09

### New Features
- Added **Cloud SQL** to the service hub — browse instances with engine, machine type, region, high-availability and running state
- Added an instance detail view covering connectivity (connection name, IP addresses, authorized networks, SSL mode), backup configuration, and the maintenance window
- Added per-instance **databases** and **users** listings, and a **backups** view that lists backup runs and can trigger an on-demand backup with a custom description
- Added copy actions for the instance name, connection name, public IP, and a ready-to-run `gcloud sql connect` command

## [Fix Empty Project Dropdown on Accounts with Many Projects] - 2026-09-02

- Fixed the project dropdown showing "No projects found" when `gcloud projects list` output exceeds 1 MB (roughly 3,500+ projects). `getProjects` relied on Node's default `execFile` `maxBuffer`, so the process was killed with `ERR_CHILD_PROCESS_STDIO_MAXBUFFER` and the rejection was swallowed into an empty list. It now passes an explicit 64 MiB `maxBuffer`.

## [1.1.0] - 2026-04-16

### New Features
- Added **Settings & Configuration** command — list, switch, create, duplicate, and delete named gcloud configurations
- Added **Open Logs in IDE** action — exports visible log entries to a file and opens in your preferred editor
- Added **time range filter** for Logging — filter by last 15 min, 1h, 6h, 24h, or 7 days
- Added **Default Region** preference — pre-fills region in all create forms
- Added **Default IDE** app picker preference

### Improvements
- Friendlier error messages with actionable hints across all service views
- Cache eviction (max 200 entries) prevents unbounded memory growth
- Timeouts on all gcloud CLI calls prevent UI hangs
- Reduced auth/project cache TTL from 72 hours to 6 hours for fresher state
- Config name validation to prevent invalid characters
- Log search now filters client-side for faster, more predictable results — trades full server-side corpus search for instant filtering of the fetched entries
- Retry backoff now uses jitter to avoid thundering herd
- Safe JSON parsing — malformed gcloud output no longer crashes the extension

### Bug Fixes
- Fixed configuration activation failing when gcloud emits project-mismatch warnings
- Fixed configuration creation failing on retry after partial success
- Fixed Cloud Functions and Storage views not refetching when project changes
- Fixed reserved Raycast keyboard shortcuts (Cmd+A, Cmd+Delete) causing warnings
- Removed unused static regionsCache from NetworkService
- Fixed N+1 API calls in ServiceHubService.isServiceEnabled

## [1.0.4] - 2026-02-10
- Fixed JS heap out-of-memory crash in index command by limiting API response payloads
- Deduplicated IAM policy modification logic into a single reusable method
- Removed dead code, orphaned files, and unused `dotenv` dependency

## [1.0.3] - 2026-01-13
- Added Cloud Shell SSH connection action across all views
- Added keyboard shortcut (Cmd+Opt+S) to copy Cloud Shell connection command
- Improved action component error handling and input validation

## [1.0.2] - 2026-01-05
- Added Cloud Functions v2 service with Gen 2 support
- Added function invocation from Raycast with live response
- Added function creation form with streaming deployment logs
- Added ApiErrorView for consistent API error handling across services
- Improved service consistency and error handling patterns
- Improved IAMService, SecretManagerService, CloudBuildService, ComputeService

## [1.0.1] - 2025-12-28
- Added optimistic UI updates for VM start/stop actions
- Fixed Streamer Mode not hiding "Copy Latest Value" action in Secrets list
- Fixed Streamer Mode toggle not updating secret value display in real-time
- Allow copying secrets even when Streamer Mode is enabled (display remains masked)
- Redesigned Secret detail view to match design patterns (metadata sidebar, tables)

## [1.0.0] - 2025-12-15
- Added Streamer Mode - hide sensitive data (emails, IPs, secrets) with Cmd+Shift+H
- Added Windows compatibility
- Added Cloud Run service support
- Added Cloud Logging service support
- Added Doctor view for diagnostics and troubleshooting gcloud setup
- Added REST API layer for faster performance
- Added gcloud CLI auto-detection - no more manual path configuration required
- Removed redundant per-service commands, improving ergonomics
- Improved error handling
- Improved UI and date formatting

## [0.1.32] - 2025-07-08
- Add Secret Manager command for managing Google Cloud secrets
- Add secure secret value viewing with confirmation dialogs
- Add version management for secrets (create, enable, disable, destroy)
- Add search and filtering capabilities for secrets

## [0.1.31] - 2025-03-24
- feature: Commands for each service.
- feature: QuickSwitcher, quick switch between projects inside same service.
- fix: Storage Service now retrieves folders and sub-folders.

## [0.1.30] - 2025-02-10
- fix: SDK path now is not using Homebrew default path, allowing users to have full control.

## [0.1.29] - 2025-02-04
- Initial release
- Google Cloud IAM management features
- Cloud Storage management features
- Support for viewing and managing cloud resources
- Network Service management features
- Compute Service management features
- Error recovery and retry mechanisms features
