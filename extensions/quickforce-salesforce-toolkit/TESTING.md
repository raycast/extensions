# QuickForce Tester Guide

Thanks for helping test QuickForce. This is a Raycast extension for Salesforce admins and developers. It lets you switch orgs, run SOQL, search records, jump to Setup pages, create records, and manage users from Raycast.

## Requirements

- macOS with [Raycast](https://raycast.com/) installed
- [Salesforce CLI](https://developer.salesforce.com/tools/salesforcecli)
- Node.js and npm
- At least one authenticated Salesforce org

Check your Salesforce CLI setup:

```bash
sf --version
sf org list auth
```

If that returns at least one org, QuickForce should be able to see it.

If you do not have an org authenticated yet:

```bash
sf org login web --alias quickforce-test
```

## Install From GitHub

Use whichever clone URL works for your GitHub access.

HTTPS:

```bash
git clone https://github.com/Kel-Antony/quickforce.git
cd quickforce
npm install
npm run dev
```

SSH:

```bash
git clone git@github.com:Kel-Antony/quickforce.git
cd quickforce
npm install
npm run dev
```

Raycast will open the extension in development mode. From Raycast, search for commands such as:

- Manage Salesforce Orgs
- Run SOQL Query
- Search Records
- Setup Quick Access
- Create Record
- Manage Users
- Org Limits in Menu Bar

## Suggested Test Flow

1. Open **Manage Salesforce Orgs** and confirm your authenticated orgs appear.
2. Open an org, Setup, and Developer Console.
3. Run a simple SOQL query:

   ```sql
   SELECT Id, Name FROM Account LIMIT 10
   ```

4. Search records using **Search Records**.
5. Create a test Lead, Task, or Account in a sandbox/dev org.
6. Try **Setup Quick Access** and pin one Setup page.
7. Try **Manage Users** in a sandbox/dev org if you have admin access.
8. Optional: enable **Org Limits in Menu Bar** and confirm limits appear for your default org.
9. Widgets (Raycast 2.16 or later): with the search bar empty, open **Manage Widgets** and add **Org Health**.
   - Org Health shows rings: failed jobs in 24h (green check at 0), API calls, Setup changes today, data storage and file storage, with percentages that match Org Details.
   - Change something in Setup, refresh, and check the Setup changes count goes up. Hover it to see your change; click it to open View Setup Audit Trail.
   - In a widget's settings, set **Org** to another org's alias and confirm the widget switches to it.
   - Set **Org** to a name that doesn't exist and confirm the widget says the org wasn't found.
10. Everyday widgets, in a dev org or sandbox with a few test records:
    - **My Day:** create a Task due yesterday, one due today and an Event today. Confirm the order (overdue in red, event, today's task). Use **Mark Complete** on a task, confirm the prompt, and check it disappears.
    - **Pinned Report:** paste a report ID or link into the **Report** setting. Confirm the totals match the report. Try a report you can't access and a made-up ID.
    - **My Cases:** with a few open cases owned by you, confirm the order (escalated and High priority before others). Right-click the card, choose **Close Case** and a test case, confirm, and check it disappears.
    - **My Deals:** confirm past-due opportunities show first with red rings and amounts. Right-click the card, choose **Push Close Date 1 Week** on a test opportunity, and check the new date in Salesforce.
    - **Pending Approvals:** submit a record for approval with you as approver. Approve from the widget (after the confirmation), then try **Reject with Comment** on another, which should open the Pending Approvals command with the comment form.

11. Raycast AI (needs Raycast Pro or your own AI key): in Raycast AI, type `@quickforce` and try:
    - "Which of my orgs is the default?" (lists your orgs)
    - "How many open opportunities do I have?" (it should describe the object or count with SOQL, and name the org)
    - "Did any Apex jobs fail this week?", "Who changed Setup today?", "How much data storage is used?"
    - First set Settings → AI → Tools → Permissions to **Ask**, so Raycast shows every confirmation. In **Auto** (the default on paid plans) Raycast may skip them; that was seen on 2026-12-13.
    - In a dev org or sandbox: "Create a lead named QF Test AI at QF Test Co". Check the confirmation lists the org and every field, then accept and open the link.
    - "Change that lead's status to Working - Contacted": the confirmation shows the old and new value.
    - Ask it to delete a record: it should say it can't.
    - Production check: with **Allow AI to Change Production Orgs** off, ask for a change in a production org. The confirmation (or, without one, the tool's answer) says it can't run, and nothing changes.

## Safety Notes

- Prefer testing in a sandbox, scratch org, or dev org.
- **Create Record** writes real Salesforce records.
- **Manage Users** includes admin actions. Only use freeze/unfreeze, activate/deactivate, and reset password in an org where you are comfortable testing those actions.
- Opening an org signs you in through a one-time local web server on `127.0.0.1` with a random path. It hands your session to Salesforce's sign-in page, then shuts down within 15 seconds. Nothing is written to disk.

## Feedback Wanted

Please share:

- Did install work on the first try?
- Did QuickForce find your orgs?
- Which commands felt useful?
- Which commands felt confusing?
- Any errors, broken links, or slow screens?
- What would need to change before you used this daily?

Useful details in bug reports:

- macOS version
- Raycast version
- Salesforce CLI version: `sf --version`
- Which command failed
- Screenshot or short screen recording
- Error text from the Raycast toast, if any

## Quick Troubleshooting

If Raycast does not show the extension, make sure `npm run dev` is still running in the Salesforce extension folder.

If no orgs appear, run:

```bash
sf org list auth
```

If an org is missing or expired, log in again:

```bash
sf org login web --alias quickforce-test
```

If a command fails, copy the Raycast error text and run the same Salesforce CLI command in Terminal if one is shown.

## Feedback Template

```text
Name:
macOS version:
Raycast version:
Salesforce CLI version:
Org type tested: sandbox / scratch / dev / production

Install worked? yes / no
Commands tried:
Most useful command:
Most confusing command:
Bugs or errors:
Daily-driver wishlist:
```
