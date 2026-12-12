# Netlify

Search and manage your [Netlify](https://www.netlify.com) sites, deploys, environment variables, domains, team members, audit log and docs from Raycast. Widgets keep your deploys in view, and AI tools let you ask about your Netlify teams in Raycast AI.

## Getting started

To use this extension, you'll need to [create a personal access token](https://app.netlify.com/user/applications/personal). If your Netlify team requires SAML/SSO logins, you'll need to check the "Allow access to my SAML-based Netlify team" checkbox for your team's data to appear in Raycast.

You can read more about creating and using personal access tokens in the [Netlify docs](https://docs.netlify.com/manage/workspaces-and-account/personal-user-settings/overview/).

## Commands

### Search Sites

Use this command to quickly search your sites. By default, your sites will be searched across all your teams &mdash; you can narrow this scope by using the team dropdown in the top right corner if you're a member of multiple teams.

![Search Sites listing sites, with the selected site's preview and details](./media/search-sites.png)

Mark a site as a favorite to see it at the top of search results for matching queries.

Open a site's deploys to find one quickly, perhaps a failing build, and open its logs on Netlify.

From a site you can also open its environment variables, deployed branches, build hooks and agent runs.

**Deploy actions.** From a site, trigger a deploy, clear the build cache and deploy, or roll back to the previously published deploy. In the deploy list, publish another ready production deploy, cancel a deploy that is still queued or building (a deploy waiting for approval opens on Netlify, where you approve or reject it), and lock or unlock publishing. Rolling back, publishing, cancelling and locking ask you to confirm first.

**Environment variables.** Add, edit and delete a site's environment variables, with one value for every deploy context or a value per context. Netlify masks secret values in every context except Local development, so secret variables are edited on Netlify. If a variable changed on Netlify after you opened it, saving doesn't overwrite it: open it again to edit the latest values.

**Build hooks.** Create, trigger and delete a site's build hooks.

### Search Agent Runs

Pick a site to see its [Agent Runners](https://docs.netlify.com/build/build-with-ai/agent-runners/overview/) runs, with the ones waiting for your answer first. Each run shows its state, preview, pull request and the credits its sessions used. You can view a run's diff and stop a run that is still active. Answering a run happens on Netlify.

### Build Status

See your team's running and queued builds, and the build minutes used in this billing period.

### Find Local Sites

This command is similar to the [Git Repos](https://github.com/raycast/extensions/tree/main/extensions/git-repos) extension, except that it finds local Netlify sites rather than local Git repositories.

What is a local site, and how is it different than a local Git repo? A local site is any directory that contains a `.netlify` directory. This directory gets created automatically when you use the [Netlify CLI](https://www.netlify.com/products/cli/) to run the `netlify link` command, which links your local directory to an associated site on Netlify. Linking your local sites lets you run useful commands like [`netlify dev`](https://cli.netlify.com/commands/dev/), and provides actions to conveniently open the site in Netlify from within a local directory.

The first time using this command, you'll be prompted to enter a _scan path_. This is the path of the directory that contains your local Netlify sites. For example, if you have multiple Netlify sites checked out within subdirectories of your home directory's Sites folder, you would enter `~/Sites` as your scan path. The scanning depth has a maximum of 4 levels from the path you provide, so if your directory tree is deeper than that, provide multiple paths by using the `:` character as a delimiter.

Once you supply a scan path, the initial scan will begin. The first time might take a while depending on the size of your hard drive. Later runs show the last results right away while the scan runs again.

Each site is named after its Git repository's folder, with the folder inside the repository when the site isn't at its root. Sites are grouped into **Linked** and **Not linked**: a `.netlify` folder without a site ID is usually just a build cache from `netlify dev` or `netlify build`, and `netlify link` connects it to a site. Linked sites open on Netlify, and every site opens its Git remotes. Git worktrees show the remotes of the repository they belong to.

### Search Docs

This command searches the text of every page of the [official Netlify documentation](https://docs.netlify.com), so a search like _rollback deploy_ finds the Rollbacks section of Manage deploys. A result that matched in the text shows that section and opens at it. The first time, it reads the docs in the background for a few seconds while title results show; after that it loads them from a cache and refreshes them once a day.

Results are grouped by area, such as Build › Frameworks, and tagged with the kind of page, such as a framework guide or an API reference. Use the dropdown to search one part of the docs, preview a page beside the list, browse the rest of its area, or bookmark a page. With an empty search, browse the docs area by area.

![Searching the Netlify docs for "astro", with results grouped by area](./media/search-docs.png)

### Search Audit Log

Searching the audit log is a quick way to determine if anything has changed within the scope of your team &mdash; for example, updates to environment variables, site build plugins, team membership, etc.

This command searches the 100 most recent entries in your team's audit log. Open an entry to see a JSON representation of what changed. To reach farther back in time, visit your team's audit log in the [Netlify UI](https://app.netlify.com).

Read more about the [audit log in the docs](https://docs.netlify.com/manage/workspaces-and-account/audit-log/).

### Search Domains and Manage DNS Records

This command searches for domain names registered to your team. Each result will show if the domain is set to auto-renew, if it is expiring soon, if it has already expired, or if it has been registered externally.

For domains on Netlify DNS, you can view, create and delete DNS records all from the extension.

You can also search to query if a given domain name is available to register. If your team has a credit card on file, you can purchase a domain with this command. A confirmation dialog will prompt you to confirm your transaction before any payment is processed.

Read more about [domain registration in the docs](https://docs.netlify.com/manage/domains/configure-domains/register-and-buy-a-domain/).

### Search Team Members

Use this command to show the team members, Git contributors, and reviewers for your team. If the Netlify user has connected to GitHub, GitLab, or Bitbucket, their handles for those services will show in a tooltip.

Learn more about [team member roles in the docs](https://docs.netlify.com/manage/workspaces-and-account/members/roles-and-permissions/).

### Invite Team Members

Add new people to your team by sending invites to their email address. You can invite multiple people at a time if the email addresses are separated by a comma or a new line.

Be aware that you can only invite new members if you are an Owner of your team, and if your team does not enforce [SAML/SSO](https://docs.netlify.com/manage/workspaces-and-account/access-and-authentication/configure-team-saml-sso/) to authenticate. Therefore, you may not see all of your teams in the team dropdown.

On legacy plans, Netlify [updates your billing](https://docs.netlify.com/manage/billing/billing-for-legacy-plans/billing-faq-for-legacy-plans/) as you add and remove team members.

The role starts at the least privileged one your team allows.

Learn more about [team member roles in the docs](https://docs.netlify.com/manage/workspaces-and-account/members/roles-and-permissions/).

## Widgets

Each widget refreshes on its own. Clicking a row opens that deploy, site or team in the extension. Widgets can't confirm a change, so Trigger Deploy and Roll Back open Search Sites, where you confirm them.

- **Deploy Status**: the latest deploy of up to three sites, with its state, age and whether publishing is locked. Name the sites in its preferences, or leave it empty to use your favorite sites (or all your sites if you have none). Trigger a deploy from it.
- **Production Status**: when a site was last published, and whether publishing is locked. Roll back from it, or open the site's deploys or environment variables.
- **Ready Previews**: up to three of a site's pull requests whose latest deploy preview is ready, newest first, titled by pull request.
- **Deploy Times**: how long a site's builds took over the last 7 or 30 days, with the median. It loads the newest 100 deploys, so on a busy site it says which days it covers.
- **Build Minutes**: your team's build minutes used against your plan's included minutes, and when they reset. On credit-based plans, which have no minute allowance, it shows the minutes used.
- **Build Queue**: your team's running, queued and waiting builds.

## AI tools

Mention `@netlify` in Raycast AI to ask about your teams, sites, deploys, environment variables, domains, DNS records, usage, agent runs and the docs. Triggering a deploy asks you to confirm first, unless Raycast AI's tool permissions are set to approve it on its own.

## Bug reports and feature requests

Please submit bug reports and feature requests on the `raycast/extensions` repo using the links below:

- [Bug reports](https://github.com/raycast/extensions/issues/new?assignees=&labels=extension%2Cbug&template=extension_bug_report.yml&title=%5BNetlify%5D+...)
- [Feature requests](https://github.com/raycast/extensions/issues/new?assignees=&labels=extension%2Cfeature+request&template=extension_feature_request.yml&title=%5BNetlify%5D+...)
