# Changelog

## [Gauges and Widget] - {PR_MERGE_DATE}

- Added a Printer Supplies widget for Root Search. Widgets require Raycast 2.16 or later.
- Redesigned the Printer Status command as a single view with a plain-language status, supply gauges, page counts and device information.
- Added alerts reported by the printer, such as a paper jam, an open door or missing paper.

## [Add Xerox Status OIDs] - 2026-09-08

- Added support for waste toner bottle level monitoring
- Added printer uptime tracking
- Added general printer status monitoring (idle, printing, warmup, etc.)
- Added display message lines 1-4 support for console text reading
- Enhanced OID configuration with 7 new customizable OID preferences
- Improved printer status display with dedicated Status section

## [Xerox C325 Support] - 2026-04-28

- Adapted the printer status command for Xerox C325 printers.
- Added configurable OID preferences for page counts, toner supplies, device identity, and printer status.
- Switched toner-level fetching to dynamic supply-table discovery.
- Added an Ask Printer tool for Raycast AI queries.

## [Initial Version] - 2026-03-27

- Initial release.
