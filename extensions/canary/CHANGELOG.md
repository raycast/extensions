# PR Canary Changelog

## [Request Review in Slack] - {PR_MERGE_DATE}

- Request a review with ⌘⇧R: posts the pull request's title and link to a Slack channel as you (set the Slack Review Channel preference)

## [Merge and Auto-Merge] - 2026-12-26

- Merge a pull request, add it to the merge queue, or turn auto-merge on or off with ⌘⇧M
- Show an icon on pull requests that are in the merge queue, in place of their review and CI status, or have auto-merge on

## [Canary Deploy State] - 2026-12-07

- Read the canary's commit from its `index.html` by default instead of `build-info.json`, which the CDN can serve from its cache for up to an hour after a deploy; if you set Canary Version Path to `/build-info.json`, clear it
- Show why a canary isn't on the latest commit yet: `canary building`, `canary deploying`, `canary stalled` or `canary failed`, from the `pr-head.json` marker CI writes next to the canary
- Open Deploy Run (⌘⇧D) opens the GitHub Actions run that builds or deploys the canary
- Color the canary tag grey, not orange, when the canary's page holds no commit

## [PR Status and Jira Ticket] - 2026-12-02

- Show each pull request's review decision, merge conflicts and CI status; a token that can't read them still gets the list
- Open the pull request's Jira ticket, found in its title or branch name (set the Jira URL preference)
- Copy the pull request's URL
- Show only the title: the latest commit no longer appears next to it
- Remove the Refresh action: the list reloads each time you open the command

## [Canary Found by Its URL] - 2026-11-30

- Find the canary by its URL instead of its label: the first URL whose path or host starts with `pr-<number>` of the pull request, e.g. `https://dashboard.example.com/pr-123/login`
- Links to GitHub, files and other pull requests' previews are no longer taken for the canary
- Color the canary tag grey instead of orange when the canary has no commit file, e.g. a Signup canary
- Read only the PR description: PR comments are no longer read, and the CI Comment Author preference is gone

## [Canary in PR Description] - 2026-11-26

- Read the canary URL from the PR description, where CI may now post it, before falling back to PR comments
- Recognize markdown links labelled Canary, e.g. `[SaaS Canary](…)`
- Find the canary's commit file under a path-based canary, e.g. `/pr-123/build-info.json`, by trying each folder of the canary URL
- Color the canary tag orange when its commit can't be read, instead of green

## [Red Tag on 403] - 2026-11-22

- Color the canary tag red when the canary refuses the commit check with a 403

## [Latest Commit Check] - 2026-11-16

- Show each pull request's latest commit instead of its number (the number still works in the filter)
- Color the canary tag yellow when the canary doesn't run the latest commit, read from the canary's `/build-info.json`
- Show the pull requests right away; canary checks fill in afterwards and skip local and private-network addresses
- Show a repeated GitHub error once instead of once per pull request
- Make the icon's corners transparent

## [Initial Version] - 2026-10-12

- List your open pull requests and open the preview (canary) URL posted by CI in a PR comment
- Copy the URL, open the pull request, or open an optional extra link (e.g. a deploy dashboard)
