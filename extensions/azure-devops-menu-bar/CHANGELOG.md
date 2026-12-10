# Changelog

## [Smoother Favorites and Approval Status] - {PR_MERGE_DATE}

- Keep saved favorite ordering ready when opening the menu to avoid briefly regrouping repositories.
- Keep pull requests accessible if saved favorites cannot be loaded, with an error explaining the problem.
- Clear personal pipeline approval checkmarks after each gate resolves; later gates are evaluated independently.

## [Your DevOps Control Tower, Upgraded 🚀] - 2026-12-10

- ⭐ **Your repos. Front and center.** Favorite repositories and bring their active PRs to the top. Manage favorites in a searchable window that stays open while you organize.
- 🕒 **Follow the run—not just the request.** See running and queued pipelines alongside approvals, with 🔔 requests needing attention shown first.
- ✅ **Every approval counts.** PRs show one checkmark per approving reviewer. Pipelines you approved get their own checkmark, so you can follow what happens next.
- 👀 **Approved doesn’t mean forgotten.** Personally approved PRs and active pipelines are visible by default, with independent Hide/Show controls.
- ⚡ **Stay closer to live.** Background refresh now defaults to one minute, while preserving explicitly chosen intervals.
- 🧹 **Less setup. More focus.** Removed the Preferred Repository setting. Use favorites to prioritize repositories or the repository filter to narrow your view.

**Upgrade note:** Both approved-item filters are enabled once on upgrade; subsequent choices are remembered.

## [Initial Release] - 2026-12-08

- Initial menu-bar monitor, pull request reviewer views, and project pipeline inventory.
- Added read-only build, approval, environment, and optional classic Release coverage with persistent event deduplication.
- Keep NEW badges across refreshes until five minutes after opening the menu, or until opening the PR.
- Include pipeline/run names and actual status in pipeline alerts.
