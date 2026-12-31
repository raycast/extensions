# PR Canary

Lists your open GitHub pull requests with their review, conflict and CI status, and opens the preview environment ("canary") that your CI writes in the PR description, with the arrow keys and Enter.

![My PR Canaries](media/canary-1.png)

## Requirements

- A GitHub account with access to the repository.
- A CI job that writes the preview URL into the pull request description, under `/pr-<number>` or on a `pr-<number>.` host, or a **Canary URL Prefix** that matches it.

The extension reads your pull requests and their descriptions through the GitHub API. On first run it asks you to sign in with GitHub (`repo` and `read:org` scopes). If your organization restricts third-party OAuth apps, set a **Personal Access Token** instead (see below).

## Setup

| Preference                | Description                                                                                                                                                                                                                                         |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Repository**            | The GitHub repository, as `owner/name`.                                                                                                                                                                                                             |
| **Canary URL Prefix**     | Opens the URL in the PR description that starts with this prefix, e.g. `https://dashboard.`. Leave empty to use the first URL whose path or host starts with `pr-<number>` of that pull request, e.g. `https://dashboard.example.com/pr-123/login`. |
| **Extra Link URL Prefix** | Optional. A second link to pull from the PR description, e.g. your deploy dashboard.                                                                                                                                                                |
| **Jira URL**              | Optional. Your Jira site, e.g. `https://your-company.atlassian.net`. The ticket key (like `ABC-123`) is read from the PR title, or else the branch name. Until it's set, **Open Jira Ticket** opens these preferences.                              |
| **Slack Review Channel**  | Optional. The channel where **Request Review** posts: its name, ID or link. Use the ID or link for a private channel.                                                                                                                               |
| **Personal Access Token** | Optional. Used instead of the GitHub sign-in. Needs read access to pull requests, and write access to pull requests and contents to merge them (classic tokens: `repo`). Stored in Raycast's preferences.                                           |
| **Latest Commit Check**   | On by default. Colors the **canary** tag yellow when the canary doesn't run the pull request's latest commit (see below).                                                                                                                           |
| **Canary Version Path**   | The file on the canary that returns the commit it runs, looked up in each folder of the canary URL. Empty means `index.html`.                                                                                                                       |

## Status

Each pull request shows, when it applies:

| Indicator                 | Meaning                                                                        |
| ------------------------- | ------------------------------------------------------------------------------ |
| `approved`                | The required reviews approved it.                                              |
| `changes requested`       | A reviewer requested changes.                                                  |
| `conflicts`               | It conflicts with the base branch.                                             |
| Merge queue icon          | It's in the merge queue. Hover for its position; red means it can't be merged. |
| Bolt icon                 | Auto-merge is on.                                                              |
| Red / yellow / green icon | CI on the latest commit failed / is running / passed.                          |

A pull request in the merge queue shows only the merge queue icon, without its review, conflict and CI status.

## Is the canary on my latest commit?

With **Latest Commit Check** on (the default), the **canary** tag shows whether the canary runs the pull request's latest commit:

| Canary tag                | Meaning                                                       |
| ------------------------- | ------------------------------------------------------------- |
| green                     | The canary runs the pull request's latest commit.             |
| yellow                    | The canary runs an older commit. Hover to see which.          |
| yellow `canary building`  | CI is building the latest commit.                             |
| yellow `canary deploying` | The latest commit is built and deploying.                     |
| orange `canary stalled`   | The latest commit's deploy was requested over 30 minutes ago. |
| red `canary failed`       | The latest commit's build or deploy failed.                   |
| orange                    | The canary's commit couldn't be read. Hover for why.          |
| grey                      | The canary doesn't publish its commit, e.g. a Signup canary.  |
| red                       | The canary refused the check with a 403.                      |

The building, deploying, stalled and failed tags come from `pr-head.json`, a marker CI writes next to the canary (looked up in the same folders as the commit file). Press **⌘⇧D** (**Open Deploy Run**) to open the GitHub Actions run it names. For the tags to appear, CI writes it on each push it builds:

```json
{
  "sha": "34a2dc65b1840d28fc6fd5fa54f85a5aea47a1a4",
  "state": "building",
  "updatedAt": "2026-12-07T12:32:09Z",
  "runUrl": "https://github.com/your-org/your-repo/actions/runs/123456789"
}
```

| Field       | Value                                                                                                                               |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `sha`       | The commit being built, full or short.                                                                                              |
| `state`     | `building`, `deploy-requested` or `failed`. `deploy-requested` shows as `canary deploying`, then `canary stalled` after 30 minutes. |
| `updatedAt` | When the state was written, as an ISO 8601 time. A `building` marker older than an hour is ignored, as a cancelled run.             |
| `runUrl`    | The GitHub Actions run, `https://github.com/<owner>/<repo>/actions/runs/<id>`. Any other URL is ignored.                            |

A marker for another commit than the pull request's latest one is ignored. Serve it uncached, so the tag follows the deploy.

The check is skipped for canaries on `localhost` or a private-network address, so a link in a PR description can't make the extension call services on your computer or network; those tags are orange too.

The extension asks the canary itself: it requests **Canary Version Path** on the canary's host and compares the commit there with the pull request's latest commit. The file can be an HTML page that sets a global like `window.__cxVersion="d2e2463"`, JSON with a `commit`, `sha`, `revision` or `version` field, such as `{"version":"d2e2463"}`, or plain text holding only the commit. A short commit like `d2e2463` is enough.

The default is `index.html` because a deploy refreshes it on the CDN right away. A file like `build-info.json` can be served from the CDN's cache for up to an hour after the canary moved on, so the tag would show the canary as behind when it isn't.

A canary served under a path, such as `https://dashboard.example.com/pr-123/login/user`, is looked up in each folder of that URL, deepest first, down to the host root: `/pr-123/login/user/index.html`, `/pr-123/login/index.html`, `/pr-123/index.html`, then `/index.html`. The first one that holds a commit is used.

## Actions

Press ⌘K on a pull request to see them all.

![Actions](media/canary-2.png)

| Action                | Shortcut |
| --------------------- | -------- |
| Open Canary           | ↵        |
| Open Pull Request     | ⌘⇧P      |
| Open Deploy Run       | ⌘⇧D      |
| Open Extra Link       | ⌘⇧A      |
| Open Jira Ticket      | ⌘⇧J      |
| Copy Canary URL       | ⌘C       |
| Copy Pull Request URL | ⌘⇧C      |
| Request Review        | ⌘⇧R      |
| Merge / Auto-Merge    | ⌘⇧M      |

**⌘⇧R** (**Request Review**) posts the pull request's title, linked to it, to the **Slack Review Channel**. It posts right away, without a confirmation. The first time, it asks you to sign in with Slack (`chat:write` scope), and the message is posted as you. Your workspace may need to approve Raycast's Slack app.

**⌘⇧M** does what the pull request is ready for:

- **Add to Merge Queue**, or **Merge Pull Request** when the base branch has no merge queue: when it can be merged now. Asks for confirmation first.
- **Turn on Auto-Merge**: when it still waits for reviews or checks. GitHub merges it, or adds it to the merge queue, once they pass. The repository must allow auto-merge.
- **Turn off Auto-Merge**: when auto-merge is on.

Merging uses your default merge method for the repository. The action is hidden for drafts and for pull requests already in the queue.

## Troubleshooting

- **"…is not visible" error:** the token can't see the repository. Check the repository name. If GitHub's message mentions SAML enforcement, authorize the token for your organization (GitHub → Settings → Tokens → Configure SSO). If you signed in with OAuth, an organization owner may need to approve Raycast for the organization, or you can use a Personal Access Token instead.
- **A pull request shows "no canary":** its description doesn't contain a URL for that pull request yet. Check that your CI has written it. If its URL doesn't contain `pr-<number>`, set **Canary URL Prefix** to match it.
- **"Couldn't load PR status" toast:** the token can't read the review, merge or CI state named in the message (fine-grained tokens are often missing a permission here). The list and canaries still work; grant the token the missing read access, or use a classic token or the GitHub sign-in, to see the status.
- **Empty list:** only open pull requests authored by you in the configured repository are shown.
