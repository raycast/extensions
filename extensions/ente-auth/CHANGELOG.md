# Ente Auth Changelog

## [Fix Web Crypto polyfill on startup] - {PR_MERGE_DATE}

- Ensured `globalThis.crypto.getRandomValues` is polyfilled from `node:crypto` before `libsodium-wrappers-sumo` initializes, fixing startup crashes in **Get TOTP** and **Sign in to Ente** ([#35229](https://github.com/raycast/extensions/issues/35229)).

## [Cloud sign-in and automatic sync] - 2026-12-15

- Added Ente password sign-in without CLI exports.
- Added support for custom API servers.
- Supports accounts with email verification and TOTP enabled.
- Added sync on Get TOTP launch, Sync Now, an encrypted offline cache, and Sign Out.
- Kept import mode and added confirmed removal of old imported entries.
- Applied each entry's algorithm, digit count, and period to current codes, next codes, and countdowns.
- Load service icons for entries added or changed during sync.

## [Restore support for Ente CLI before 0.4] - 2026-11-25

- Detect the installed Ente CLI version and use the original `account list` / `export` flow for CLI versions below 0.4, and the newer `auth export` flow for 0.4 and above
- Fixed "Ente binary not found" on CLI versions below 0.4, which have no `--version` flag

## [Support Ente CLI 0.4+] - 2026-11-17

- Fixed the "Ente binary not found" error by checking the CLI with `--version` instead of the removed `version` command
- Fixed import and export by reading the auth account from `ente account list --json` and exporting with `ente auth export --plaintext`

## [Respect TOTP account settings] - 2026-11-04

- Generate codes using each imported account's algorithm, digit count, and period
- Use the configured period for next-code generation and countdown progress

## [Fix import with null OTP parameters] - 2026-07-09

- Fixed imports skipping Ente Auth export entries with `algorithm=null`, `digits=null`, or `period=null` by using standard TOTP defaults

## [Service Icons] - 2026-06-22

- Added service icons sourced from the Ente custom-icon registry with a Simple Icons fallback, cached locally and matched by service name
- Added a "Refresh Icons" action to re-download icons on demand
- Allowed the Ente CLI Path preference to point at a directory (e.g. `/opt/homebrew/bin`) and resolve the binary automatically

## [Upgrade Raycast deps] - 2026-05-19

- Upgrade @raycast/api and @raycast/utils to make the extension more compatible with Raycast v2.

## [Fixed Ente Auth import] - 2026-05-10

- Fixed parsing of Ente exports with bare issuer parameters
- Handled secrets containing whitespace, dashes, or plus signs
- Improved error logging for import failures

## [Fix spaces in export path] - 2026-03-09

- Fixed issue with spaces in export path causing export to fail

## [Fix import edge cases] - 2026-03-05

- Fixed cases when ente auth added dashes and plus signs into secret (so far it wasn't parsing correctly)
- Fixed hiding ente auth entries that were trashed

## [Fix import deleting export file] - 2026-02-01

- Fixed import command deleting the export file before re-exporting, causing ENOENT if export fails
- Added missing return in export command error handling

## [Handle double-encoded TOTP + Maintenance] - 2025-12-02

- Handle double-encoded TOTP
- Change the "Copy Next" `shortcut` to be cross-platform
- Remove unnecessary deps
- Mention default values the extension uses for reference

## [Windows Support] - 2025-08-25

- Added windows support

## [Bug fix] - 2025-07-11

- removed flickering "no secrets found" message when opening the extension
- slightly updated "no secrets found" message

## [Bug fix] - 2025-05-12

- fix variable for assigning user preferred values
- removed overwrite options as that is done by default now

## [Enhancements & Fixes] - 2025-05-08

- Import command now performs all necessary setup actions automatically
- Added a new "overwrite preference" action for finer control over import behavior
- Introduced dynamic icon support for improved visual feedback
- Set unused tasks to be disabled by default
- Improved path resolution using preferences
- Renamed primary action variable for clarity
- Refactored command and function naming for consistency
- Corrected `stripServiceName` logic to handle edge cases
- Restructured imports and added logging when folders already exist

## [Bug fix] - 2024-11-14

- Allow path to be resolved during runtime (e.g ~/Desktop/Ente)

## [Update Readme] - 2024-11-14

- Fix a typo in the readme

## [Bug fix] - 2024-11-13

- Added PR-15036 changes contributed by albarin

## [New Additions] - 2024-11-13

- Add the ability to change preferred actions; e.g. (paste or copy on enter)

## [Bug fix] - 2024-08-28

- Fix error in `Get TOPT` command when secrets are empty

## [Initial Version] - 2024-08-28
