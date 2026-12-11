# Hacker News Changelog

## [Show Cached Stories When hnrss.org Is Down] - {PR_MERGE_DATE}

- Show the last loaded stories for a topic when loading from hnrss.org fails, instead of an empty list

## [Widgets] - 2026-12-13

- Add Latest Hacker News, Top Hacker News Root Search widgets.

## [Fix Front Page order] - 2026-11-30

- Front Page stories now match the order on news.ycombinator.com instead of being sorted newest-first

## [Routine Maintenance] - 2025-03-20

- Migrate to `@raycast/api@1.94.0`
- Use ESLint 9 flag config
- Bump all dependencies to the latest

## [🚀 Add Readwise Reader integration] - 2025-03-03

- Add ability to save articles to Readwise Reader
- Show visual indicator for previously saved articles

## [✨ AI Enhancements] - 2025-02-21

- Add AI tools

## [🐛 Fixes] - (2022-08-16)

- Use custom User Agent + cache responses for each topic for 5 minutes to avoid being rate limited

## [🎉 Added all of the RSS feeds] - (2022-03-21)

- Merge `Show HN` and `Front Page` commands into a single command + adds the following new [HNRSS](https://hnrss.github.io/) feeds:
  - Active
  - Ask HN
  - Best
  - Best Comments
  - Classic
  - Invited
  - Jobs
  - Launches
  - New Comments
  - Newest
  - Polls
  - Pool
  - Who Is Hiring
- Update dependencies

## [🔍 Added Show HN] - (2022-01-15)

- Add `Show HN` command

## [🐞 Fixed points and comments counter] - (2021-12-05)

- Fix points and comments counter

## [🎂 Added Hacker News] - (2021-10-11)

- Initial version
