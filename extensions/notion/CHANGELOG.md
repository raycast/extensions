# Notion Changelog

## [Pinned and Recent Pages Widget] - {PR_MERGE_DATE}

- Add a **Pinned and Recent Pages** widget that shows your pinned and recently opened Notion pages in Root Search. Open a page in Notion, copy its link, or jump to Search Notion.
- Update to Raycast API 2.17.1 for widget support.

## [Fix Create Database Page Running Out of Memory] - 2026-12-03

- Fix `Create Database Page` being terminated for reaching the memory limit when the database has relations to large databases. Relation fields now list the 100 most recently edited pages of the related database instead of loading every page with all of its properties.

## [Page Mentions in AI Chat] - 2026-11-04

- Add a **Pages** mention search to find Notion pages by title and mention them in AI Chat. Without a query it lists your recently edited pages.
- Read the mentioned page when sending the message, including its properties and full content, so AI works with the latest version without searching first.
- Update to Raycast API 2.10.1.

## [Added new screenshots] - 2026-10-13

## [Fix Links, Search Results, and Connection Recovery] - 2026-09-25

- Fix Copy Formatted URL pasting only the title into plain-text apps. It now includes a Markdown link while preserving the rich-text link.
- Show complete page and database titles, including titles with mixed formatting, and prevent matching search results from being hidden by a second filter.
- Load remaining results in database lists and page pickers instead of stopping at the first batch.
- Add Refresh Results and Manage Notion Connection actions to search, including when no results are found.
- Add a Manage Notion Connection command to test access, reconnect after revocation, and find page-access settings. Invalid-token errors now offer a recovery action.
- Ignore blank integration secrets and trim whitespace from pasted secrets.
- Keep Add Text to Page open when adding content fails instead of reporting success.

## [Knowledge Capture Skill] - 2026-09-24

- Update to Raycast API 2.5.0 for public bundled-skill support.
- Add a skill for saving conversations, decisions, how-tos, and FAQs as database pages or additions to existing pages.
- Check related content, preserve source links and uncertainty, and report limits when a requested change is unavailable.

## [Fix Open in App for notion.com URLs and Windows deep links] - 2026-08-28

- Fix `Open in App` deep-link generation only matching `notion.so` URLs: since Notion's domain migration, page URLs are served from `notion.com` hosts (e.g. `app.notion.com`), so the `notion://` deep link was never built and the desktop app opened the last viewed page instead of the target ([#30540](https://github.com/raycast/extensions/issues/30540))
- Fix `Open in App` on Windows: `open(url, application)` launches the Notion app but drops the URL for `notion://` deep links, so the app opened the last viewed page. Deep links now go through the OS protocol handler without an explicit application; Add Note's "Open Page" toast action gets the same fix ([#30540](https://github.com/raycast/extensions/issues/30540))

## [Fix Create Database Page not saving properties] - 2026-08-23

- Fix `Create Database Page` creating the page but dropping the filled-in properties after Notion's database/data-source split: the page is now created against the data source (`data_source_id`) instead of the parent database container ([#30460](https://github.com/raycast/extensions/issues/30460))
- Fix property values being sent without their Notion type wrapper (e.g. `{ checkbox: true }`, `{ number: 42 }`, `{ select: { id } }`), which made the API silently ignore most of them
- Fix checkbox `false` and number `0` being dropped by the form-value falsy check

## [Add Note Command] - 2026-08-19

- Add a new `Add Note` command that appends a note to a page titled with the current date, nested inside a notes page (`NOTES` by default)
- Create the notes page and the daily page automatically when they don't exist yet
- Add preferences for the notes page name, the date format of the daily page, and the note style (bulleted list, to-do or paragraph)

## [Add Pin Pages Action] - 2026-05-19

- Add a new action to pin a page in the `Search Page` command

## [Add date divider to Quick Capture] - 2026-04-30

- Add an `Append with a date divider` checkbox to Notion Quick Capture so captured content can be prefixed with the current date ([#27345](https://github.com/raycast/extensions/pull/27345))

## [Fix database ID resolution for create/delete actions] - 2026-02-19

- Fix `Create Database Page` failing for some shared databases with "Failed to create page" / `object_not_found` style errors caused by mixed `database_id` and `data_source_id` usage ([#25393](https://github.com/raycast/extensions/issues/25393))
- Normalize ID handling so commands resolve and use the correct Notion identifier (`data_source_id` vs `database_id`) before API calls
- Fix `deleteDatabase` deleting the parent database by mistake; it now resolves and deletes the selected database/data source itself
- Fix `Create Database Page` quicklinks emitting React "state update on an unmounted component" warnings by moving side effects out of render and narrowing relation prefetching to visible properties only

## [Fix deep linking to Notion pages] - 2026-02-12

- Fix pages not opening to the correct page when using the Notion desktop app ([#23492](https://github.com/raycast/extensions/issues/23492))
- Use `notion://` deep link protocol with explicit app targeting for reliable page navigation on both macOS and Windows
- Fix "Open in Browser" action incorrectly passing the Notion app instead of the default browser
- Make Notion app detection case-insensitive and check macOS bundle identifier for robustness

## [Use Clipboard in Create + Update Shortcuts] - 2025-12-01

- New `Preference` allowing to use Clipboard for auto-filling **Name (Title)** or **Content** (ref: [Issue #23086](https://github.com/raycast/extensions/issues/23086))
- Update most `shortcut` to be cross-platform

## [Fix opening a page in the App on Windows] - 2025-08-27

- Fix opening a page in the App on Windows

## [Use Bookmark Block for Quick Capture As Bookmark] - 2025-08-13

- Refactor Quick Capture to create a bookmark block instead of a markdown link when "Capture As" is set to "bookmark"

## [Show page properties in page previews] - 2025-07-08

- Page previews now display page properties
- Added a checkbox to the extension preferences to control this behaviour, defaults to off.

## [✨ AI Enhancements] - 2025-02-21

## [Use pagination for fetching users list] - 2025-01-24

- User Notion pagination to fetch the list of Notion users. This allows fetching more than 100 users.

## [Refactor - No functional changes] - 2024-10-21

- Move code around and derives more types from `@notionhq/client` (2024-07-03)
- Standardize database and page property data formats (2024-10-21)

## [Quicklinks for Quick Capture Command] - 2024-08-20

- Add a new action to create a Quicklink within the Quick Capture command.

## [Seperate property managment for quicklinks] - 2024-04-22

- Manage database properties visibility and order seperatly in quicklinks.

## [Close Raycast after create new database page] - 2024-04-22

- Add settings to close Raycast after create a new database.

## [Support inline Markdown for text properties] - 2024-04-18

- Add a preference that enables the use of inline Markdown on text properties when creating a new database page.

## [Add Pagination] - 2024-04-17

- Add pagination to Search Page command

## [Add Text to Page command] - 2024-04-11

- Add command to append or prepend text to a page.

## [Change Properties order in Create Database Page] - 2024-03-22

- Add ability to change order of properties when creating a new database page
- Fix showing/hiding properties when creating a new database page

## [Improve authentication docs] - 2024-02-27

- Improve documentation on creating an internal integration
- Use OAuth utils

## [Properly allow date with time] - 2024-02-15

- Fix a bug that prevented creating pages with time

## [Open Notion page improvement] - 2024-01-02

- Add the ability to open Notion in the browser of your choice or in the Notion app.

## [Add alternate open action] - 2023-12-03

- Add an action that alternates with the primary open action. For example, if the primary action is set to open in Notion, the alternate action will open in the browser, and vice versa.

## [Fixes] - 2023-10-12

- Fix duplicated recent and searched pages sometimes showing
- Modify how recent pages are stored
- Fix last edited time showing as the current time
- Fix duped recent pages after page title changed
- Allow selecting just a date without a time
- Support quick edit status property
- Fix not being able to create a page with an empty select property

## [Deep links] - 2023-09-29

- New action to `Create Database Page` that copies a [deeplink](https://manual.raycast.com/deeplink) to open the command as configured.

## [Small enhancements] - 2023-09-22

- Add support for selecting options from Status properties

## [Fix bugs and add colors] - 2023-09-06

- Fix status property support in database list view, database kanban view, and create page view
- Fix action panel calling "Databases" as "Pages"
- Fix deleting databases
- Use notion-provided colors

## [Small fixes] - 2023-08-16

- Hide formula fields when creating database pages
- Fixes can't read property `plain_text` error
- Update screenshots

## [Big update] - 2023-07-25

This update introduces a new `Quick Capture` command. This lets you quickly save websites in Notion by using their URL or copying it onto your clipboard, then launching the command. You can choose to just save the URL, the entire webpage, or an AI-generated summary.

The page preview now includes a secondary action allowing you to see a metadata panel with page properties. Many properties are supported, including title, emails, numbers, checkboxes, statuses, and more! Speaking of properties, page properties in the list view now make use of Raycast components, improving their visual appearance. Tooltips have also been added to make it easier to identify the property you are viewing. Additionally, when searching Notion pages, you can now see the last author who edited the page.

Page list items have also gained some actions to enhance the extension's power. Now you can:

- Create quick links to your favorite pages
- Delete pages
- Copy a page's formatted URL (useful in chat apps such as Slack)
- Copy a page's title

This update modifies a key default setting. Initially, the main action for Notion pages was to preview them in Raycast. Now, the default is to open them in Notion. If you'd like to revert back to previewing pages in Raycast, you can do so via the ﻿Search Pages preference.

The extension has also been revamped under the hood to improve maintainability and ensure it stays up-to-date with the Raycast ecosystem.

## [Markdown parsing] - 2022-07-08

- Improve markdown parsing when create a page
- Add a dropdown to sort by "last edited at" or "last created at" when searching in a database

## [Bugfixes] - 2022-07-05

- Fixed `Create Database Page` to use client [timezone](https://developers.notion.com/changelog/time-zone-support) when supplying a date field.
- Fixed `Create Database Page` to pop navigation when using `Create and Open Page`.
- Clean up some type definitions.

## [OAuth] - 2022-05-10

- You can now logged in using OAuth instead of having to create your own integration
- Added an Action to append some content to an existing page
- The Search command now returns Databases as well. From there, you can navigate to a Database to list all its pages, search in it, have create custom views for each of them.

## [Improvement to the Create Database Page Command] - 2022-04-29

- Added an Action to open the Notion Page after creating it
- Added a TextArea to add some content to the page directly
