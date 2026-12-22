# KeePassXC Extension Changelog

## [2.0.1] - {PR_MERGE_DATE}

### Changed

- Clearer and more consistent README.

## [2.0.0] - 2026-12-22

### Added

- Multiple databases are supported (#20431). Add, edit or remove them with the new `Manage Databases` command (passwords are only asked in Search). Search shows the entries of every unlocked database, filterable by database from the dropdown, and unlocks the locked ones from a single form.
- Quick Unlock (macOS only for now) reopens the databases locked after inactivity with Touch ID instead of their passwords (#20429). On by default, it can be turned off in the extension preferences.
- `Immediately` option for the database locking after inactivity, to lock the databases each time Search opens.
- Create entries from Search with `Create Entry` (`⌘N`) (#32353). Choose their group or create one, and generate their password with KeePassXC's generator (length and characters configurable). `Create Entry and Copy Password` (`⇧⌘↵`) also copies it.

### Changed

- The database is no longer set in the extension preferences: add it once with `Manage Databases` (or from `Search`). Its pinned entries are kept.
- Entries are read from the XML export of the database instead of the CSV one. The recycle bin is detected from the database instead of its group name, and groups named "Deprecated" are no longer hidden.

### Fixed

- Entries of groups whose search is disabled in KeePassXC no longer show up (#20189).
- Values with leading or trailing spaces (e.g. passwords) are no longer trimmed.
- References to fields of other entries (e.g. `{REF:P@I:…}`) are resolved (#17560).
- Placeholders are resolved in the list, the search and the `Open URL` action too.
- Databases can be unlocked when KeePassXC is in another language than English, and its errors (e.g. invalid credentials) are recognized in every language.
- Pasting no longer crashes the extension when Raycast can't paste (#35513). An error is shown instead, with an action opening the Accessibility settings when Raycast lacks the permission.

## [1.12.0] - 2026-10-30

### Added

- Support for the KeePassXC search syntax to restrict the search to a field: `user:` (`u:`), `title:` (`t:`), `url:` and `group:` (`g:`), with `-` or `!` to exclude, `+` for an exact match, `*` for a regular expression, `*` and `?` wildcards, `|` for OR, and quotes for values with spaces (e.g. `g:"Shared Drive"`).
- Icon on the "Unlock" action when unlocking the database.

### Changed

- Search now applies to all fields (title, username, URL and folder) instead of the title only. Each word of the search must match one of them, in any order (e.g. "gh admin").

### Fixed

- Entries missing from the results, or listed after unrelated ones, when the search matched the middle or the end of a long title (e.g. "Forti" for "Client ACME - Firewall Fortigate").
- Abbreviations (e.g. "gh" for GitHub) no longer matching since 1.11.0. Typos are still tolerated (e.g. "guthub").

## [1.11.0] - 2026-10-23

### Added

- Fuzzy search on entry titles.
- Filter entries by username with `u:<name>` anywhere in the search bar.
- Show or hide the password when unlocking the database.

### Changed

- Favicons are displayed by default.

### Fixed

- Error about locale "C" not being UTF-8 when running `keepassxc-cli`.

## [1.10.0] - 2026-03-30

### Added

- Support for passwordless vaults (#26714).

## [1.9.0] - 2026-02-11

### Added

- Pin entries (#24543).
- Copy and paste URL.

### Fixed

- Race condition when using the inactivity timer.

## [1.8.0] - 2025-10-27

### Added

- Support for KeePassXC placeholders in copy and paste actions.

## [1.7.1] - 2025-10-14

### Fixed

- Find KeePassXC app location using Raycast API for macOS (#22043).

## [1.7.0] - 2025-09-29

### Added

- Support for Windows (#21352).

### Removed

- App picker `KeePassXC App` in the extension preferences.

## [1.6.0] - 2025-04-07

### Added

- Optional favicon support for the user interface.
- New image with favicons.

### Fixed

- Better descriptions for the preferences.

## [1.5.6] - 2025-03-12

### Fixed

- Use a `raw.githubusercontent.com` link for the KeePassXC image in the README.

## [1.5.5] - 2025-03-12

### Changed

- Use a global info message about security when the database is locked.
- Update screenshot about the database being locked.
- Use more explicit error messages when unable to execute the `keepassxc-cli` command.

### Fixed

- Use a blob link for the KeePassXC image in the README.

### Removed

- The test guide.

## [1.5.4] - 2025-02-10

### Fixed

- Use OTPAuth to retrieve TOTP codes since `keepassxc-cli show` can't retrieve details from entries with the same name.

## [1.5.3] - 2025-01-28

### Fixed

- Stop animated toast when unlocking the database if a wrong password is given.

## [1.5.2] - 2025-01-24

### Fixed

- Display the correct tooltip on the URL icon.

## [1.5.1] - 2025-01-20

### Fixed

- Improve error handling when no correct KeePassXC App is given in preferences.

## [1.5.0] - 2025-01-12

### Added

- A timer to lock the database after a user specified time of inactivity (#9600, #10634, #11107).
- Indicators (TOTP, password and URL) and usernames while searching entries (#10709).
- A folder filter on the search bar when folders exist in the database.

### Changed

- Use the official KeePassXC.app icon as the extension icon.
- Use `keepassxc-cli export` to retrieve entries and most other data from the database instead of relying heavily `keepassxc-cli show`.

### Removed

- The password and the key file fields from the extension preference.

## [1.4.1] - 2023-10-23

### Fixed

- Fix a logic bug.

## [1.4.0] - 2023-10-21

### Added

- `Open URL` action.

### Changed

- Use LocalStorage to cache entries and load entries from cache to improve load speed.

## [1.3.0] - 2023-10-03

### Added

- `Paste TOTP` action.
- Use the build in `Clipboard.Copy`'s concealed type.

### Changed

- Respect the KeePassXC shortcut logic as much as possible since `⌘ P` isn't an available custom shortcut anymore for extensions.

### Fixed

- `Copy Password` when the password contains a backslash.

## [1.2.1] - 2023-06-20

### Fixed

- Fix a logic bug.

## [1.2.0] - 2023-05-23

### Added

- `Paste Username` action.

### Changed

- Improve the shortcut logic (e.g. `⌘ U` for copy the username instead of `⌘ B`).
- Use more explicit action names (e.g. `Paste Password` instead of `Paste`).

## [1.1.0] - 2022-09-27

### Added

- Hide passwords and TOTPs from clipboard managers.

## [1.0.0] - 2022-07-27

### Added

- Initial release.
