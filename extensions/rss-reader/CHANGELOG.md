# RSS Reader Changelog

## [Latest Articles Widget] - {PR_MERGE_DATE}

- Open recent articles from subscribed feeds in the Latest Articles widget in Root Search

## [Non-Standard Publish Dates] - 2026-11-13

- Read publish dates that feeds nest in non-standard elements, such as Mikan Project's torrent element
- Set a time zone per feed for dates that don't include one

## [Read State Fixes] - 2026-10-20

- Keep read state for stories from Atom feeds and feeds without GUIDs
- Match read state between the stories list and AI tools
- Update the read indicator as soon as a story is opened

## [Preference] - 2026-09-18

- Added "Show Subtitle" Preference for hiding subtitle on stories

## [Duplicate Subscriptions] - 2026-04-13

- Duplicate feed subscriptions to quickly create variations with different URLs

## [Add Cache] - 2026-03-26

- Prefill Add Subscription with the active browser tab URL when the Raycast Browser Extension is available
- Add 15 minutes cache for Read All Stories command selection

## [AI Tool Support] - 2025-10-09

- Add AI tool support for interacting with RSS feeds via Raycast AI
- Add tools: get-feeds, get-stories, add-feed, remove-feed, rename-feed, mark-as-read
- Add confirmation dialog for removing feeds

## [Fix Feeds Not Moving] - 2025-04-02

- Fixed moving feed up or down (ref: [Issue #18308](https://github.com/raycast/extensions/issues/18308))

## [Stories Remember 'Last Read'] - 2025-02-10

- Filter Stories by their read status (read or unread) (ref: [Issue #16546](https://github.com/raycast/extensions/issues/16546))
- Stories show an `Icon` to represent their read status
- Add README.md

## [Rename Subscriptions] - 2025-01-12

- Rename Feeds (you can restore the Original Title using the same `Form`) [ref: [#16290](https://github.com/raycast/extensions/issues/16290)]
- Make Remove Action `Destructive`

## [Add Favicons and Detail View] - 2022-09-16

- Add favicons and subtitles to the story list view
- Switch to story list view when adding a new feed
- Add feed title as story subtitle in the story list view
- add confirmation when deleting a feed
- Add detail view to read story from raycast
- add dropdown to select feed in the story list
- add confirmation alert when running a destructive action

## [Update] - 2022-09-08

- Updated Raycast API to 1.39.0
- Fixed typo in searchBarPlaceholder
- Added metadata
- Fixed empty state flicker
