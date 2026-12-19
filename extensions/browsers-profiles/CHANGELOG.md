# Raycast Browsers Profiles

## [Add Orion profiles] - {PR_MERGE_DATE}

- Added support for Kagi Orion profiles, which are listed from `~/Applications/Orion/Orion Profiles` and launched as their own apps. Add `Orion` to the "Browsers Filter" preference if you changed it ([#16255](https://github.com/raycast/extensions/issues/16255))

## [Fix browsers filter with spaces] - 2026-12-07

- Trim whitespace and ignore empty entries in the "Browsers Filter" preference, so values like `Chrome, Firefox` match every listed browser

## [Add Brave Origin browser support] - 2026-09-07

- Adding Brave Origin browser to supported browser list

## [Copy Deeplink] - 2026-08-11

- Copy a profile as deeplink (ref: [Issue #23606](https://github.com/raycast/extensions/issues/23606))
- Update `metadata` images

## [Add Vivaldi browser support] - 2026-03-27

- Adding Vivaldi browser to supported browser list

## [Add Arc browser support] - 2026-02-04

- Adding Arc browser to supported browser list

## [Fix crash when reading Chromium profiles] - 2026-01-16

- Fix ENOENT error when iterating over non-profile directories in browser data folder

## [Allow the user to filter out non-interesting profiles] - 2026-01-13

- Adding an option to let the users select only a subset of the available browsers
- Chromium: display meaningful profile names (ie. the ones used in the Browser UI)
- Migrate to the latest raycast framework

## [Fix Chromium invalid profile names] - 2025-11-27

- Read chromium profiles from `Local State` file to get their custom names

## [Add Helium browser support] - 2025-11-27

- Adding Helium browser to supported browser list

## [Add sorting on profile names] - 2025-02-03

- Adding a simple sort on the profile names

## [Show only installed Firefox editions] - 2025-01-12

- Instead of showing every possible Firefox editions, show only those that are
  installed

## [Fix Firefox] - 2025-01-07

- Fix extensions error when `profiles.ini` is missing from the Firefox folder

## [Developer Edition] - 2024-01-29

- Added Developer Editions of Chrome, Edge, and Firefox
- Updated and added missing icons

## [Added Firefox Nightly] - 2022-12-05

## [Initial Version] - 2022-06-11

- Initial release
