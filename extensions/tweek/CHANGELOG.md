# Tweek Task Manager Changelog

## [Reduce API Read Calls & Shared Cache] - {PR_MERGE_DATE}

- **Shared Task & Session Cache**: Reuse cached calendars and custom colors (6-hour TTL), share dated task ranges across overlapping windows, and cache Someday lists individually (10-minute TTL) with in-flight request deduplication and API-key account isolation.
- **In-Place Cache Updates**: Avoid full refetches when creating, completing, rescheduling, updating, or deleting non-recurring tasks across Dashboard, Month View, Widgets, Quick Add, and AI Tools.
- **Optimized Background Widgets**: Skip unused color and dated-task requests in Root Search widgets, fetch only the configured Someday list when filtered, and tune background refresh intervals to conserve Tweek monthly API read quota.
- **Task Actions**: Open the full Markdown view with `⌘ + Shift + P` to avoid a conflict with Raycast’s search bar dropdown, and clarified which occurrences are deleted when removing a recurring task.

## [Root Search Widgets] - 2026-12-16

- **Root Search Widgets**: Added 4 interactive Raycast widgets (`Today & Upcoming Tasks`, `Task Progress & Stats`, `Someday Tasks`, and `Activity Trend`) with background refresh intervals, per-widget calendar overrides, and direct task completion/scheduling actions.
- **Dashboard Deep-Linking**: Clicking a widget item or stat opens `Tweek Dashboard` directly on the corresponding view, preset, or task.

## [Monthly Calendar] - 2026-10-09

- **Monthly Calendar View**: New month grid in the Dashboard (`⌘ + ⌥ + M`) with color-coded task dots per day, month navigation, calendar switcher, and per-day task management.
- **Preference**: New `Dashboard View` toggle to open the Dashboard as the monthly calendar by default.
- **Renamed Command**: `Ask Tweek` is now `Summarize My Tasks (AI)` to distinguish it from Raycast's built-in `Ask Tweek Task Manager` AI Chat entry.

## [Initial Version] - 2026-10-06

- **Dashboard Command**: View Today's tasks, Upcoming weekly schedule, Overdue tasks, and Someday lists with instant Calendar switcher.
- **Raycast AI Integration (`@tweek` & `Ask Tweek`)**: Native AI tools (`get-calendars`, `get-tasks`, `create-task`, `update-task`, `complete-task`, `delete-task`) and `Ask Tweek` command.
- **Create Task & Quick Add Commands**: Modal form with single & bulk creation mode, plus a `no-view` Quick Add command with inline `@date` and `#color` syntax.
- **Search Tasks Command**: Real-time search and filtering by date preset, calendar, and color badge.
