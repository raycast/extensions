# PR Canary

Lists your open GitHub pull requests and opens the preview environment ("canary") that your CI writes in the PR description, with the arrow keys and Enter.

![My PR Canaries](media/canary-1.png)

## Requirements

- A GitHub account with access to the repository.
- A CI job that writes the preview URL into the pull request description.

The extension reads your pull requests and their descriptions through the GitHub API. On first run it asks you to sign in with GitHub (`repo` and `read:org` scopes). If your organization restricts third-party OAuth apps, set a **Personal Access Token** instead (see below).

## Setup

| Preference                | Description                                                                                                                                                                                                                                                                                   |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Repository**            | The GitHub repository, as `owner/name`.                                                                                                                                                                                                                                                       |
| **Canary URL Prefix**     | Opens the URL in the PR description that starts with this prefix, e.g. `https://dashboard.`. Leave empty to use the line CI marks with a hidden canary marker (e.g. `<!-- canary-preview -->`), else the first link labelled Canary, e.g. `[SaaS Canary](…)`. Links to GitHub are never used. |
| **Extra Link URL Prefix** | Optional. A second link to pull from the PR description, e.g. your deploy dashboard.                                                                                                                                                                                                          |
| **Personal Access Token** | Optional. Used instead of the GitHub sign-in. Needs read access to pull requests (classic tokens: `repo`). Stored in Raycast's preferences.                                                                                                                                                   |
| **Latest Commit Check**   | On by default. Colors the **canary** tag yellow when the canary doesn't run the pull request's latest commit (see below).                                                                                                                                                                     |
| **Canary Version Path**   | The file on the canary that returns the commit it runs, looked up in each folder of the canary URL. Empty means `build-info.json`.                                                                                                                                                            |

## Is the canary on my latest commit?

Each pull request shows its latest commit next to the title. With **Latest Commit Check** on (the default), the **canary** tag also shows whether the canary runs that commit:

| Canary tag | Meaning                                              |
| ---------- | ---------------------------------------------------- |
| green      | The canary runs the pull request's latest commit.    |
| yellow     | The canary runs an older commit. Hover to see which. |
| orange     | The canary's commit couldn't be read. Hover for why. |
| red        | The canary refused the check with a 403.             |

The check is skipped for canaries on `localhost` or a private-network address, so a link in a PR description can't make the extension call services on your computer or network; those tags are orange too.

The extension asks the canary itself: it requests **Canary Version Path** on the canary's host and compares the commit there with the pull request's latest commit. The file can be JSON with a `commit`, `sha`, `revision` or `version` field, such as `{"version":"d2e2463"}`, or plain text holding only the commit. A short commit like `d2e2463` is enough.

A canary served under a path, such as `https://dashboard.example.com/pr-123/login/user`, is looked up in each folder of that URL, deepest first, down to the host root: `/pr-123/login/user/build-info.json`, `/pr-123/login/build-info.json`, `/pr-123/build-info.json`, then `/build-info.json`. The first one that holds a commit is used.

## Actions

Press ⌘K on a pull request to see them all.

![Actions](media/canary-2.png)

| Action            | Shortcut |
| ----------------- | -------- |
| Open Canary       | ↵        |
| Open Pull Request | ⌘⇧P      |
| Open Extra Link   | ⌘⇧A      |
| Copy Canary URL   | ⌘C       |
| Refresh           | ⌘R       |

## Troubleshooting

- **"…is not visible" error:** the token can't see the repository. Check the repository name. If GitHub's message mentions SAML enforcement, authorize the token for your organization (GitHub → Settings → Tokens → Configure SSO). If you signed in with OAuth, an organization owner may need to approve Raycast for the organization, or you can use a Personal Access Token instead.
- **A pull request shows "no canary":** its description doesn't contain a canary link yet. Check that your CI has written it, and that **Canary URL Prefix**, if set, matches it.
- **Empty list:** only open pull requests authored by you in the configured repository are shown.
