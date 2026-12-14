# QuickForce Changelog

## [Widgets and Raycast AI] - {PR_MERGE_DATE}

### Added

- **Org Health widget** - Rings for failed Apex jobs (batch, queueable, future and scheduled) from the last 24 hours, daily API calls, Setup changes made today (hover for the latest three), and data and file storage. When Salesforce reports an incident or maintenance for your org's instance within the next 48 hours, an alert appears at the top. Trust status comes from Salesforce's public status API and doesn't count against your org's API limits.
- **My Day widget** - Your overdue and due-today tasks and today's events in one card, with **Mark Complete** for tasks.
- **Pinned Report widget** - The totals and top groups of any report you choose, such as pipeline or open cases.
- **Pending Approvals widget** - Approval requests waiting on you or your queues, with Approve and Reject on the card.
- **My Cases widget** - Your open cases, with breached and escalated ones first and time left on the next milestone. Close a case from the card.
- **My Deals widget** - Your open opportunities closing this month, past-due ones first, with their amounts. Push a close date out a week from the card.
- **Ask Raycast AI** - Type `@quickforce` in Raycast AI to ask about your orgs in plain language: run read-only SOQL, describe objects and fields, search and fetch records, look up users and login history, and check limits, failed Apex jobs, Setup changes and Salesforce Trust status. It can also create and update records, freeze or unfreeze users, reset passwords and open pages in Salesforce, with a confirmation that Raycast shows according to your AI permission settings. Changes to production orgs are off unless you turn on **Allow AI to Change Production Orgs**.
- **Pending Approvals command** - Approve or reject with an optional comment. The widget's "with Comment" actions open it.
- Each widget has an **Org** setting to watch a specific org instead of the sf CLI default, by alias, username or QuickForce label.

### Changed

- Updated to Raycast API 2.16, which adds widget support.

### Fixed

- **Windows:** adding an org, logging out, setting the default org and the installed packages list now work. They couldn't start the Salesforce CLI, so Add Org said the CLI wasn't installed even when it was.
- **Reset Password** in Manage Users now works. It failed for every user because it set a field Salesforce doesn't have. It now resets the password the way Setup does, and Salesforce emails the user a link to set a new one.
- The default org is now found when the sf CLI's `target-org` is set to an alias, so dropdowns, the menu bar and widgets pick the right org. Finding it no longer starts the CLI, so lists and widgets load faster.
- **Set as Default Org** in Manage Orgs now uses `⌘ ⇧ D`, as documented, instead of sharing a shortcut with Logout.
- Scratch org expiry tags now show for every scratch org created from a Dev Hub, not only those in the "Scratch Orgs" section.
- Editing an org no longer drops saved settings that aren't on the edit form.
- Org Details now shows Developer Edition orgs as "Developer Edition" instead of "Production".
- Adding an org without the Salesforce CLI installed now says so, with a link to download it.
- **Open in Salesforce** in Search Records and Create Record's recent records now signs you in, so it works without an existing browser session.

## [Store Release] - 2026-08-12

### Changed

- Renamed the extension from ForceCast to **QuickForce**.

### Added

- **Login as User** - Impersonate a user from Manage Users via Salesforce's `servlet.su` endpoint, routed through the authenticated frontdoor bridge. Available for active users only.
- **Org Limits in Menu Bar** - New opt-in menu bar command showing the default org's API and storage limits; disabled by default with no background refresh, so it only fetches when clicked or enabled.
- **Live Picklist Values** - Create Record now fetches real picklist values from the object's describe (cached 24h), falling back to the built-in defaults if unavailable.
- **CSV Export** - Run SOQL Query results can be exported to a CSV file in Downloads or copied to the clipboard as CSV, covering all returned records.

### Security

- Eliminated shell injection across `src/lib/sfdx.ts`: CLI calls now go through `execFile` with argument arrays instead of interpolated shell strings, so user input (search terms, record field values, org identifiers) can no longer be interpreted as shell metacharacters.
- Hardened the frontdoor.jsp POST bridge used to open orgs: HTML-escaped interpolated values, unique per-request temp filenames (`crypto.randomUUID()`), 0600 file permissions, and reliable cleanup even if the browser fails to open.
- Hardened SOQL construction in `searchUsers` (LIKE wildcard escaping) and `getUserLoginHistory` (record ID shape validation).

### Changed

- Replaced CLI spawns with the authenticated `@salesforce/core` `Connection` for all data access (SOQL, SOSL search, org limits, record create, password reset, freeze/unfreeze, scratch org expiration). Queries and searches are now noticeably faster and no longer capped by the CLI's JSON buffer or a temp-file workaround.
- Fixed the org list reshuffling on load; the list now renders fully sorted on first paint, with scratch org expiration dates loaded (and cached) in the background.
- Added cross-command actions: jump from an org in Manage Salesforce Orgs straight into Org Details, a pre-filled SOQL query, or a pre-scoped Setup page list.
- SOQL results now show a detail pane instead of pushing to a separate view; Search Records and Setup Quick Links support creating quicklinks; org dropdowns remember your last selection.
- Replaced the free-text hex color field for org customization with a preset color picker.
- Fixed several bugs: favorited SOQL queries losing their org, record links pointing at malformed URLs instead of the Lightning record view, and a duplicated `OrgMetadata` type.

## [1.0.0] - 2026-03-04

### Added

- **Manage Salesforce Orgs** - List all authenticated orgs with custom labels, colors, and sections. Recently used orgs float to the top.
- **Org Details** - Comprehensive org dashboard: API limits with color-coded usage indicators, current user context, installed packages, org edition and type.
- **Run SOQL Query** - Execute SOQL queries with full history and favorites management. Auto-saves last 50 queries, supports starring favorites and loading saved queries.
- **Search Records** - Global SOSL search across Accounts, Contacts, Opportunities, Leads, and Cases.
- **Manage Users** - Search and manage Salesforce users. View login history, reset passwords, freeze/unfreeze accounts.
- **Setup Quick Links** - Instantly navigate to 40+ Salesforce Setup pages. Pin favorites and track recently accessed pages.
- **Create Record** - Create Leads, Contacts, Accounts, Opportunities, Cases, and Tasks without opening a browser.
