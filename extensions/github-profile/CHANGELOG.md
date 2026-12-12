# GitHub Profile Changelog

## [Replace Retired OSS Insight Charts] - {PR_MERGE_DATE}

- Replaced retired OSS Insight chart images in **Show Public Activity Charts** with self-rendered SVG monthly and weekday contribution charts plus a recent repository and language breakdown from GitHub's APIs.

## [Consistent GitHub Icon Size] - 2026-11-21

- The extension icon now matches GitHub Gist in light and dark appearances.

## [Improve Dashboard and Loading Reliability] - 2026-11-14

- The contribution heatmap now appears first with light and dark appearances, recent totals, and streak statistics.
- Profile details now use a compact layout, and repository previews include descriptions and activity statistics.
- A searchable repository browser now provides clone links and shortcuts to issues and pull requests.
- Each profile section now loads independently, preserves cached data during refresh, and reports request failures after a 15-second timeout.
- Missing authentication and contribution failures now show recovery instructions instead of fabricated or zero-contribution data.
- OSS Insight charts now have consistent display widths and open through the **Show Public Activity Charts** action.
- The command now offers **Refresh Profile** and **Open Extension Preferences** actions, along with shortcuts to starred repositories and authored issues and pull requests.

## [Fix Style in Dark Mode] - 2025-04-14

- 🎨 Update style in dark appearance

## [Fix Mock Data] - 2025-03-17

- 🔐 Change GitHub token as required field

## [Initial Version] - 2025-03-12

- 📊 View GitHub profile details, contribution heatmap, and top repositories
- 🔍 Display your recent activity and contribution statistics
- 📈 Track your GitHub presence all within Raycast
