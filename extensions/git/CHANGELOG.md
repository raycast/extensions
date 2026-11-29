# Changelog

## [Fix Last Visited Repository] - {PR_MERGE_DATE}

### Fixed
- **Open Last Visited Git Repository**: Open the repository that was actually visited last instead of the one from the cached list, and stop recording a visit for the cached repository before the stored list is read
- **Manage Repositories**: Record the visit time before scanning repository languages, so a slow or failed scan no longer keeps a repository in its old position

## [Fix Reword Message Handling] - 2026-09-14

### Fixed
- **Rebase**: Keep reword messages literal in interactive rebase, so `$(...)` and backticks are no longer run by the shell, and multi-line messages no longer break the rebase

## [Fix Pager and Editor Environment Variables] - 2026-09-14

### Fixed
- **Git**: Fix "Use of PAGER is not permitted without enabling allowUnsafePager" (and the same error for `EDITOR`) when the shell exports a pager or editor
- **Rebase**: Fix "Continue Rebase" failing with "Use of GIT_EDITOR is not permitted" and breaking every later Git command until the extension reloads
- **Rebase**: Fix interactive rebase (reword, squash, fixup, drop, edit) failing with "Configuring sequence.editor is not permitted"

## [Update] - 2026-08-13

### Added
- **Manage Repositories**: Open a repository automatically after adding or creating a single one
- **Git**: When checkout, merge, rebase, pull, cherry-pick, revert, or create branch is blocked by local changes, offer to stash, retry, then restore the stash
- **Worktrees**: Switch to a worktree after creating it
- **Commits**: Generate a commit message (⌘G) in the style of recent commits in the repository
- **Commits**: Search the full commit history with Git instead of filtering only the loaded page

### Changed
- **Branches**: Keep the create-branch name draft until the branch is created successfully

## [Update] - 2026-07-30

### Fixed
- **Diff**: Fix crash when opening the file diff view caused by a missing `strtok3` runtime import from `file-type`

## [Update] - 2026-07-30

### Fixed
- **Diff**: Fix crash when opening the file diff view caused by a missing `strtok3` runtime import from `file-type`

## [Update] - 2026-07-30

### Added
- **Worktrees**: Add "Worktrees" view listing all worktrees of the repository with actions to open, copy the path and delete a worktree
- **Branches**: Show an indicator on branches that are checked out in another worktree and open that worktree on checkout
- **Manage Repositories / Switch Repository**: List linked worktrees of the known repositories as `<repository>: <worktree>` entries

### Fixed
- **Worktrees**: Read repository state (rebase/merge/cherry-pick progress, stashes, local config) from the correct Git directory when a linked worktree is opened

## [Update] - 2026-05-25

### Added
- **Manage Repositories**: Add "Clear Cache" action for clearing the extension cache

### Changed
- **Storage**: Move stable data from `Cache` to `LocalStorage`

### Fixed
- **Diff**: Show raw Git diff output without stripping leading whitespace from added/removed lines, so indented code changes display correctly
- **Commit Details**: Load changed files with `--first-parent` when fetching a commit by hash, matching the commits history view for merge commits

## [Update] - 2026-05-11

### Added
- **Remotes**: Add "Host Provider" dropdown to `RemoteEditorForm` for manually selecting the provider for unknown host URLs

### Fixed
- **Remote Host Parser**: Fix SSH URL parsing with port (e.g. `git@host:2224/org/repo.git`)
- **Azure DevOps**: Fix logo icon path

## [Update] - 2026-04-13

### Added
- **Remotes**: Add action to create a new repository on GitHub (`CreateGitHubRepositoryAction` in `RemotesView`)
- **Remotes**: Add actions to open the remote repository in web IDEs (`github.dev`, `vscode.dev`) with VS Code Dev icon
- **GitHub**: After creating a repo via the GitHub new-repository page, automatically navigate to Add Remote with `origin` and HTTPS URL prefilled (`RemoteEditorForm` default props)
- **Remotes**: When adding a remote, use clipboard text as the default fetch/push URL when it looks like a valid Git URL
- **Manage Repositories / Clone**: When cloning from the clipboard, validate the URL before starting clone

### Changed
- **Switch Repository**: Exclude the current repository from the list of repositories to switch to
- **Switch Repository**: Remove grouping by parent directory and sort by visit date instead

## [Update] - 2026-02-19

### Added
- **GitIgnore**: Add "Add to .gitignore" action for files in status view
  - Introduce `GitIgnoreAction` with form for adding patterns to `.gitignore`
  - Add `checkIgnorePattern` and `addToGitignore` methods to `GitManager`
  - Preview matched files before adding patterns
- **Gravatar**: Add user icon display options in commits list
  - Add `userIconProvider` preference (None, Author's initials, Gravatar variants)
  - Implement `GravatarIcon` component for Gravatar and initials-based avatars
  - Support Retro, Identicon, Mystery Person, Monsterid, Robohash, Wavatar styles
- **Submodules**: Add "Show Repository" action for submodules
  - Introduce `SubmoduleShowRepositoryAction` component
  - Enable opening submodules in a new window
  - Add "Update Submodule" action for updating submodules
  - Add "Delete Submodule" action for deleting submodules
  - Add "Add New Submodule" action for adding new submodules
  - Add "Update All Submodules" action for updating all submodules
- **Git Config**: Add "Git Config" view for managing local git config
- **Git LFS**: Add "Git LFS" view for managing Git LFS filters
- **Preferences**: Add new preferences:
  - "Initial Tab" preference for opening repositories
  - "Binary Path" preference for git binary path

### Changed
- **Interactive Rebase**: Improve UX and safety
  - Add search bar placeholder ("Pick, reword, edit, drop, squash, fixup")
  - Rename "Pick" action to "Apply Rebase" with Checkmark icon
  - Add pre-rebase guard for uncommitted changes
  - Use dynamic icons for squash and fixup actions (`arrow-down-left.svg`)
- **Commit Details**: Improve performance by fetching commit details only when needed

### Fixed
- **Git Clone**: Refactor clone process for improved reliability
- **Upstream Branch**: Enhance null safety in upstream branch handling

## [Update] - 2026-02-06

### Added
- **GitHub Integration**: Add deployment and GitHub Pages links
  - Add "Deployments" link with keyboard shortcut (Cmd+D) for GitHub repositories
  - Add "GitHub Page" link for accessing GitHub Pages sites

### Fixed
- **Branch Actions**: Correct remote branch name for checkout
  - Fix branch checkout logic to properly construct remote branch name

## [Update] - 2026-01-21

### Added
- **Commands**: Add "Open Last Visited Git Repository" command
- **Repository Navigation**: Add "Switch Repository" action
  - Introduce `SwitchRepositoryAction` component with keyboard shortcut (Ctrl+R)
  - Enable quick switching between repositories without leaving the current view

### Changed
- **Commits**: Improve error handling in `useGitCommits` hook
  - Add try-catch block to prevent crashes when fetching commits fails
  - Return empty data gracefully on errors instead of throwing exceptions

## [Update] - 2026-01-17

### Added
- **Remotes**: Add submenu for remote links and pages
  - Introduce `RepositoryAttachedLinksAction` submenu
  - Enhance `RemoteWebPageAction.Base` to show remote title
  - Expand host-specific web page links for GitHub, GitLab, Gitea, Bitbucket, and Azure DevOps
- **Manage Repositories**: Add "Delete Folder" action for repository directories
- **Repository**: Allow creating new Git repositories
  - Introduce `CreateRepositoryForm` to initialize empty Git repositories
  - Add `CopyToClipboardMenuAction` for repository paths and remote URLs
  - Refactor "Add Repository" into a submenu for better organization
- **Git**: Add keyboard shortcuts for remote host actions (Issues, Actions, Pipelines)
- **Git**: Enable Commit Changes action for empty repositories

### Changed
- **Core**: Reorder `FileManagerActions` and `ToggleDetailAction` in views
- **Manage Repositories**: Adjust `RepositoryAttachedLinksAction` placement
- **Manage Repositories**: Separate quicklink action section

## [Initial Version] - 2025-11-13

- Added Git Client extension
