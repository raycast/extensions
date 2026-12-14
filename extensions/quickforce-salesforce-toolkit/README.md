# QuickForce

Keyboard-driven Salesforce toolkit for developers and admins. Eight commands and six widgets covering the most common org management, data access, and admin tasks, all without opening a browser.

## Screenshots

| Org management                                                                       | Manage users                                                                |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| ![Manage Salesforce Orgs](./media/screenshots/04-quickforce-manage-orgs-actions.jpg) | ![Manage Users](./media/screenshots/03-quickforce-manage-users-actions.jpg) |

| SOQL query                                                                      | Setup quick access                                                              |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| ![Run SOQL Query](./media/screenshots/10-quickforce-run-soql-account-query.jpg) | ![Setup Quick Access](./media/screenshots/09-quickforce-setup-quick-access.jpg) |

| Search records                                                                  | Create records                                                              |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| ![Search Records](./media/screenshots/08-quickforce-search-records-actions.jpg) | ![Create Record](./media/screenshots/07-quickforce-create-record-types.jpg) |

## Requirements

- [Raycast](https://raycast.com/)
- [Salesforce CLI](https://developer.salesforce.com/tools/salesforcecli) installed and authenticated with at least one org

Verify your setup before installing:

```bash
sf org list auth
```

If that returns your orgs, you're ready.

To authenticate a new Salesforce org, run:

```bash
sf org login web
```

QuickForce reads the orgs already authenticated through the Salesforce CLI. It does not ask for or store Salesforce passwords.

---

## Commands

### Manage Salesforce Orgs

Lists all your authenticated orgs. Recently used orgs sort to the top automatically. Customize each org with a label, color, and section to keep things organized across multiple clients or environments.

| Action                 | Shortcut |
| ---------------------- | -------- |
| Open org               | `↵`      |
| Open Setup             | `⌘ S`    |
| Open Developer Console | `⌘ D`    |
| Open Lightning Home    | `⌘ H`    |
| Copy username          | `⌘ C`    |
| Copy Org ID            | `⌘ ⇧ C`  |
| Copy instance URL      | `⌥ C`    |
| Set as default org     | `⌘ ⇧ D`  |
| Logout                 | `⌃ X`    |

Scratch org expiration dates are shown automatically when detected.

---

### Org Details

Pulls org limits, current user info, and installed packages for any org. Each section loads independently, so a failed API call in one area does not block the rest.

- API limits with color-coded usage (green below 70%, orange 70-89%, red 90%+)
- Org edition and type (Production, Sandbox, Scratch, Developer Edition)
- Current user profile and role
- All installed managed and unmanaged packages

---

### Run SOQL Query

Run any SOQL query against a selected org. Every query is saved to history automatically.

- History stores the last 50 queries
- Star queries as favorites for fast reuse
- Label saved queries so they are easy to find later
- Copy results as JSON or copy individual record IDs

| Action              | Shortcut |
| ------------------- | -------- |
| Copy result as JSON | `⌘ C`    |
| Copy record ID      | `⌘ I`    |
| Save to favorites   | `⌘ S`    |
| View query history  | `⌘ H`    |

---

### Search Records

Global search across Accounts, Contacts, Opportunities, Leads, and Cases. Type at least two characters and select a result to open the record directly in Salesforce.

---

### Manage Users

Search users by name, email, or username. View login history and run admin actions directly.

- Last 20 login attempts with IP, browser, and platform
- Reset password (Salesforce emails the user a link to set a new one; needs the Author Apex permission)
- Freeze or unfreeze login access
- Activate or deactivate user records

| Action                         | Shortcut |
| ------------------------------ | -------- |
| View details and login history | `↵`      |
| Freeze / Unfreeze              | `⌘ F`    |
| Activate / Deactivate          | `⌘ ⇧ A`  |
| Reset password                 | `⌘ R`    |
| Copy user ID                   | `⌘ I`    |
| Copy username                  | `⌘ U`    |
| Copy email                     | `⌘ E`    |

---

### Setup Quick Links

Jump to any Salesforce Setup page without clicking through menus. 34 pages pre-configured across ten categories.

**Categories:** Administration, Objects and Fields, Automation, Security, Development, Integrations, Data Management, Email Administration, Company Settings, Apps

- Search by page name or keyword
- Pin pages you access often
- Last 10 visited pages tracked automatically

| Action             | Shortcut |
| ------------------ | -------- |
| Open in Salesforce | `↵`      |
| Pin / Unpin        | `⌘ P`    |
| Copy path          | `⌘ C`    |

---

### Create Record

Create common Salesforce records without opening a browser. Supports Lead, Contact, Account, Opportunity, Case, and Task. Required fields are validated before submission, and the last 20 created records are tracked for quick reference.

### Pending Approvals

Approval requests waiting on you or your queues, oldest first. Approve or reject in one keystroke, or add a comment first (a reason is required when rejecting with a comment). Every decision asks for confirmation before it's sent. Flow-based approvals are listed too, and open in Salesforce to decide.

---

## Widgets

Widgets show at the top of Raycast's root search when the search bar is empty. Add them with **Manage Widgets** (Raycast 2.16 or later). Each widget has an **Org** setting: leave it blank to follow your sf CLI default org, or enter an alias, username or the label you gave the org in QuickForce to watch a specific org.

### Org Health

Your org at a glance, as rings: failed Apex jobs from the last 24 hours (red with a count, or a green check when all is well), daily API calls used, how many Setup changes people made today, and data and file storage used. Rings turn orange at 70% and red at 90%. If Salesforce reports an incident or upcoming maintenance for your org's instance, a warning ring comes first, linking to Salesforce Trust. It still shows when your org itself can't be reached during an outage, next to an "Org unreachable" ring. Click a ring to open Apex Jobs, Setup Audit Trail or the matching Setup page. Hover the Setup changes ring to see the latest three and who made them. Rings are ranked by how serious they are (an outage, failed jobs or a nearly full limit first, then warnings, then today's Setup changes), so a small card, which shows one ring at a time, leads with the most urgent.

### My Day

Your overdue and due-today tasks and today's events, in one card: overdue tasks first in red, then events by time, then today's tasks. Click to open the record, signed in. **Mark Complete** closes a task after asking you to confirm.

### Pinned Report

The totals of any report you choose: pipeline, case backlog, lead volume, anything you already have a report for. Paste the report's ID or link into the widget's **Report** setting. Summary reports also show their top groups. Each refresh runs the report, which counts towards your org's report usage (at most four runs an hour while Raycast is closed).

### Pending Approvals

Approval requests waiting on you, oldest first. Approve or Reject straight from the card, after a confirmation, or choose **Approve with Comment** or **Reject with Comment** to open the Pending Approvals command with a comment box.

### My Cases

Your open cases, marked with speech bubbles: breached service milestones first in red, then escalated ones and those due within two hours in orange, then the oldest. The right side shows the time left on the next milestone, or the case's age if your org doesn't use milestones. Click to open the case. **Close Case** sets it to your org's closed status after asking you to confirm.

### My Deals

Your open opportunities closing this month, marked with coins: past-due ones first in red and those closing this week in blue, each with its amount. Click to open the opportunity. **Push Close Date 1 Week** moves the close date a week out after asking you to confirm.

When a card shows several rows, right-click it and pick the action, then the record: Close Case, Push Close Date, Mark Complete, Approve and Reject each list the records on the card.

All widgets refresh about every 15 minutes while Raycast is closed. Org Health and Pinned Report only read from your org. My Day, My Cases, My Deals and Pending Approvals only change something when you click Mark Complete, Close Case, Push Close Date, Approve or Reject and confirm. Org Health's failed jobs and Setup changes need the "View Setup and Configuration" permission.

---

## Ask Raycast AI

QuickForce gives Raycast AI tools to look things up in your orgs. Type `@quickforce` in Raycast AI and ask in plain language:

- "How many open opportunities over 50k close this quarter?"
- "What fields on Case relate to SLA?"
- "Did any batch jobs fail in my sandbox today?"
- "Who changed Setup this week?"
- "Is Salesforce having issues on my org's instance?"
- "When did Jane last log in, and did it fail?"
- "Create a lead for Jane Doe at Acme in my sandbox"
- "Set case 00001039 to Low priority"
- "Freeze the user john@acme.com in my sandbox"

The tools list your orgs, find objects and fields, run SOQL (including Tooling API queries), search and fetch records, look up users and their logins, and check limits, failed Apex jobs, Setup changes and Salesforce Trust. Name an org ("in prod", "in my sandbox") or leave it out to use your default org; answers always say which org they came from.

It can also make small changes: create and update records, freeze or unfreeze users, reset a user's password, and open a record or Setup page in your browser. Each change comes with a confirmation showing the org, the record and each field's old and new value. **Whether Raycast shows it depends on your Raycast AI permissions** (Settings → AI → Tools): in **Auto**, the default on paid plans, Raycast decides when to ask and may run a change without asking. To be asked before every change, set Permissions to **Ask**, or add an Auto-review rule that asks first for QuickForce. AI can't delete records, deploy, run Apex or change permissions.

**Production orgs are protected:** AI can't change them unless you turn on **Allow AI to Change Production Orgs** in QuickForce's extension settings. Sandboxes, scratch orgs and Developer Edition orgs work right away. When an org's type can't be checked, it's treated as production.

Queries must be a single `SELECT` and return at most 200 rows. The tools use the same sf CLI logins as everything else, so no new sign-in is needed. Using AI extensions needs Raycast Pro or your own AI provider key.

---

## Troubleshooting

**No orgs found**

Run `sf org list auth` in your terminal. If your orgs appear there but not in QuickForce, restart Raycast with `⌘ Q` and reopen.

**Auth error when opening an org**

The session token may have expired. Run `sf org display --target-org <username>` to check, then log out and back in using the Logout action in Manage Orgs.

**SOQL query returns fewer records than expected**

QuickForce fetches results directly from the Salesforce API, which returns up to ~2,000 records per batch. Add a `LIMIT` clause to scope large queries, or narrow the `WHERE` filter.

**Search returns no results**

Search requires at least two characters and only works on SOSL-indexed fields. If a custom object or field is not returning results, check whether the field is indexed in Salesforce Setup.

---

## Contributing

Bug reports, feature requests, and pull requests are welcome. Run `npm run fix-lint` before submitting a PR.

## License

MIT
