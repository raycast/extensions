# GitHub Changelog

## [Download URL Fixes] - {PR_MERGE_DATE}

- Download Repository as ZIP now rejects a GitHub URL whose path contains empty, `.` or `..` segments, including ones written with an encoded slash (`%2F`), instead of requesting a different GitHub API path.
- Download Repository as ZIP now trims spaces and line breaks around a pasted or copied URL.

## [Download files from branches with slashes] - 2026-12-20

- Resolve branch names such as `feature/search` before downloading a file, folder or branch archive.

## [Pull Request Review Status and Reviewer Grouping] - 2026-12-19

- Pull Request Detail now shows an overall **Review** status row and groups reviewers by state (**Changes Requested**, **Approved**, **Commented**, and **Pending Review**), using each reviewer's latest review instead of the oldest and placing re-requested reviewers under **Pending Review**.
- Pull Request lists now show a red X-circle icon for **Changes Requested**, a blue message icon when a human reviewer has commented without approving, and fall back to actual reviews and review requests on repositories without branch-protection review rules. Non-blocking bot comments are ignored.

## [My Pull Requests Widget Repository Filter] - 2026-12-15

- The My Pull Requests widget respects Repository Filter Mode and Repository List, the same preferences the My Pull Requests command and menu bar already use.

## [SSH Pull Request Checkouts] - 2026-12-13

- Check Out Pull Request with Git uses SSH for a folder that was cloned over SSH, so SSH-only access works even when the Repository Clone Protocol preference is HTTPS.

## [Shorter Unread Notifications Menu] - 2026-12-11

- The Unread Notifications menu bar shows at most 10 notifications by default, with a "more" item that opens Notifications. Set the number with the new Max Notifications preference.
- Status icons in the menu use the same colors as the Notifications command, and are fetched only for the notifications shown.

## [My Pull Requests Widget] - 2026-12-10

- Add a **My Pull Requests** widget that lists the pull requests you created, are assigned to, or need to review. You can choose whether it includes drafts.
- Select a pull request in the widget to open it in Raycast. If you're signed out, you can sign in from the widget.

## [Pull Request Checkout from Forks, Safer Commands and Updated Dependencies] - 2026-12-09

- Check Out Pull Request now works for pull requests from forks, and lets you pick the tool: Git (the default, using your existing git credentials) checks out the pull request's current commit on a detached HEAD; the GitHub CLI creates a local branch.
- Git and `open` commands no longer go through a shell, so a branch name or folder path containing shell characters or spaces can't break them or run commands.
- Check Out Pull Request failures offer Copy Error.
- Clone and Open is now ⌘⌥O, so it no longer shares ⌘⌥C with Copy Name with Owner.
- Open in Web IDE no longer lists Glitch, which stopped hosting projects and now redirects to its blog.
- Replit opens at replit.com instead of the old repl.it address.
- Update to Raycast API 2.15 and @raycast/utils 2.3, and drop `node-fetch`; resolves 43 of 51 dependency audit findings, including both critical ones.

## [Fix Notification Links] - 2026-12-08

- Notifications: Open the repository's web page instead of a GitHub API URL for notifications without a subject link, and open repository invitations and Dependabot alerts on their own pages (#16096).

## [Consistent GitHub Icon Size] - 2026-11-21

- The extension icon now matches GitHub Gist in light and dark appearances.

## [Fix AI Chat Mention Icons] - 2026-11-12

- Make pull request and issue icons readable in dark mode in the AI Chat `@` menu and mention pills.

## [Windows Action Shortcuts] - 2026-11-06

- Support Windows shortcuts for actions, submenus, and toast actions, and align macOS bindings with Raycast's standard action shortcuts where they match.

## [Update] - 2026-11-06

- Add **Create Repository** command (disabled by default) to create a repository on your account or in one of your organizations.
- AI: Add a **Create Repository** tool, which always asks for confirmation before creating the repository.

## [Create Release and Dispatch Workflow Commands] - 2026-10-31

- New **Create Release** command to publish a release with auto-suggested next tag, generated release notes, draft and pre-release options.
- New **Dispatch Workflow** command to trigger `workflow_dispatch` workflows with their inputs, defaulting the ref to the branch of the latest run.
- Dispatch Workflow: Pin workflows with ⌘P to list them first in the workflow picker; pins are stored per repository.
- Dispatch Workflow: Remember the last selected repository.

## [Mentions in AI Chat] - 2026-10-29

- Add **Issues**, **Pull Requests**, and **Repositories** mention searches to the AI Chat composer's `@` menu. Without a query they list open issues and pull requests you're involved in, and your most recently pushed repositories.
- Look up an exact issue or pull request from `owner/repo#123` or a GitHub URL.
- Read the mentioned item's current details when sending: status, author, assignees, labels, branches and diff size for pull requests, and the description (up to 8,000 characters).
- Update to Raycast API 2.10.0, Node 26 types, React 19.3, and TypeScript 5.9.

## [Open Created Issue in Browser] - 2026-10-14

- Create Issue: Add an **Open issue in browser** preference to open newly created issues in your default browser.

## [Added new screenshots] - 2026-10-13

## [Review Pull Requests Skill] - 2026-09-24

- Update to Raycast API 2.5.0 for public bundled-skill support.
- Review pull request patches with concrete findings, workflow context, and explicit coverage limits.

## [Restore My Repositories Filter] - 2026-09-24

- Search Repositories, Issues, Pull Requests and Discussions: Restore the **My Repositories** filter, which searches repositories owned by your personal account and your organizations. **My Organizations** is still available for organization-only results.
- Search Repositories: Fix recently visited repositories matching the wrong owners when an owner filter is selected.

## [My Packages] - 2026-09-22

- Add **My Packages** and **My Packages Menu Bar** to browse the packages you published to GitHub Packages.

## [Fix Star Action Icon] - 2026-09-09

- Search Repositories: Fix the broken Star action icon

## [Fix Stats for Large Accounts] - 2026-08-29

- Split aggregate and list GraphQL requests so My GitHub Stats loads for accounts with large histories

## [Search Repositories UX and Performance Fixes] - 2026-08-22

- Search Repositories: Show **Recent Visited Repositories** when the search field is empty instead of running a blank API search.
- Search Repositories: Add **Disable Throttle** preference for immediate search on each keystroke.
- Search Repositories: Restore **My Organizations** filter when you belong to multiple organizations.
- Repository history: Remove items from recently visited and refresh star state without a full list reload.
- Search Repositories: Request fewer GraphQL fields per search result for faster responses.
- Show Issues (per repository): Filter by open/closed/all and look up issues by `#123`.

## [Search Pagination and Repository List Improvements] - 2026-08-14

- Search Repositories: Add pagination and a **Relevance** sort option (now the default).
- Search Pull Requests and Notifications: Add pagination so more results can be loaded beyond the initial page.
- Repository lists: Show language and compact update date in accessories; use ★/☆ to reflect whether you starred the repository.
- Preferences: Lower the default number of search results to 25 for faster initial loads.
- Unread Notifications: Paginate the GitHub inbox so the menu bar count and repository filters include all unread threads, not just the first page.
- Clone in VS Code: Add an extension preference to choose VS Code or Cursor, defaulting to VS Code from every repository command.
- Open in Web IDE: Add **DeepWiki** to open AI-generated repository docs at deepwiki.com.
- Search Issues: Look up a specific issue by number (`#123`, `owner/repo#123`, or `repo:owner/name 123`) via the GitHub API instead of full-text search.

## [Clarify Clone and Download Actions] - 2026-08-13

- Renamed repository actions and the **Download Repository as ZIP** command so clone (`git clone`) and ZIP download flows are clearly distinct.
- Renamed the **Clone Path** preference to **Default Clone Path** and clarified that it applies only to clone actions, not ZIP downloads or AI-assisted flows.
- **Clone with Options** now starts at your Default Clone Path when one is set, with inline guidance on how to override it for a single clone.
- **Download as ZIP** forms explain that archives do not create a Git repository and do not use the Default Clone Path.
- README: added a **Cloning and Downloading Repositories** section describing when to use each flow.
- Normalized action titles to Title Case (`Enable Auto-Merge`, `Re-Run Workflow`, `Sort by`).

## [Load GitHub lists incrementally] - 2026-08-10

- Added native pagination to repository, issue, pull request, discussion, release, notification, workflow run, and commit lists so initial results render sooner and later pages load on demand.
- Limited GraphQL page sizes to 25 items while honoring smaller configured limits to reduce large-request failures.

## [Show CI status in pull request details] - 2026-08-10

- Added a "Checks" row to pull request details showing successful, failed, or pending CI status.

## [Improve GraphQL Code Generation] - 2026-08-10

- Make GraphQL type generation deterministic and credential-free by using a checked-in GitHub schema.

## [View Pull Request Diffs] - 2026-08-06

- Added a "View Diff" action to pull requests, showing changed files with per-file patches that load progressively as you scroll.
- Added a `get-pull-request-diff` AI tool.

## [Clone with GitHub CLI] - 2026-08-06

- Added a "Clone Tool" choice to the "Clone with Options" flow, letting you clone repositories with the GitHub CLI (`gh repo clone`) instead of plain `git clone`, using your existing `gh` authentication and configuration.
- The Git method remains the default, and the target directory and branch options are preserved when using GitHub CLI.
- Shows actionable guidance when the GitHub CLI is not installed or not authenticated.
- Security: clone commands are now spawned without a shell, so branches and paths containing shell characters are handled safely.
- Fixed `gh` detection for installations in Homebrew or other directories that are missing from Raycast's PATH.

## [Show README in repository actions] - 2026-08-03

- Added a "Show Readme" action to the Search Repositories, My Latest Repositories, and My Starred Repositories commands that renders the repository's README inside Raycast, with relative links and images resolved to absolute URLs.

## [Mark draft pull requests as ready for review] - 2026-07-09

- Added a "Ready for Review" action to pull request lists, shown for your own draft pull requests.

## [Fix opening GitHub URLs on Windows] - 2026-05-28

- Updated the extension runtime dependencies so GitHub URLs open correctly in the default browser on Windows.

## [Security Maintenance] - 2026-05-21

- Updated the extension to address security advisories.

## [Fix starred repositories loading] - 2026-05-20

- Load starred repositories in smaller GitHub GraphQL batches to avoid 502 errors with larger result preferences.

## [Fix repository search for many organizations] - 2026-05-18

- Split My Repositories loading into smaller owner-specific searches to avoid GitHub 502 errors for users in many organizations.

## [Fix null pull request nodes crash] - 2026-05-15

- Fixed `TypeError: Cannot read properties of null (reading 'id')` in **My Pull Requests** when the GitHub search API returns edges with a null `node` (e.g. PRs from repositories the user can no longer access).
- Applied the same defensive null-filtering to **Search Pull Requests** and the per-repository pull request list to prevent the same crash from surfacing there.

## [My Stats Menu Bar Enhancements] - 2026-05-12

- Added a `What's New` section to the **My GitHub Stats Menu Bar** that surfaces repositories which received new stars since the last visit.
- The menu bar title shows a `★+N` badge when there are unseen new stars, replacing the configured metric until the user marks them as seen.
- Added a `Notify on new stars` preference (default on) to opt out of the notification.
- Added an `API` section showing the current GitHub API rate limit (remaining / total, with reset time tooltip).
- Added a `Refresh Frequency` preference (15 minutes / 30 minutes / 1 hour / 2 hours, default 30 minutes) so users can balance freshness against GitHub API quota usage.
- Each organization is now a submenu with quick access to **Open Profile**, **Repositories**, **People** and **Projects** instead of just opening the organization homepage.
- `PRs Authored`, `Issues Authored`, `Open PRs` and `Open Issues` are now submenus listing the 5 most recently updated items (each clickable to jump straight to GitHub), with a `View All` shortcut at the bottom. This is intentionally a thin convenience for users who keep only the _Stats_ menu bar enabled — the dedicated _My Pull Requests Menu Bar_ and _My Issues Menu Bar_ commands remain the recommended surfaces when you need filters, sorting, or full PR/Issue triage workflow (see the README).

## [Download Repository Command] - 2026-04-28

- Added "Download Repository" command to download an entire repository, a specific sub-directory, or a single file from a GitHub URL.
- Reuses existing GitHub authentication for private repository access.
- Streams the archive to disk and extracts only the requested directory for memory efficiency.

## [Updated contributors list] - 2026-04-24

- Added new contributor to the GitHub extension

## [Add My GitHub Stats Menu Bar] - 2026-04-23

- Added a new `My GitHub Stats Menu Bar` command that surfaces profile stats (Followers, Following, Stars Received, Forks Received, PRs Authored/Merged/Open, Issues Authored/Open, Commits in the last year, Public Repos, Organizations) directly in the macOS menu bar
- Added a `Menu Bar Title` preference to choose which metric is shown next to the icon: Followers (default), Stars Received, Open PRs, Open Issues, or Icon only
- Each item opens the relevant GitHub page (profile tabs, search queries, organizations) on click

## [Fix PR List Accessories Alignment] - 2026-04-13

- Pull Requests: Always show comment count (zero shown as dimmed) to prevent accessories from shifting
- Pull Requests: Replace variable-length relative date with fixed `MMM dd` format (e.g. "Mar 30")
- Pull Requests: Replace review decision text badges with compact icons to prevent truncation on long titles
- Pull Requests: Add placeholder icon for rows without a review decision to keep CI check column aligned
- Pull Requests: Add `showAuthor` prop to show author icon in Search and Repository views

## [Security Fix] - 2026-03-17

- Bump lodash/lodash-es to fix prototype pollution vulnerability (CVE-2025-13465)

## [Improve Auto-Merge Support] - 2026-03-05

- Pull Requests: Fix auto-merge actions not appearing due to inverted condition
- Pull Requests: Add merge method selection when enabling auto-merge
- Pull Requests: Show "Auto-merge" tag in list and detail views
- Create Pull Request: Add auto-merge option with merge method picker
- Added AI tools to enable and disable auto-merge on pull requests

## [Add Pagination Support to My Starred Repositories] - 2026-01-24

- My Starred Repositories: Migrated from REST API to GraphQL API for better pagination support
- My Starred Repositories: Added pagination to load all starred repositories beyond initial fetch limit
- My Starred Repositories: Improved loading states with skeleton items during pagination
- Enhanced type safety across repository components with generic types

## [Fix "Clone and Open" action when repository doesn't exist] - 2025-12-17

- Fix the clone command to append the target directory only when it exists
- Always show the "Clone with Options" action instead of conditionally

## [Moved Contributor] - 2025-12-10

## [Fix filter visited repositories] - 2025-12-09

- Add validation to filter history for only repositories that exist in current data
- Refactor repository filtering to handle undefined searchText and searchFilter explicitly

## [Use distinct status icons for PR states] - 2025-12-08

- My Pull Requests Menu Bar: Added dedicated icons for merged, closed, draft, and merge queue PR states

## [Add option to filter draft pull requests] - 2025-12-07

- My Pull Requests: Added "Drafts" preference to show or hide draft pull requests
- My Pull Requests Menu Bar: Added "Drafts" preference to show or hide draft pull requests

## [Fix Create Pull Request branch selection] - 2025-11-27

- Create Pull Request: Fixed issue where the default branch wasn't appearing in the "From" dropdown options
- Create Pull Request: Fixed validation errors when searching for branches while a branch is already selected
- Create Pull Request: Prevented selecting the same branch for both "From" and "Into" fields

## [Show organization projects when creating issues] - 2025-12-07

- Include organization-level Projects in the Create Issue project picker

## [Add Download Repository command and copy markdown URL actions] - 2025-11-19

- Search Repositories: Added "Download Repository" action to download a repository as a zip file
- Added "Copy Markdown URL" actions to copy an issue's markdown URL

## [Checkout PR project action] - 2025-10-24

- My Pull Requests: Added "Check Out PR" action to clone repository and switch to PR branch locally

## [Unified handle notification icon retrieval error] - 2025-10-02

- Notifications Command and Menu Bar: Display a fallback icon when the notification icon retrieval fails.

## [Fix clone with options action] - 2025-09-08

- Fix the clone action by adding the quote to the command to prevent issues with spaces in the path

## [Add My Starred Repositories command] - 2025-08-25

- Add new "My Starred Repositories" command to view starred repositories
- Displays starred repositories with support for sorting and visiting history
- Integrated with existing repository list components for consistent experience

## [Issue type specification] - 2025-08-22

- Adds the ability to specify the issue type when creating a new issue.

## [Fix repository filtering] - 2025-06-26

- Correct the repository filtering for exclude mode

## [Add repository filtering] - 2025-06-05

- my-issues, my-pull-requests and menu counterparts can now specify repositories to include / exclude

## [Filter recently closed PRs by last update date] - 2025-04-16

- Fixed a bug where active pull requests could be hidden: the `updated` filter is now only applied to closed PRs, so all active PRs are always shown in `My Pull Requests`.

## [Add support for merge queues and auto-merge] - 2025-04-15

- Adds PR actions for repositories that use merge queues
- Adds the ability to enable auto-merge
- Fix codegen lint hook

## [Add the ability to search for collaborators in the pull request actions] - 2025-03-19

- Add the ability to search for collaborators in the pull request actions, instead of just showing the first 25.

## [Add repository filtering for menu bar commands] - 2025-03-11

- Add the ability to include or exclude specific repositories from the results for the `My Pull Requests` and `Unread Notifications` Menu Bar commands.

## [Chore] - 2025-03-10

- Fix typo in setting label

## [✨ AI Enhancements] - 2025-02-21

## [Fix base clone path] - 2025-01-19

- Move `baseClonePath` to extension root level
- Fix `Clone and Open` path

## [Mark notification as done] - 2025-01-09

- Add a new action to mark a notification as done.

## [Change menu bar unread style] - 2024-12-17

- Use a new icon with indicator for unread state

## [Support specifying Git clone protocol] - 2024-12-12

- Added support to specify the Git clone protocol (SSH or HTTPS) in extension preferences.
- `Copy Clone Command` and `Clone And Open` now respect the clone protocol from the preferences.

## [Update GraphQL generated types] - 2024-12-09

- Updated auto-generated GraphQL codes with the latest schema.

## [Handle notification icon retrieval error] - 2024-11-08

- Unread Notifications Menu Bar: Display a fallback icon when the notification icon retrieval fails.

## [Improved options for My Issues] - 2024-11-04

- My Issues Command + Menu Bar: Add a preference that allows showing or hiding issues opened by the user from searches. On by default.

## [Fix crash when searching visited repositories] - 2024-10-04

The issue causing a crash during the "Search Repositories" feature, when two or more repositories had been visited, has been resolved. This problem originated from changes in [this pull request](https://github.com/raycast/extensions/pull/13684).

## [Fix copy commit tree URL action] - 2024-09-13

- Fix the "Copy Commit Tree URL" action to ensure it correctly copies the commit Tree URL as intended.

## [Clone Repo Fixes] - 2024-08-20

- [#13872](https://github.com/raycast/extensions/issues/13872): Brought back the feature for Raycast to act as a fast brower to open cloned repo.
- Re-added _Clone Path_ preference without any default value this time. If no value is provided, user will need to specify directory with the form.
- If a value for _Clone Path_ preference is specified, the old behavior of cloning the repo (or opening if it exists) is enacted.

## [Fix capitalization] - 2024-08-15

- Ensured title-style capitalization in action titles.

## [My Issues and PRs Improvements] - 2024-08-12

- My Issues Command + Menu Bar: Preferences to specify categories to display. Issues opened by the user will always be displayed.
- My PRs Command + Menu Bar: Preferences to specify categories to display. PRs created by the user will always be displayed.
- The categories not being displayed will not invoke extra API calls, reducing throttling.
- My PRs Menu Bar: Removed `includeCount` options to keep things simple (and in-sync) by just displaying the count of PRs in the categories selected.

## [Improvements] - 2024-08-12

- Updated IDE icons.

## [Enhanced Repository Cloning Functionality] - 2024-08-01

- Users can now select both a custom directory and a specific branch for cloned repositories.

## [Disabled By Default Commands] - 2024-07-31

Make the least-used commands disabled by default to avoid an overwhelming initial experience:

- `Create Branch`
- `Search Discussions`
- `My Discussions`

## [Improvements] - 2024-07-23

- Enhanced the display of repository stars in the `Search Repositories` command by prefixing the number with a star symbol (★).

## [Fix copy commit URL action] - 2024-07-22

- Fix the "Copy Commit URL" action to ensure it correctly copies the commit URL as intended.

## [Repository Improvements] - 2024-07-12

- Adds primary language color and code icon to the accessory for being in-sync with GitHub UI.
- Adds "Sort By" action for My Latest Repositories with supported options.

## [Improvements and Fixes] - 2024-07-08

- Adds an action to sort the PRs, issues, discussions and repos.
- For creating branches with no linked issues, the branch name does not need to start with `refs/heads`.

## [Notifications Improvements] - 2024-07-03

- Fixed a bug causing unread notifications to flicker.
- Updated HUD messages style for unread notification actions in the menu bar command.

## [Improvements] - 2024-06-20

- PRs: Add an option to omit team review requests from query results.
- Updated dependencies and removed high-security vulnerabilities.

## [Fix copy commit hash action] - 2024-06-17

- Fixes an issue where the copy commit hash action incorrectly copied the commit message instead of the commit hash.

## ["Create Pull Request" command] - 2024-06-03

- Added typeahead search for branch selection in Create PR command.

## [Add "My Projects" command] - 2024-04-25

- You can now see all of your projects into a single command called `My Projects`. You can also open/close projects. NOTE: This feature requires you to change the scope of your token to include `project` permissions. If you use the OAuth login, you will need to log in again to update the token.

## [Open in Browser as primary action setting] - 2024-04-22

- You can now set Open in Browser as a primary action for Pull Request searches.

## [Fix various icons and colors] - 2024-04-22

- Fixes icons for issues and pull requests in `Notifications` and `Unread Notifications` commands.
- Standardizes the color for all the accessories in `My Pull Requests`.
- Fixes an issue where the pull request icon color for the `My Pull Requests Menu Bar` was not adjusted for dark mode.
- Updates icons for `Open My Pull Requests` and `Open My Issues` menu items in the `My Pull Requests Menu Bar` and `My Issues Menu Bar` commands.

## [Updated metadata images] - 2024-04-22

- Updated outdated metadata images.

## [Polish menu bar icon] - 2024-04-22

- Use a new icon with indicator for unread state.
- Add a new preference item `Show unread count` to allow user to hide the unread count.

## [Fix recently closed issue] - 2024-04-18

- Only one issue or one PR was previously shown in `My Pull Requests` or `My Issues`. It's not the case anymore!

## [Opens notification discussion links] - 2024-04-08

- Opens GitHub links for notifications that point to a discussion directly.

## [Fix icon] - 2024-04-02

- Fixes icon for closed pull requests.

## [Fix various icons] - 2024-03-29

- Fixes icons for "Closed as not planned" and "Closed as completed" statuses in the `My Issues Menu Bar`.
- Fixes workflow icons for statuses other than "succeeded" in the `Unread Notifications` menu bar command.
- Changes the icon color of the `Unread Notifications` menu bar command for better visibility in the light menu bar.

## [Fix icon color for My Issues Menu Bar] - 2024-03-22

- Fixes an issue where icon colors for the `My Issues Menu Bar` were not adjusted to the dark mode.

## [Add "My Issues" command and improve "My Pull Requests"] - 2024-03-22

- You can now see all of your issues into a single command called `My Issues`. As a result, `Created Issues` and `Open Issues` were removed.
- The `Open Issues Menu Bar` is now renamed to `My Issues Menu Bar` and shows more issues such as the ones you created or the ones you were mentioned in.
- `My Pull Requests` should also load faster from now on.

## [Changing repo while creating issue or pull request clears title field] - 2024-03-21

- Fixes an issue where the title is cleared when changing repository for Create Issue and Create Pull Request.

## [Fix shortcut conflict + npm audit vulnerabilities] - 2024-03-21

- Fixes an issue where the shortcuts for `Re-Run Workflow` and `Delete Run` were not rendered.
- Fixes vulnerabilities reported by `npm audit`.

## [Remove Section in Action Panel] - 2024-03-21

- The "Mark as Read" action and its shortcut was not rendered and also did not work. This is because this action was considered a primary action. Removing this section makes the action secondary and it is now rendered and works as expected.

## [Accept Repository Invitations] - 2024-03-18

- When receiving a repository invite, the "Open in Browser" command failed with an API error. This change fixes the error by making it possible to accept repo invites or open the repo in the browser.

## [Use buil-in icons for My Pull Requests Menu Bar] - 2024-02-25

- Use Raycast's built-in icons for the My Pull Requests Menu Bar.

## [Fix repository name after change] - 2024-02-21

- Fixes an issue where a visited repository does not reflect the correct name after being changed on GitHub.

## [Use OAuth utils] - 2024-02-15

- Use new OAuth utils.

## [Select categories for My Pull Requests Menu command] - 2024-02-14

- Add preferences to include or not some categories of Pull Requests in the My Pull Requests menu bar command.
- Add preferences to include or not some categories in the count of the My Pull Requests menu bar command.

## [Change cancelled workflow run status icon color] - 2024-02-12

- Change cancelled workflow run status icon color to be in line with GitHub's UI.

## [Open vercel preview on pull requests] - 2023-12-18

- If you have a vercel project, you can now open your preview directly from your pull request.

## [Mark notification as read without opening it] - 2023-11-16

- You can now mark notification as read in the menu bar without opening the notification by pressing `⌥` and clicking the notification.

## [Search Repositories improvements + Fixes] - 2023-11-06

- Add "Archived" and "Fork" tag accessories in the "Search Repositories" results.
- Hide archived repositories in the different create commands.
- Sort repositories by last updated.
- Fix the updated date to use the latest commit push.
- Fix Open Pull Request menu bar command following GitHub's outage.

## [Add My Latest Repositories command] - 2023-11-06

- Add a command to show my latest repositories in descending order.

## [Add Clone and Open command] - 2023-10-11

- Add a command to clone (unless already cloned) and open in the preferred code editor a repository from the seacrh repository results.

## [Fix menu colors] - 2023-09-30

- Fix menu colors for issues and pr menus.

## [Fix menu bar notifications] - 2023-09-06

- Fixes an issue where marking all notifications as read wouldn't reset the menu bar notifications count.

## [Pull request templates] - 2023-08-08

- Support all pull request templates when creating pull requests.

## [Bug fix] - 2023-08-07

- Fixed a bug (`Cannot read properties of null (reading 'name')`) which caused the extension to crash.

## [Added missing value] - 2023-08-04

- Fix missing repo name for non numberTag cases.

## [Menu Commands] - 2023-07-18

- Add repo name to `Unread Notifications` Menu.

## [Menu Commands] - 2023-07-10

- Add Issues Menu Command.
- Add Pull Requests Menu Command.

## [Support rerun failed workflow jobs] - 2023-06-27

- Support rerun failed workflow jobs in `Workflow Runs` command.

## [Show Issue/PR number in Notification] - 2023-06-19

- Add Issue/PR number in `Notification` command.

## [Add more branches to the into field] - 2023-06-16

- Add more branches to the into field in Create Pull Request command (#4642).

## [Menu bar mark all as read] - 2023-05-20

- Add `Mark All as Read` command to menu bar action.
- Fix `graphql` not being part of devDependencies.

## [Notifications fixes] - 2023-04-05

- Add `issuecomment` prefix to read notifications.
- Don't show success toast when opening a notification.

## [Clear form fields] - 2023-01-19

- Clear form fields when creating an issue.
- Clear form fields when creating a pull request.

## [Add linked branch actions] - 2023-01-11

- Add `Create Branch` command.
- Add create, delete branch actions directly from an issue action panel.

## [Add text colors and tags] - 2022-12-16

- Add colors to review decisions and remove icons to avoid confusion with CI checks.
- Change primary language and workflow's head branches from texts to tags.

## [Issue and Pull Requests from repos] - 2022-11-21

- Add actions to show pull requests and issues directly from a repository.
- Add `My Discussions` command.
- Add actions to show discussions of a repository.
- Use svg icon in `Unread Notification menu bar` command to be big enough on all screen sizes.
- Use `UserInitiated` instead of `Background` when marking a notification as readed, otherwise the menubar item don't refresh itself and stay out of sync until the next time tick occur.

## [Search Repositories improvements]

- Hide repositories in "Found Repositories" if they are in "Visited Repositories".
- Fix notification's icon color for the "Unread Notifications" command.

## [Added Extension to Store] - 2021-11-30

GitHub added to the Raycast Store.
