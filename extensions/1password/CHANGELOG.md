# 1Password Changelog

## [Copy and Paste Credentials of Server Items] - {PR_MERGE_DATE}

- You can now copy and paste the username and password of Server items when using 1Password 8. Before, they only offered "Open in 1Password".

## [Faster Loading and Reliable Auto Renew] - 2026-12-20

### 💎 Improvements

- **My Passwords and My Vaults**: Loading state appears immediately and lists fill in as data arrives, instead of an empty "No items found" view
- **Windows**: Account lookup and the category dropdown no longer delay the item list; category templates load after your items
- **Generate Password**: Keeps a loading Form on screen during the sign-in check instead of opening an empty List first
- **Authentication Required**: Redesigned as a Detail view with the 1Password icon and centered layout
- **Item Actions**: Copy, Open, and Edit actions use Raycast's standard keyboard shortcuts, and "Open in 1Password" shows the 1Password icon
- **Auto Renew Authorization**: On Windows, renewal uses a single `op account get` call with a timeout and no longer blocks Raycast while waiting on a locked app or an unanswered prompt
- **Auto Renew Authorization**: Skips background renewal once the CLI session has already expired, so after a long lock or sleep the authorization prompt waits for your next command instead of appearing on its own

### 🐞 Fixes

- **Windows**: The sign-in check no longer blocks the first render, so commands no longer stay blank for several seconds before showing their loading state

## [Remember Password Generator Settings] - 2026-12-16

- Added a **Use as default** checkbox to **Generate Password**. When it is on, the length, numbers and symbols you choose are used the next time you open the command, like the 1Password app's password generator. It is off by default, so nothing changes unless you turn it on.

## [Reopen Raycast After Unlocking] - 2026-11-11

- Fixed Raycast staying closed on macOS after you answer 1Password's Touch ID or password prompt on launch. It now reopens on the command, so you don't have to open it again by hand.
- While it waits for you to sign in, the command shows a loading screen instead of "Authentication Required".

## [Added new screenshots] - 2026-10-13

## [Fix Repeated Re-Authentication] - 2026-08-14

- Fixed the "Authentication Required" screen appearing on macOS even though the 1Password desktop-app integration works. The `op account get` fallback added in the previous release only ran on Windows, so macOS still trusted `op whoami`, which reports "account is not signed in" without an `op signin` session.
- Because the same check gates **Auto Renew Authorization**, that command starts renewing on macOS for people who sign in through the desktop app. Its guard always failed for them before, so it never renewed anything.
- Failures while loading accounts or items now show the error with **Retry** and **Copy Error Details** instead of the "No items found" empty state.
- Authentication errors from the 1Password CLI keep their full output, including the steps the CLI suggests, instead of only the first line.
- Documented the desktop app integration, the available commands and preferences, and how to enable Auto Renew Authorization in the README.

## [Windows Desktop-App Integration Fixes] - 2026-08-13

- Fixed constant "cannot connect to 1Password app" failures on Windows. The 1Password app briefly has no CLI pipe listener right after a previous `op` process disconnects; back-to-back `op` invocations are now serialized and connection failures are retried instead of surfacing immediately.
- Fixed the "Authentication Required" screen appearing on Windows even though the 1Password desktop-app integration works. `op whoami` reports "account is not signed in" without an `op signin` session, so the sign-in check and account resolution now fall back to `op account get`, which uses the app's delegated sessions.
- Item actions (copy/paste credentials, share, open in browser, password generation) now run through the same guarded execution path instead of spawning `op` directly, so they benefit from the same connection-failure handling.

## [Bug Fix] - 2026-06-15

- Reduce memory usage when loading large item lists by avoiding the full item payload until it is needed. Opt in via **Reduce item list memory usage** in extension preferences.
- When enabled, the item list uses the summary payload, so username/email subtitles and username/email search are unavailable until full item details are fetched by an action.
- When enabled, the list renders the first 200 matching items to avoid Raycast worker memory limits on very large vaults.

## [Enhancements] - 2026-04-16

- Improved search: queries now match across all item fields (title, username/email, URLs, vault name). For example, searching "m@ goo" now finds a Google login with email "m@example.com".

## [Added Windows Support] - 2026-04-06

- Added Windows platform support
- Added Windows-compatible 1Password CLI path detection
- Updated keyboard shortcuts for cross-platform compatibility
- Updated setup guide for Windows (Windows Hello instead of Touch ID)

## [Chore] - 2025-11-15

- Add stricter, opinionated eslint rules for clarity

## [Chore] - 2025-10-14

- Adopt the latest available extension template
- Fix lints

## [Enhancements] - 2025-10-01

- Added Paste actions for Login items: Paste Username, Paste Password, Paste One-time Password.
- Paste actions now show the app's icon and name (e.g., "Paste Password to Safari").
- Preferences updated to allow selecting Paste actions as Primary/Secondary actions.

## [Enhancements] - 2025-08-25

- Fixed "Enter Vault" misleading icon

## [Moved contributor] - 2025-02-24

## [Moved contributor] - 2025-02-03

## [Enhancements] - 2025-02-12

- Give a guid page when the user not install 1Password CLI

## [Maintenance] - 2025-01-19

- Remove unused Bun lockfile
- Fix types
- Bump all dependencies to the latest

## [Chore] - 2025-01-09

- Moved contributor to past contributors
- Bump all dependencies to the latest

## [Chore] - 2024-12-02

- Add readme & FAQ
- Bump all dependencies to the latest
- Resolve all linting errors
- Resolve all vulnerabilities through `npm audit fix`

## [Enhancements] - 2024-10-16

- Feat: allow filtering by additional information

## [Enhancements] - 2024-08-13

- Fix: multilingual OTP name can't be read
- Feat: support generate random password

## [Fix] - 2024-08-05

- Add support for showing missing 1Password CLI error
- Adjust toast message
- Fix markdown format

## [Fix] - 2024-05-23

- Fixes the infinite loading when trying to switch accounts.

## [Fix] - 2024-05-21

- Fixes account_uuid is undefined

## [Fix] - 2024-05-21

- Fixes account selection

## [Enhancements] - 2024-05-10

- Fixes double auth prompts.
- Adds "My Vaults" command.
- Adds "Switch Account" action.
- Improves error handling.
- Modifies Auto Renewal to be disabled by default.
- Improves Auto Renewal to start renewing only after a manual sign-in.

## [Moved contributor] - 2024-05-03

## [Enhancements] - 2024-04-08

- Adds Optimistic Updates for items and account.
- Adds auto renewal of Authorization.
- Improves performance by removing some unnecessary re-renders.
- Updates settings screenshot on the guide.
- Adds HUD messages to when actions are performed. ex: 'Copied password to clipboard'.
- Raycast window now always closes itself after copying successfully any field from an Item.
- Fixes issues where 1password-cli is not found when installed via homebrew.

## [Bug fixes] - 2024-02-04

- Fix the problem of synchronization with the 1password client in v8 verison

## [Enhancements] - 2023-12-05

- Adds Copy one-time password action.

## [Concealed copy of the password] - 2023-10-02

- Copying a password will be faster while avoiding being recorded in the Clipboard History.

## [Raycast window closes after copying (opt-out option)] - 2023-06-06

- NEW: Raycast window now closes itself after copying a username or password (you can turn this off in settings)

## [Bug fixes] - 2023-04-03

- Fixed newline in clipboard copied values

## [Configurable primary/secondary actions] - 2023-03-22

- Added configuration to customize the primary and secondary actions on Login
  items (1Password v8 only)

## [Fixes and Enhancements] - 2023-02-10

- Increased maxBuffer since it caused problems if you had more than 2k items in the vault
- Moved Reset Cache to command instead, so regular users is not confused about it
- Updated Empty views

## [CLI support] - 2023-02-06

This new version of the 1Password extension contains the following changes.

### 1Password 8

- Filter by categories
- opbookmark is removed
- Copying of item fields
- Create new items (TBD)

### 1Password 7

- Better caching
- Beautiful icons instead of emojis
- Cleaner code

## [Support for 1Password 8] - 2022-05-03

- Added support for 1Password 8
- Added a preference to specify which app version the extension interacts with. By default, it automatically detects the installed one.

## [Bug fixes] - 2022-03-15

- Fixed an issue when items failed to open ([#1102](https://github.com/raycast/extensions/issues/1102))

## [Implement Categories in 1Password extension] - 2021-11-22

- Implement Categories in 1Password extension
- Resolve unique key error with 1Password categories

## [Add 1Password 7 Extension] - 2021-10-25

Added 1Password 7 extension
