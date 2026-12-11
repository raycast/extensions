# ConstellaWP

Check your WordPress fleet from Raycast: search your sites, see what needs updating and what is vulnerable, run backups and updates, follow them to the end, and jump to the right page of the ConstellaWP dashboard or of WordPress.

## Plans and pricing

ConstellaWP is a paid service, with a free plan:

- **Free** covers one site, and its API tokens only read: the extension shows the site, its updates, backups, activity and vulnerabilities, but can't act on it.
- **Solo** or **Team** is needed to run backups, updates, refreshes and agent updates from Raycast.

See the plans and their prices on the [ConstellaWP pricing page](https://constellawp.com/pricing/).

## Setup

1. Sign in to ConstellaWP.
2. Go to **Settings > API tokens** and create a token (for example "Raycast"). Choose its access:
   - **Read and maintenance** to run backups, updates and refreshes from Raycast (Solo and Team plans);
   - **Read only** to look: sites, updates, backups, activity and vulnerabilities.

   Copy the token right away: ConstellaWP shows it only once.

3. In Raycast, open the preferences of the ConstellaWP extension and paste the token in **API Token**.

The token looks like `12|cwp_ca_…`. The extension reads from it which ConstellaWP region your organization lives in, and only ever sends it there.

A token never does more than your own account and your plan allow. Create one token per device or app, so you can revoke the one you lose without touching the others. Actions a token can't run are not shown.

## Commands

### Search Sites

Every site of your organization, with its connection status, pending updates, open vulnerabilities, environment (staging, development and local sites are labeled), tags and client. A clock marks a site busy with a backup, an update or a restore. Search by name, domain, client or tag. With a single account, the dropdown filters by sites with updates, with vulnerabilities, offline or disconnected, or by client.

Actions on a site:

- **Show Info** (↵): status, versions of WordPress, PHP and the agent, updates, vulnerabilities, backups, and every plugin and theme with its version
- **Open in ConstellaWP** (⌘↵)
- **Run Backup** (⌘B), or **Run Backup with Description…**
- **Update Everything…** (⌘U), **View Updates** (⌘⇧U), **View Plugins and Themes** (⌘⇧P), **View Backups** (⌘⇧B), **View Vulnerabilities**
- **Refresh Site** (⌘R): asks the site how it is now and lists its plugins and themes again
- **Update Agent…** when a new version of the ConstellaWP agent is out
- **View Site Activity** (⌘⇧J), **Open Site** (⌘O), **Open WordPress Admin** (⌘⇧A)
- **Copy Site URL** (⌘⇧C) and **Copy Site ID**

### View Pending Updates

The sites with updates waiting, one section per site, one line per item with the installed and the available version. An item that can't be installed now says why (for example "Requires PHP 8.4"). Update one item, or everything on a site. With more than 20 sites, each site's detail opens on demand.

From a plugin or theme, **Show Sites with This Plugin** lists every site where it is installed, and whether it is up to date.

### View Activity

Backups, updates and syncs running now, and the 30 most recent ones, with their outcome. The list reloads while a job runs. Open a job for its error and the items it couldn't update, retry a failed one, or open it in ConstellaWP.

### View Vulnerabilities

Known vulnerabilities in the plugins, themes and WordPress versions installed, by severity, each with its record and the notices its source asks to show.

### Fleet Status (macOS)

How your sites are doing, at a glance in the menu bar. The ConstellaWP logo turns:

- **red** when a site is offline;
- **orange** when a site needs a look: disconnected, an open critical or high vulnerability, or its last backup failed;
- **no color** when all is well, so it doesn't catch the eye.

The number next to it counts the sites behind the color. Pending updates never color it, since new ones come out every hour. The menu lists sites offline or disconnected, vulnerabilities, failed backups, pending updates, and failed and running jobs; each line opens the matching command. It refreshes every 2 minutes, and after each action started from the extension.

### Open Dashboard

Opens your ConstellaWP dashboard in the browser.

### Manage Accounts

For more than one organization. Add an account by pasting its token: the extension checks it with ConstellaWP before saving it, and names the account after the organization. Each token says which region its organization lives in, so accounts in different regions sit side by side, each shown with its region. Choose the account each command starts with (**Set as Default**), replace a token, or remove an account. Each account shows the access of its token.

When several accounts exist, a dropdown in the search bar switches between them. Each command keeps its own choice. Fleet Status shows the default account.

The token of the preferences is always the first account. Tokens added in Manage Accounts are stored in Raycast's encrypted local storage.

## Backups and updates

A backup starts at once. An update always asks first, on a screen that says when the last full backup was taken, with two choices: update with a backup, or without. When that backup is less than an hour old, **Update Without Backup** comes first (↵); otherwise **Update with Backup** does. The extension never decides for you, and Escape cancels.

A toast follows each job to its end: queued, progress, then the outcome ("Updated 6 of 7", or the error), with a link to the job in ConstellaWP. If you close Raycast, the job carries on in ConstellaWP; View Activity and the menu bar show it.

## When a token stops working

If ConstellaWP refuses a token (expired or revoked), the extension says so and offers to open the page where tokens are created. Manage Accounts marks the account with **Needs New Token** until you replace it.

## Privacy

The extension talks to ConstellaWP only, with your token. It sends no analytics.
