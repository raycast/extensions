# Linear Changelog

## [Keep Issue Template Text As Written] - {PR_MERGE_DATE}

- Keep characters such as `*` and `#`, and code that contains backticks, as they are when a rich text issue template fills in the description.
- Skip malformed parts of an issue template instead of failing to select it.

## [Fix Issue Template Descriptions] - 2026-12-24

- Fix the description not being filled in when selecting an issue template whose content is stored as rich text.

## [Fix My Issues Widget Fallback] - 2026-12-18

- Fall back to `Search Issues` or opening the issue directly in Linear when clicking an issue in the **My Issues** widget while the **My Issues** or **Created Issues** command is disabled.

## [My Issues Widget] - 2026-12-18

- Add a **My Issues** widget that lists the issues assigned to you or created by you. You can filter it by status and sort it by priority or recent activity.
- Select an issue in the widget to open it in Raycast. If you're signed out, you can sign in from the widget.

## [Group Menu Bar Notifications] - 2026-11-17

- Add **Group notifications like Linear** to the menu bar preferences. When enabled, related notifications appear as one entry and are marked read together.

## [Project Mentions and Mention Icons in AI Chat] - 2026-11-13

- Add a **Projects** mention search in AI Chat. An empty search lists the active projects you lead or are a member of first, then other recently updated active projects. Typing searches every project by name. Each project shows its own icon and color.
- Mentioning a project gives AI its status, lead, teams, members, and milestones.
- **Issues** mentions show the issue title with its identifier beside it and its status icon in the state color.
- **Users** mentions show just the name, with initials for people without an avatar.

## [Primary Action Preference] - 2026-10-29

- Add a **Primary Action** preference to choose whether pressing Enter on an issue, project, document, or view shows its details or opens it in Linear.
- Add an **Open View in Linear** action to **Search Custom Views**.

## [Fix Search Documents Crash] - 2026-10-29

- Fix **Search Documents** crashing for documents that have no creator.

## [User and Issue Mentions in AI Chat] - 2026-10-28

- Add **Users** and **Issues** mention searches in AI Chat, with active user search and full-text issue search.
- Show recently updated issues for an empty search and load current profiles or issue details when sending mentions.

## [Fix Issue Template Description Prefill] - 2026-10-24

- Fix issue description not being pre-filled when selecting an issue template whose description is stored on the template object rather than nested under `templateData`.

## [Added new screenshots] - 2026-10-13

## [Simplify AI Tools] - 2026-10-07

- Remove 17 older AI tools that overlapped with the newer `list-*`, `get-*`, and `save-*` tools, so Raycast AI picks the right tool more reliably.
- **List Cycles**, **List Issue Statuses**, and **List Milestones** now work without a team or project and list across the workspace. **List Cycles** takes a team name, key, or ID.
- **Get Status Updates** no longer requires `type`, and **Save Milestone** updates a milestone by ID without its project.
- **Add Label** and **Remove Label** accept label names, and **Save Comment** can attach local files.
- **Get Notifications** returns compact, paginated results and can return only unread notifications.
- **List Issues** matches a status name such as "In Progress" across all teams when no team is given, instead of failing.
- Fix **List Projects** and **List Releases** failing with "Argument Validation Error" when filtering by a status or stage name instead of an ID.
- Clarify AI instructions and tool descriptions for choosing between the issue list, search, and filter tools.
- Fix publishing failing while extracting the **Get Notifications** tool schema with Ray CLI 2.7.0.

## [Fix AI Tool Errors] - 2026-10-02

- Fix AI tools failing with "POST body missing, invalid Content-Type, or JSON object has no keys". For tools such as **Save Issue**, the change had already been saved, so retrying created duplicates.
- AI tools now return plain, explicitly shaped data instead of Linear SDK objects. Related entities like assignees, teams, states, and labels are returned as compact references.
- **List Projects** now includes members and milestones when `includeMembers` or `includeMilestones` is set, even without listing them in `fields`.

## [Fix Preferred Team in Create Issue for Myself] - 2026-09-28

- Fix **Create Issue for Myself** ignoring the Preferred Team in workspaces with more than 50 teams. The team is now looked up by key directly instead of searching the first page of teams, and the key is matched case-insensitively.
- When no Preferred Team is set (or it isn't found), fall back to the first team you are a member of.

## [Plan and Review Work Skill] - 2026-09-24

- Update to Raycast API 2.5.0 for public bundled-skill support.
- Added a skill for turning specs into tasks, triaging issues, and reporting cycle status with linked evidence and clear scope.

## [Favorites Crash Fix] - 2026-09-14

- Fix the Favorites command crashing when a favorite is a workspace-level label (no team); both workspace and team labels now open through the favorite's Linear-provided URL.

## [AI Comment Reliability] - 2026-09-02

- Prevent AI comment tools from retrying successful writes and creating duplicate comments.

## [Expanded AI Tools] - 2026-08-26

- Expand the Linear AI extension with native tools for issues, projects, initiatives, documents, comments, teams, users, cycles, labels, milestones, releases, status updates, attachments, agent skills, and documentation search.
- Add cursor pagination to collection tools, full-text issue search, structured issue filtering, and issue deletion with confirmation.

## [Issue Attachments] - 2026-08-20

- Fix attachments added through Create Issue failing to upload.

## [Copy as Prompt] - 2026-08-19

- Add a "Copy as Prompt" action to issue copy actions, matching Linear's native action of the same name. Copies the issue as a structured prompt for coding agents, including its description, team, labels, project, and parent or sub-issues.

## [My Issues Sub Views] - 2026-07-30

- Add a dropdown to the "My Issues" command to switch between the Assigned, Created, and Subscribed sub views, matching the Linear app. Assigned stays the default.

## [Add Copy Shortcuts] - 2026-07-18

- Add `Cmd/Ctrl + Shift + U` shortcut to the "Copy Issue URL" action.
- Add `Cmd/Ctrl + Shift + T` shortcut to the "Copy Title as Link" action.

## [AI Comment Attachments] - 2026-07-14

- Add local file attachments to the AI tools for creating and updating comments. Images are embedded in the comment, while other files are added as links.

## [Templates, Copy Title as Link, and Auth Fix] - 2026-06-17

- Add template support to the Create Issue command. Let users pick a Linear issue template to auto-populate the title, description, labels, project, status, priority, assignee, estimate, due date, and cycle. See https://github.com/raycast/extensions/issues/27138
- Add a "Copy title as link" action to issue copy actions. Copy the issue title as a Markdown/HTML link for pasting into Slack and other apps, matching Linear’s native shortcut. See https://github.com/raycast/extensions/issues/28588
- Fix initial OAuth connection failures that show Raycast’s generic "Something went wrong" error instead of a recoverable sign-in screen. See https://github.com/raycast/extensions/issues/28214

## [Set Priority shortcut] - 2026-06-10

- Move the `Set Priority` shortcut off `⌘ .` so it no longer collides with `Copy Issue ID`. `Set Priority` is now `⌘ ⌥ P` on macOS and `Ctrl Alt P` on Windows.

## [Label Fetching] - 2026-06-09

- Add an "API Label Limit" preference (default 100) so more labels can be fetched per team when creating or editing issues. Increase it if some labels are missing because your team has more than 100 labels.

## [Confirmation Fixes] - 2026-05-15

- Fix AI tools (e.g. `create-issue`, `update-issue`) failing with confusing "Entity not found" errors when assistants pass empty strings (`""`) for optional ID fields. `formatConfirmation` now treats `""` and `null` the same as `undefined`, displaying `-` in the preview instead of attempting a doomed entity lookup that aborts the tool before its main mutation runs.

## [OAuth Client Unification] - 2026-04-04

- Unified OAuth usage in all commands by switching remaining direct token paths to the shared `getLinearClient()` flow.
- Ensures all command auth runs through the same `withAccessToken` / `OAuthService.linear` lifecycle, including refresh-token handling.
- Fix `quick-add-comment-to-issue`: validate API result before treating the operation as successful (check `newComment` instead of the input `comment`).

## [Security Fix] - 2026-03-17

- Bump lodash/lodash-es to fix prototype pollution vulnerability (CVE-2025-13465)

## [Search Custom Views] - 2026-03-16

- Added new "Search Custom Views" command to browse custom views and their issues directly within Raycast
- Custom Views in Favorites now navigate to issue list instead of opening browser
- Paginated custom view fetching (up to 250 views)

## [Auth fixes and toolbar icon] - 2026-03-12

- Fix authentication errors during sign-in that could show "Something went wrong" or fail with "invalid_grant"/"fetch failed", preventing issue creation. See <https://github.com/raycast/extensions/issues/23050> and <https://github.com/raycast/extensions/issues/26174>
- Fix red triangle icon appearing in the toolbar/menubar caused by background auth failures. See <https://github.com/raycast/extensions/issues/24993>

## [Update Shortcuts] - 2026-01-06

- Updated shortcuts to make them cross-platform
- Updated README with information

## [Notification improvements] - 2025-10-29

- Improved notification display to support all notification types by reading directly from the API
- Added "Mark all as read" action to notifications command and menu bar extension
- Bumped `@linear/sdk` to v61.0.0

## [Schema deprecation and update SDK] - 2025-10-13

- Bumped `@linear/sdk` to v60.0.0
- Removed references to "roadmap" which was [deprecated](https://linear.app/changelog/2024-07-25-priority-for-projects-and-micro-adjust) July 2024
- Corrected project list empty state message

## [Status Preference] - 2025-10-09

- Added "Preferred Status" preference to "Create Issue for Myself" command to specify the initial status for new issues

## [Update API and bug fixes] - 2025-04-15

- Updated dependencies
- Fix project statuses bug in AI Extension

## [Fix Search Issue] - 2025-03-11

- Updated getIssues to use the new searchIssues API instead of issueSearch ( now deprecated )

## [Fix Creation Issue] - 2025-02-25

- Fixed issue creation with stateId because of closing quote in the GraphQL mutation.
- Added npm run publish to publish the extension to the Raycast Store as per [Docs](https://developers.raycast.com/basics/publish-an-extension).

## [✨ AI Enhancements] - 2025-02-21

## [Focus Shortcuts] - 2025-02-07

- Added input focus sub-commands to the `Create Issue` command for changing the focused form input quicker.

## [Search Projects Fixes] - 2024-11-08

- [#15052](https://github.com/raycast/extensions/issues/15052): Fixed incomplete project list by adding pagination and utilizing search text to fetch projects directly.

## [Search Projects Fixes] - 2024-08-08

- [#13882](https://github.com/raycast/extensions/issues/13882): Replaced filtering on roadmaps with filtering on initiatives, as initiatives replaced roadmaps.
- Made Delete Project action alert destructive and added a retry option in case of errors.

## [Documents and Issues Fixes] - 2024-07-25

- Create Issue: Fixed issue that made projects, cycles, estimates, etc. disappear in the form after consecutive issue creation.
- Issue Actions: Standardized the issue deletion shortcut.
- Documents: Moving documents action does not show the current entity and removed delete action from Document Detail view.

## [Document Support] - 2024-07-18

- New "Search Documents" command to search documents across Linear projects and initiatives. Supports typeahead if there are too many docs.
- New action "Show Project Documents" to look up project documents.

## [Fixes] - 2024-07-08

- [#10856](https://github.com/raycast/extensions/issues/10856): Typeahead search for teams while creating/editing issues and in active cycles command. Typeahead is only triggered if no. of teams is > 50.
- [#8704](https://github.com/raycast/extensions/issues/8704): Typeahead search for users/assignees/leads in various actions and commands, getting rid of missing assignees issue. Typeahead is only triggered if no. of users is > 50.
- [#13194](https://github.com/raycast/extensions/issues/13194): Feature to add links while creating issues and ad-hoc action to add attachments and links while viewing issues.
- The order of teams in "Create issue" respects the order of teams in the Linear native application.
- When using "Create issue for myself" without specifying a preferred team in settings, use first team from the sorted array of teams.

## [Improved Notifications] - 2024-06-14

- Added support for all types of notifications, ensuring that "Unknown Notification" no longer appear.

## [Project Improvements] - 2024-06-11

- Added support for all the latest Linear icons.
- Introduced a new "See Project Updates" action.

## [Action Shortcut] - 2024-06-10

- Added a new shortcut in the Search Projects command: Press Cmd + Enter to open a project in Linear.

## [Improvements] - 2024-05-30

- Added preference to hide redundant (Done, Canceled, Duplicate) issues across all searches

## [Bug Fixes] - 2024-05-25

- Fixed milestones to be updated with "Create Issue" command

## [Improvements] - 2024-05-14

- Notifications now support Projects (Updates, comments, reactions, added as member), Document Mentions and Bots (GitHub and GitLab)
- Updated Project Icons

## [Added two new actions] - 2024-05-10

- Added two new toast actions: `Copy Issue ID as Link` and `Copy Issue Title as Link`

## [Fix missing icons] - 2024-05-01

- Update missing Linear icons

## [Improvements] - 2024-04-29

- Add pagination when searching issues
- Rename "Assigned Issues" to "My Issues"

## [New icons] - 2024-04-26

- Use new Linear icons

## [Fix Creating issue with milestone] - 2024-04-23

- Fix defining `milestoneId` in payload.

## [Enhanced Notifications] - 2024-03-12

- Notifications now include links to comments, project updates, and projects, making it easier to navigate directly to the relevant content in Linear.
- You can now copy the URL of a notification's related item directly from the notification panel.

## [Improve Notifications search] - 2024-03-01

- It's possible to search your notifications by issue identifiers, issue titles, or usernames.

## [Fix images in issues] - 2024-02-02

- Images are now properly loaded when looking at the details of an issue.

## [Use OAuth utils] - 2024-02-01

- Use new OAuth utils

## [Fix projects search not working] - 2024-01-30

- The projects search was not working in case there were no roadmaps available. This is now fixed.

## [Add Favorites command] - 2024-01-05

- Add `Favorites` command to browse your Linear favorites right from Raycast.

## [Add issue links] - 2023-12-29

- Add support for issue links. It is now possible to see the number of links an issue has from the detail view. You can also browse them in a dedicated view.

## [Mark notification as read without opening it] - 2023-11-16

- You can now mark notification as read in the menu bar without opening the notification by pressing `⌥` and clicking the notification.

## [Include team key as keyword in Create Issue command] - 2023-09-22

Added the team key as a keyword in the "Create Issue" function so that it will appear when the user searches for a key.

## [Fix] - 2023-08-23

Fixed "Workflow state not in same team as issue" error for Break Issue into Sub-issues error.

## [Add milestone functionality] - 2023-08-16

Linear now allows users to create milestones within projects. This feature is now available on this extension.

## [Add "Break Issue Into Sub-Issues" action] - 2023-05-09

Thanks to AI, the Linear extension has a new issue action: `Break Issue Into Sub-Issues`. It takes the issue title and description as context and generates actionable sub-issues that you can choose to create or not.

## [Set title field as default in Create Issue command] - 2023-05-02

Previously, the `Team` field was the default one when the user had more than one team in the `Create Issue` command. Since users often add issues to the same team, let's make the `Title` field the default.

## [Remove Raycast signature] - 2023-04-19

- Remove Raycast signature preference from the `Create Issue` command

## [Add multiple attachments when creating an issue] - 2023-02-28

- Add support for multiple attachments in the `Create Issue` command
- Fixed a bug where the title form field was not focused if the teams field was hidden.

## [Add support for roadmaps] - 2023-02-23

- Add roadmaps dropdown in `Search Projects` command
- Add target date and teams accessories in `Search Projects` command

## [Adjust colors contrast in light mode] - 2023-02-08

- Adjust color contrast on icons so that they're more visible in light mode

## [Add attachment to Create Issue command] - 2023-01-24

- Add a file picker on the `Create Issue` command to add a single attachment on a newly created Linear issue

## [Add due date action] - 2023-01-19

- Add a new action to set due dates on issues
- Add due date accessory on issue list items

## [Quick Add Comment to Issue command] - 2023-01-18

- Add a new command allowing you to quickly add a comment to an issue using its issue ID.

## [Fix icons] - 2022-12-20

- Fix a bug where Linear icons would not show up in the list's accessories for projects
- Fix a bug where Linear icons would not show up if the corresponding icon in the file system doesn't exist
- Add new predefined icons

## [Add new accessories in issue list] - 2022-12-12

- Add cycle, project, label, and estimate accessories in the issue list if any

## [Added right click support to menubar] - 2022-12-05

- Added right click support to menubar which mark the issue as read.

## [Copy Formatted Issue URL Action] - 2022-11-23

- Add a new "Copy Formatted Issue URL" Action

## [Add all teams option in "Search Projects" command] - 2022-11-21

- Add an `All teams` option in `Search Projects` command allowing users to see all projects in a Linear workspace

## [Create issue customization] - 2022-10-13

- Add a preference to select the toast copy action after creating the issue
- Add a preference to automatically the title field or not
- Fix a bug where the sections were not ordered when searching
- Refactor the project and issue edition to use `useForm`

## [Support emojis for projects] - 2022-09-20

- Add support for emojis in projects

## [Various improvements] - 2022-08-11

- Add "Add Comment" action from the issue list
- Support project updates notifications
- Refactor how all states are retrieved in "Active Cycle", "Created Issues", "Assigned Issues" commands, and project issues.
- Update Raycast dependencies

## [Fix issue creation when there's only one team] - 2022-07-27

Fix an issue where it wasn't possible to create an issue if the user only has one team in their workspace.

## [Comment improvements] - 2022-07-26

- Add the ability to add/edit a comment
- Add an empty screen if there are no comments for a given issue
- Add a warning before deleting a comment

## [New commands and open sourced] - 2022-07-21

Introduce "Notifications" and "Create Project" commands to the Linear extension.

The extension is now open source and its source can be found in the `raycast/extension` repository.

## [Added Search Projects command] - 2022-02-23

Introduced Search Projects command to the Linear extension.

## [Added Extension to Store] - 2021-11-30

Linear added to the Raycast Store.
