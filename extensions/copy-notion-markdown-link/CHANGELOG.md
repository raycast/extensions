# Copy Notion Markdown Link Changelog

## [Omit workspace name from link title] - {PR_MERGE_DATE}

- Exclude the trailing Notion workspace name from the copied Markdown link title by default.
- Add an Include Workspace Name preference to keep the workspace name in the link text.

## [Support notion.com domain] - 2026-06-15

- Fix URL validation to accept `notion.com`, as Notion migrated to the new domain.

## [Remove tracking query parameter] - 2026-04-23

- Remove `source=copy_link` tracking query parameter from copied Notion URLs to produce cleaner markdown links.

## [Initial Version] - 2025-11-04
