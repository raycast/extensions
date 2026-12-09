# Metrix.Bar Changelog

## [0.2.0] - {PR_MERGE_DATE}

- Display local renamed dashboard names (`name`), cleaner subtitles, and search across instance IDs, root dashboard IDs, titles, groups, and categories.
- Organize **Search Dashboards** into Pinned and custom sidebar group sections with filter dropdowns (`All`, `Enabled`, `Disabled`, `Updates Available`, and groups), error/update indicators, and a toggleable live details pane (`⌘D`) showing snapshot errors, metadata, and documentation.
- Add in-place dashboard controls: **Panel Actions** (`Open in Window`, `Toggle Panel`, `Close Panel`, `Open in Full Screen`, and Plus `Launch Standalone App`), single-dashboard refresh (`⌘⇧R`), copy panel link (`⌘⇧C`), enable/disable toggle, sidebar pin/unpin (`⌘.`), local rename (`⌘E`), and custom group assignment.
- Add the **Refresh All Dashboards** command to refresh every enabled dashboard in the background with HUD feedback.
- Add the **Browse Registries** command to search Official, Awesome, and custom Metrix.Bar registries, check install/update status, refresh catalogs, and start confirmed installations.
- Add the **Search Inboxes** command for Metrix.Bar Plus users to copy email addresses or full webhook URLs, pause/resume deliveries, and read recent messages.
- Add Raycast AI tools (`@metrix-bar`) with instructions and evals to list dashboards, control panels or refresh/toggle state (with confirmation), and inspect Plus Inbox message summaries without exposing secrets.
- Improve error handling and detail-pane state consistency so switching selections never flashes stale content and unexpected internal errors stay hidden.

## [0.1.0] - 2026-11-25

- Search installed Metrix.Bar dashboards by title or instance ID.
- Open enabled dashboard panels or configure disabled dashboards.
- Create Quicklinks to open frequently used dashboards directly from Raycast search.
- Display dashboard icons and disabled states, with manual refresh using `⌘R`.
- Connect through the local API, with guidance for connection errors, authentication failures, and empty lists.
- Release under the [MIT License](https://github.com/agili-app/metrix-bar-raycast/blob/main/LICENSE).
