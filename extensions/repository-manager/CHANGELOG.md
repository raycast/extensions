# Repository Manager Changelog

## [Faster and More Accurate Repository List] - {PR_MERGE_DATE}
- **Accurate Dirty State**: Compute Git status with a single `git status` per repository; folders containing only ignored files or empty directories no longer mark a clean repository as changed
- **Instant Git Status**: Remember Git status between launches and refresh it in the background without clearing the list indicators
- **Always Up-to-Date List**: Show the last known repositories instantly and re-scan the projects folder in the background, so new repositories appear without clearing a cache
- **Fewer Re-Renders**: Favorites, tags, and recent projects reload without re-scanning the disk or re-running Git, and list items only re-render when their own data changes
- **Worktrees and Submodules**: Mark Git worktrees and submodules with their own icon and tag, show their main repository or superproject, and list them next to it, including worktrees kept inside their main repository
- **Type Filter**: Filter by repositories, worktrees, or submodules, and leave worktrees or submodules out with the new "Include Git Worktrees" and "Include Git Submodules" preferences
- **Detached HEAD**: Show when no branch is checked out, and don't report submodules and worktrees on a detached HEAD as missing an upstream
- **Non-Blocking Scan**: Read project configs and Git remotes asynchronously
- **No Index Lock Contention**: Read Git status without taking optional locks, so the extension never competes with your editor or terminal for `index.lock`
- **Search Keywords**: Search repositories by folder, tag, or current branch
- **Resilient Scan**: A mistake in the configuration file of one repository no longer affects the others, and a repository that does not respond no longer blocks Git status
- **Git Pull Shortcut**: Move "Pull Latest Changes" to `⌘` + `⇧` + `P` (`Ctrl` + `Shift` + `P` on Windows), since `⌘` + `P` is reserved by Raycast for the list filter
- **Dependencies**: Update to ESLint 10 with flat config and TypeScript 6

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
