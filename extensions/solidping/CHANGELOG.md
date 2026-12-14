# SolidPing Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Search Checks: browse every check with its live status, filter by status, see the recent results. Works as a fallback command.
- Active Incidents: list open incidents, acknowledge, un-acknowledge and resolve them.
- Menu Bar Status: green when everything is up, orange when a check fails without an open incident, red with the number of open incidents. Refreshed every 30 seconds to 15 minutes. Can be based on the open incidents alone (orange when all are acknowledged, red when one is not).
- Create Check: create an HTTP, TCP, ping, DNS, SSL certificate or domain expiry check.
