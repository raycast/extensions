# Teleport Changelog

## [Database Clients] - {PR_MERGE_DATE}

- Add a "Database Client" preference, below "Terminal", to open databases in TablePlus (default), DBeaver, or Terminal (starts the `tsh proxy db` tunnel in the configured terminal for any other client)
- Only open the database client once its own tunnel listens, so a tunnel started at the same time for another database can never be used instead
- DBeaver opens a temporary connection through the Teleport tunnel and a SQL console; supported protocols are PostgreSQL, CockroachDB, MySQL and SQL Server (others can use Terminal mode)
- Label the "Window Behavior" preference as TablePlus only (DBeaver and Terminal ignore it)
- Update to Raycast API 2, ESLint 9 and Prettier 3

## [Window Behavior and Environment Colors] - 2026-07-30

- Add a "Window Behavior" preference to open database connections in a tab of the current window instead of a new window; opening in a new window stays the default
- Add a "Setup Environment" action to tag a database with one of TablePlus's environments (Local, Testing, Development, Staging, Production); the tag drives the connection's `environment` and status-bar color instead of the previously hard-coded Production, and each environment's color is configurable in preferences. Untagged connections open with no environment tag and a red status bar by default

## [Fix Login] - 2026-07-21

- Force OTP MFA mode so login works on clusters that prefer WebAuthn
- Wait for the real password and OTP prompts instead of sending them blindly
- Detect failures via the tsh exit code and surface the error message (no more false "Logged in !")
- Raise the login timeout to 60 seconds

## [New Actions] - 2023-11-08

- Add favorite actions
- Add copy to clipboard actions
- Add default database action to database list
- Visual improvements, icons and colors

## [New Commands] - 2023-11-05

- Add support for interacting with Kubernetes clusters

## [New Commands] - 2023-11-03

- Add support for searching applications
- Renamed commands

## [Initial Version] - 2023-10-25
