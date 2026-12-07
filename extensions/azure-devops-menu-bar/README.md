# Azure DevOps Menu Bar

A read-only Raycast extension for macOS. See pull requests assigned to you and pipeline approvals you can act on. Open any item in Azure DevOps to review or approve it.

## Install

Install Raycast 2 and [nvm](https://github.com/nvm-sh/nvm), then run:

```sh
git clone https://github.com/erwinc1/azure-devops-menu-bar.git
cd azure-devops-menu-bar
nvm install
nvm use
npm ci
npm run dev
```

In Raycast, open **Azure DevOps Menu Bar** and fill in the preferences.

| Preference                 | Azure DevOps Services                                | Azure DevOps Server 2022.1+                               |
| -------------------------- | ---------------------------------------------------- | --------------------------------------------------------- |
| Platform                   | Azure DevOps Services                                | Azure DevOps Server 2022.1+                               |
| Organization or Collection | `contoso` for `https://dev.azure.com/contoso`        | Your collection name                                      |
| Server Base URL            | Leave blank                                          | HTTPS installation URL, without the collection or project |
| Project                    | Exact project name or GUID. Enter spaces, not `%20`. | Same                                                      |
| Personal Access Token      | Paste into the password field                        | Use a token issued by your server                         |

Create a [personal access token](https://learn.microsoft.com/en-us/azure/devops/organizations/accounts/use-personal-access-tokens-to-authenticate) with **Code (Read)**, **Identity (Read)**, and **Build (Read)**. **Graph (Read)** is optional on Services. Add **Release (Read)** only for classic releases. No write scopes are needed. Leave REST API overrides blank unless troubleshooting.

To see PRs from other projects, enter comma-separated names or GUIDs in **PR-Only Projects**. They must be in the same organization or collection. An extra project's PR only appears if one of your groups is a required or optional reviewer. Direct-only assignments still appear in the main project. Pipelines and approvals come only from the main project.

After changing or clearing **PR-Only Projects**, open **Browse Pull Requests** once to sync the setting to the menu.

## Use

- The menu-bar badge shows the number of visible PRs and pipeline approvals or requests. PRs are grouped by repository.
- Icons after each PR title show the votes on your direct and group review assignments, without repeating the same vote state.
- A warning icon means an enabled, required Azure DevOps branch policy failed, even if you approved the PR. Optional or pending checks don't trigger the warning.
- **Filters** can show drafts or PRs you already approved. Both are hidden by default. A group approval is not treated as your personal vote.
- **Filters → Hide Pull Requests with Failed Required Checks** is off by default. It hides only confirmed failures; PRs whose checks could not be read stay visible.
- **Browse Pull Requests** and **Browse Pipelines** open searchable views. Pipeline approvals link to the run that needs attention.
- Background refresh defaults to ten minutes. Choose **1**, **5**, **10**, **20**, **30**, or **60 minutes** in Extension Preferences. Raycast schedules refreshes approximately. Opening the menu starts a fresh sync without waiting for the interval. The header shows **Syncing...** while the last synced counts stay visible.
- New review assignments and pipeline events can show a brief Raycast alert. Creating a PR does not trigger an alert by itself.

If a refresh fails, use **Copy Refresh Error**. Remove internal project details before sharing it. If a PR is missing, check that it is active and assigned to you or one of your groups.

[Contributing](CONTRIBUTING.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md) · [MIT License](LICENSE)
