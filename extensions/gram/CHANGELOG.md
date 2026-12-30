# Gram Changelog

## [Open in New Window & Upstream Updates] - {PR_MERGE_DATE}

- Add an "Open in New Window" preference to "Open in Gram" and "Search & Open Recent Projects". From [PR #31439](https://github.com/raycast/extensions/pull/31439)
- Update pin and remove shortcuts to use Raycast common defaults. From [PR #31439](https://github.com/raycast/extensions/pull/31439)
- Dismiss Raycast while launching a project and return to root search after launch succeeds. From [PR #31906](https://github.com/raycast/extensions/pull/31906)
- Fix "Open in Gram" failing to open Finder paths that contain spaces. From [PR #33535](https://github.com/raycast/extensions/pull/33535)
- Run an interactive login shell for Gram CLI launches so child processes load PATH entries from `~/.zshrc` or `~/.bashrc`. From [PR #30611](https://github.com/raycast/extensions/pull/30611)
- Remove non-SSH remote workspace support (such as WSL), which Gram does not support on macOS.

## [Fix Local Project Launch in Raycast v2] - 2026-08-16

- Open projects before closing Raycast so CLI launches complete reliably. From [PR #30174](https://github.com/raycast/extensions/pull/30174)
- Update Raycast SDK, utilities, and development dependencies.

## [Fix Nix aware `$PATH` lookup] - 2026-07-22

- Restore `$PATH` lookup for Nix-managed language tools by supplying `$USER` to the clean login shell. From [PR #29611](https://github.com/raycast/extensions/pull/29611)
- Update Raycast SDK and devDependencies

## [Fix Remote Project Launch] - 2026-07-01

- Fix an issue where remote projects fail to launch from the "Search Recent Projects" menu. From [PR #29088](https://github.com/raycast/extensions/pull/29088)

## [Fix Non-POSIX Shell Support] - 2026-06-05

- Fix projects silently failing to open when the user's default shell is non-POSIX (nushell, elvish, xonsh, pwsh, ...) by falling back to `/bin/zsh` for the `env -i ... -lc` invocation. Previously only fish was handled this way.
- Surface CLI launch failures via a toast in the single-folder open action so future regressions don't fail silently.
- From [PR #28027](https://github.com/raycast/extensions/pull/28027)

## [New Commands & Fixes] - 2026-06-04

### Added
- **'Manage Extensions' Command:** Allows users to search for, install, uninstall, update, or downgrade (to a user-selected version) extensions for Gram. Includes the ability to ignore updates to certain extensions.
- **'Background Updates' Command:** Grants users the choice to set up auto-updates for installed Gram extensions or to update them manually.

### Changed
- Renamed the **Open with Gram** command to **Open in Gram** and updated its subtitles to be more descriptive.
- Renamed the **Search Recent Projects** command to **Search & Open Recent Projects**.
- Updated applicable screenshots in the `metadata/` folder.

### Fixed
- Resolved a bug where opening a project via the recent projects menu required navigating to Raycast's main menu and back again for the "Open" badge and associated actions to appear in the UI.

## [Initial Version] - 2026-05-11
