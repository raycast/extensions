# Repository Manager Changelog

## [Faster and More Accurate Repository List] - {PR_MERGE_DATE}

- **Always Up-to-Date List**: The last known repositories and Git status show instantly, then refresh in the background, so new repositories appear on their own. "Refresh Repositories" replaces "Clear Cache"
- **Worktree and Submodule Types**: Worktrees and submodules have their own icon and tag, show the repository they belong to, and are listed next to it, even when they are deeper than the scanning depth
- **Type Filter**: Filter by repositories, worktrees, or submodules, and leave worktrees or submodules out with the new "Include Git Worktrees" and "Include Git Submodules" preferences
- **Accurate Git Status**: Ignored files and empty folders no longer mark a clean repository as changed, and a detached HEAD is shown as such instead of as a missing upstream
- **Search Keywords**: Search repositories by folder, tag, or current branch
- **Git Pull Shortcut**: "Pull Latest Changes" moves to `⌘` + `⇧` + `P` (`Ctrl` + `Shift` + `P` on Windows), since `⌘` + `P` is reserved by Raycast for the list filter
- **Fixes**: A mistake in one repository's configuration file no longer affects the others, a repository that does not respond no longer blocks Git status, and reading Git status no longer competes with your editor for Git's `index.lock`

## [Git Worktrees and Submodules] - 2026-12-23

- List linked Git worktrees and initialized submodules with their Git status and remote actions.

## [Windows Support] - 2026-11-27
- Add native Windows support with platform-specific defaults and keyboard shortcuts.
- Open Windows Terminal, PowerShell, and Command Prompt in the repository directory.
- Support Windows paths, PATH lookup, and package-manager command shims.
- Share application launching with Start Development and report launch failures.
- Keep optional tokei statistics cross-platform and editor window resizing macOS-only.

## [Repository Workflow, Tags, and AI Briefs] - 2026-05-12
- **Repository Tags**: Add custom tags to repositories, show them in the list, and filter by tag from the main repository filter dropdown
- **Unified Filters**: Combine directory, health, recent, favorite, and tag filters in the upper-right list filter with clearly labeled sections
- **AI Repo Briefs**: Generate a concise Raycast AI brief from repository metadata, Git status, recent commits, tracked diffs, and readable untracked files
- **Config Wizard**: Create and edit project configuration from a guided form while keeping direct JSON editing, migration, and deletion actions available
- **Repository List Health**: Show Git status, upstream, ahead/behind, dirty state, and recently opened indicators directly in the repository list
- **Health Filters**: Filter repositories by attention state, dirty worktrees, ahead/behind branches, missing upstreams, and recently opened projects
- **Project Scripts**: Discover and run scripts from `package.json`, `Makefile`, `justfile`, and `Taskfile` files
- **Git Remote Shortcuts**: Open pull requests, issues, actions/pipelines, compare pages, and new pull request pages for supported Git hosts
- **Commit History Improvements**: Display Git tags in commit history and commit details
- **Code Statistics**: Use `tokei` for language statistics, with refreshed formatting and installation guidance when the command is unavailable
- **Scanning Performance**: Scan project directories concurrently, skip generated dependency/build folders, prune deleted projects from the cache, and resolve `~` paths consistently
- **Git Status Performance**: Detect untracked files without counting every untracked path, improving performance in large repositories
- **List Preferences**: Add controls for Git info and the Recently Opened section in the repository list

## [Tokei command to show statistics] - 2025-06-25
- Better handling of tokei command, displaying installation options when not found

## [Advanced Git Integration & Enhanced UI] - 2025-06-24
- **Git Statistics & Analytics**: View comprehensive repository statistics including total commits, branches, tags, and contributor analysis
- **Git Commits Browser**: Browse commit history with branch selection, view detailed commit information, and copy commit hashes
- **Performance Optimizations**: Optimized directory scanning, caching mechanisms, and UI rendering

## [Add Customizable Primary Action] - 2024-09-07
- Fix issue with duplicated repositories not showing up because of not unique indexes
- Add customizable primary action in settings

## [Add Favorites] - 2024-09-07
- Add the possibility to mark a project as favorite to show it at the top of the list

## [Initial Version] - 2023-10-06
