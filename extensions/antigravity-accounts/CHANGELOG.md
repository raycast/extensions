# Antigravity Accounts Changelog

## [Security, Reliability & Sign-in Improvements] - {PR_MERGE_DATE}

- Verify cached `agy-auth` binary checksums, use absolute `curl` paths with HTTPS-only redirects, and pass proxy settings via environment variables instead of CLI arguments.
- Refresh proxy configuration without restarting Raycast and preserve `socks5://` proxy schemes.
- Keep active OAuth sign-in sessions alive on paste validation errors, drain full process output on `close`, add a 60-second verification timeout and cancel action, and fix `humanReset` 24-hour rounding.
- Reject invalid `agyAuthPath` preferences cleanly, guard CLI arguments against leading hyphens, and remove unused cache/debug disk writes.

## [Initial Version] - 2026-12-20

- Switch Antigravity accounts from Raycast.
- Show 5-hour and 7-day quota with reset countdowns.
- Add the current account, or sign in a new one with an in-Raycast Google OAuth flow.
- Quota detail view with per-group progress bars.
