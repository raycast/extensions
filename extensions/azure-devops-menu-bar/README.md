# Azure DevOps Menu Bar

A read-only Raycast extension for macOS. See pull requests assigned to you and pipeline approvals you can act on. Open any item in Azure DevOps to review or approve it.

## Commands

| Command                   | Purpose                                                                            |
| ------------------------- | ---------------------------------------------------------------------------------- |
| **Azure DevOps Menu Bar** | Keep PR and pipeline-request counts in the macOS menu bar and open items directly. |
| **Pull Requests**         | Search and filter your direct and group reviewer assignments.                      |
| **Pipelines**             | Browse pipeline definitions, runs, deployments, approvals, and requests.           |

After setup, the menu-bar workflow does not require opening Raycast's main window. Raycast must remain running.

## Setup

Install **Azure DevOps Menu Bar** from the Raycast Store, then run its menu-bar command and fill in the preferences. An Azure DevOps account with access to the project and a personal access token (PAT) are required. Self-hosted Server installations require HTTPS with a trusted certificate and PAT authentication.

| Preference                 | Azure DevOps Services                                | Azure DevOps Server 2022.1+                               |
| -------------------------- | ---------------------------------------------------- | --------------------------------------------------------- |
| Platform                   | Azure DevOps Services                                | Azure DevOps Server 2022.1+                               |
| Organization or Collection | `contoso` for `https://dev.azure.com/contoso`        | Your collection name                                      |
| Server Base URL            | Leave blank                                          | HTTPS installation URL, without the collection or project |
| Project                    | Exact project name or GUID. Enter spaces, not `%20`. | Same                                                      |
| Personal Access Token      | Paste into the password field                        | Use a token issued by your server                         |

Create a [personal access token](https://learn.microsoft.com/en-us/azure/devops/organizations/accounts/use-personal-access-tokens-to-authenticate) with **Code (Read)**, **Identity (Read)**, and **Build (Read)**. **Graph (Read)** is optional on Services. Add **Release (Read)** only for classic releases. No write scopes are needed. Leave REST API overrides blank unless troubleshooting.

To see PRs from other projects, enter comma-separated names or GUIDs in **PR-Only Projects**. They must be in the same organization or collection. An extra project's PR only appears if one of your groups is a required or optional reviewer. Direct-only assignments still appear in the main project. Pipelines and approvals come only from the main project.

After changing or clearing **PR-Only Projects**, reopen the menu to refresh with the new settings.

## Use

- The menu-bar badge shows the number of visible PRs and pipeline approvals or requests needing attention, not all active runs. PRs are grouped by repository.
- **Pipeline Runs, Approvals & Requests** shows all active pipelines in the main project. Requests needing attention appear first with 🔔, followed by other running or queued work with 🕒 (or ✅ while a gate you approved waits for other approvers). A request's parent run is not repeated as another activity entry.
- **Filters → Hide Pipelines I Approved** hides gates you approved that are still waiting for other approvers. They are shown by default with ✅ and labeled **Approved by you**. After that gate resolves, the personal checkmark and label clear on the next successful refresh, and the active run is visible again. Each later gate is evaluated independently. A new request needing your attention keeps its 🔔 and is never hidden by this filter. Completed approval history is not added.
- **Manage Favorites…**, directly below the Pull Requests heading and above the repositories, opens a searchable repository list inside the existing Pull Requests command. It includes repositories from the main project and configured PR-only projects, even if they have no PRs. Select a repository and press Enter to favorite/unfavorite it; changes save immediately and the window stays open.
- Favorite repositories appear first with ⭐ before their names, followed by a plain divider and other repositories. Favorites do not bypass PR filters or pin empty repositories: only repositories with visible active PRs appear. The divider appears only when both groups are populated. Favorite choices survive PRs disappearing and returning.
- Saved favorites are cached for immediate menu ordering, including after adding or removing a favorite. If that cache is absent or cleared, the repository and Settings content waits briefly for saved favorites instead of first showing the wrong grouping. If saved favorites cannot be loaded, an error is shown and repositories remain accessible without favorite ordering; an available cached ordering is retained.
- The old **Preferred Repository** preference has been removed. Browse Pull Requests no longer applies an automatic repository filter; use favorites for ordering or select a repository in the view's filter.
- Icons after each PR title show one ✅ per approving reviewer, including approvals with suggestions and reviewers outside your own assignments. Group aggregate votes are not counted as additional approvals. Other vote states on your direct and group assignments appear once each.
- A **NEW** icon marks newly detected PRs and their repository submenus. Badges survive refreshes until you open the menu, then expire after five minutes; reopening the menu does not restart the timer. Opening a PR from the menu or PR list clears its badge immediately. PRs that leave the list lose their badge. The first sync for a configuration establishes the list without marking existing PRs as new.
- A warning icon means an enabled, required Azure DevOps branch policy failed, even if you approved the PR. Optional or pending checks don't trigger the warning.
- **Filters → Hide Pull Requests I Approved** hides personally approved PRs; they are shown by default. Draft PRs remain hidden by default. Another group member's approval is not treated as your personal approval.
- Both approved-item filters are enabled once when upgrading to this behavior, including for users who previously hid approved PRs. Later choices are saved independently and shared with the corresponding Browse view's **Filters** actions.
- **Filters → Hide Pull Requests with Failed Required Checks** is off by default. It hides only confirmed failures; PRs whose checks could not be read stay visible.
- **Browse Pull Requests** and **Browse Pipelines** open searchable views. Pipeline approvals link to the run that needs attention.
- Background refresh defaults to one minute; explicit interval choices are preserved. Choose **1**, **5**, **10**, **20**, **30**, or **60 minutes** in Extension Preferences. Raycast schedules refreshes approximately. Opening the menu starts a fresh sync without waiting for the interval, or uses the result of a sync already in progress. The header shows **Syncing...** while the last synced counts stay visible.
- Pull requests and pipelines sync in parallel, with up to four Azure DevOps requests in flight per refresh.
- New review assignments and pipeline events can show a brief Raycast alert. Creating a PR does not trigger an alert by itself.
- Event alerts use toasts while browsing a list, so the results stay open, and HUDs for menu-bar or background refreshes. Pipeline alerts include the pipeline/run name and actual status, including **Partially Succeeded** results grouped under failures.

If a refresh fails, use **Copy Refresh Error**. Remove internal project details before sharing it. If a PR is missing, check that it is active and assigned to you or one of your groups.

[Privacy](PRIVACY.md) · [Report an Issue](https://github.com/erwinc1/azure-devops-menu-bar/issues) · [Security](https://github.com/erwinc1/azure-devops-menu-bar/blob/main/SECURITY.md) · [MIT License](https://github.com/erwinc1/azure-devops-menu-bar/blob/main/LICENSE)
