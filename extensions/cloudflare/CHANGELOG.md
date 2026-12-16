# Cloudflare Changelog

## [Fix Zone Analytics] - {PR_MERGE_DATE}

- Fixed the Zone Traffic, Top Zones, and Cache Hit Ratio widgets, the View Zone Analytics command, and the Get Zone Analytics AI tool by moving from Cloudflare's discontinued Zone Analytics API to the GraphQL Analytics API.
- Fixed the Certificate Expiry widget reporting zones as expired because of unused backup certificates.
- Fixed widgets showing "Not signed in" after signing in when a request failed for another reason.

## [Widgets] - 2026-12-16

- Added a Zone Traffic widget charting requests, visitors, bandwidth, and threats for one zone or all zones combined over the last 24 hours, 7 days, or 30 days.
- Added a Recent Deployments widget with the latest deployment of each Pages project and Worker and its status, optionally limited to Pages or Workers.
- Added a Certificate Expiry widget showing the days until the SSL certificates of your zones expire, with the most urgent first, optionally limited to chosen zones.
- Added a Top Zones widget ranking your zones by requests, visitors, bandwidth, or threats over the last 24 hours.
- Added a Cache Hit Ratio widget showing the share of requests served from cache per zone.
- Added an Account Activity widget with the latest audit log entries, optionally limited to changes or failures.
- Update to Raycast API 2.16.2 for widget support.

## [DNS and Deployment Health Skill] - 2026-09-24

- Update to Raycast API 2.5.0 for public bundled-skill support.
- Added a skill for reviewing DNS configuration, certificate health, Pages build failures, and Worker deployments with supporting evidence and next steps.

## [OAuth Support] - 2026-09-05

- Added OAuth sign-in with secure token storage and automatic token refresh while preserving API tokens as an optional fallback.
- Added commands for searching and editing DNS records, viewing account audit logs, browsing recent Pages and Workers deployments, and purging cache directly.
- Added Pages deployment logs and Worker deployment/version history to the existing project and Worker views.
- Added a DNS Toolkit with DNSSEC management, heuristic health checks, BIND import/export, and confirmed bulk TTL, proxy, tag, copy, and delete operations.
- Added Quick Create DNS Record plus richer Pages deployment timelines and Worker version inspection/comparison.
- Added Raycast AI tools for zones, DNS search and health, deployments, confirmed record creation, and confirmed cache purging.
- Expanded Raycast AI with confirmed DNS updates/deletion and DNSSEC changes, plus Pages project, Worker version, member, and audit-log inspection.
- Added broader AI eval coverage for discovery, targeted and destructive operations, safe advisory behavior, and account-level workflows.
- Added read-only commands for zone traffic analytics, SSL certificate health, zone settings, and Worker routes.
- Added matching Raycast AI tools and evals for analytics, certificate expiry and validation, settings review, and route discovery.

## [Fix] - 2026-06-25

- Prevent View Pages from crashing when a Pages project has no latest deployment.

## [Improve View Workers Command] - 2026-05-25

- Improve `View Workers` command to show more fields in the detail view

## [Custom Cache Purge & Favorite Sites] - 2026-04-27

- Added support for purging cache by Hostname, Cache-Tag, and Prefix in addition to URL
- New "Purge By" dropdown in the cache purge form with contextual hints and input validation (up to 100 tags)
- Remembers the last selected purge type and the last entered values per type and per site, with a "Purge Last Saved Values" action (`⌘⇧R`) for quick repeat purges
- Purge history now tracks the purge type for each entry and lets you re-run previous purges
- Added the ability to mark sites (zones) as favorites; favorites appear in a dedicated section at the top of the sites list (`⌘F` to toggle)

## [View Workers Command] - 2026-01-24

- Added new "View Workers" command to list Cloudflare Workers across all accounts
- Workers list with configurable sorting (by modified date, created date, or name)
- Detail view showing worker metadata (usage model, placement mode, modules, assets, logpush)
- Actions to open on Cloudflare dashboard, copy worker name, and copy dashboard URL

## [Update] - 2025-11-06

- Toggled on windows support

## [DNS Record Enhancements] - 2025-06-03

- Add DNS Records:
  - A
  - AAAA
  - TXT
- Delete any DNS Record
- Improve error handling function so it shows the proper error message
- Modernize extension to use latest Raycast config

## [Cache Enhancements] - 2024-12-06

- `Action` to `openExtensionPreferences` on invalid token error
- `EmptyView` when no **Pages** or **Sites**
- `Cache` **DNS Records** through `useCachedPromise`
- `Cache` **Sites** through `useCachedPromise`
- `Cache` **Zone Details** through `useCachedPromise` & show more
- `Cache` **Members** through `useCachedPromise`
- `Cache` **Pages** through `useCachedPromise`
- Changed status icons to be `...Cirle` for consistency
- Added `metadata` images

## [Add copy actions] - 2024-02-28

- Added copy actions in View Pages and View Sites commands. Fixed shortcuts of some actions.

## [Update reserved shortcuts] - 2024-02-23

- Updated `View Sites > Purge Files from Cache by URL` shortcut
- Updated `View Pages > Open Page` shortcut

## [Add token generation link] - 2024-02-15

- Added link in README to streamline onboarding

## [Bug Fix] - 2023-12-21

- Fixed an issue where Pages without a source would break the View Pages command.

## [Change auth to API tokens] - 2022-08-22

- Change the authentication method to use API tokens instead of legacy API keys. This will require you to create and use a new token for this extension.

## [Pagination support for zones] - 2022-08-18

- Added pagination support for getting account zones

## [Add Purge Everything Command] - 2022-08-15

- Add purge everything command
- Add local site cache

## [Add Purge Cache command] - 2022-03-06

- Add purge cache functionality
- Fix showing every site for all accounts

## [Add Cloudflare] 2022-02-22

Initial version
