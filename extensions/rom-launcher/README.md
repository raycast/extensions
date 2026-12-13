# ROM Launcher

The ultimate retro gaming companion for Raycast. Browse your local ROM library, view rich metadata, track your play stats, and monitor your RetroAchievements progress without leaving your launcher.

## Features

- **Browse & Launch Games:** Search your local ROM collection, filter by gaming system, and launch games directly through your configured emulator.
- **Game Artwork & Metadata:** View cover artwork, release years, developers, publishers, genres, and IGDB ratings where available.
- **RetroAchievements Integration:** View achievement completion, game points, recent unlocks, earned badges, and hardcore achievement status for supported games and emulator cores.
- **Play Statistics:** Track play counts and last played dates. Sort your library alphabetically, by most played, or by last played.
- **Rich Game Details:** A structured, scrollable detail panel featuring achievements, play statistics, game information, and technical information.
- **Light & Dark Appearance:** Theme-aware cards, icons, text, progress indicators, and artwork placeholders.
- **Manage Libraries:** Add multiple ROM directories, assign gaming systems, and configure emulator cores.
- **File Management:** Reveal ROM files in Finder or Windows Explorer and copy their full paths.
- **Cross-Platform Support:** Platform-specific shortcuts and file handling for macOS and Windows.

## Setup

To use the full capabilities of the extension, especially the **RetroAchievements** integration, follow these steps:

## Setup

1. **Configure Emulator:** Install and configure your preferred emulator, such as RetroArch.
2. **Configure Extension Preferences:** Set your emulator paths and other available preferences.
3. **Show Game Details:** Enable or disable the game detail panel using the corresponding extension preference.
4. **Manage Libraries:** Open the Manage Libraries command, add your local ROM directories, and assign the appropriate gaming systems and emulator cores.

### RetroAchievements (Optional)

1. Create an account at [RetroAchievements](https://retroachievements.org/).
2. Obtain your Web API Key from your RetroAchievements account settings.
3. Open the ROM Launcher extension preferences in Raycast.
4. Enter your RetroAchievements Username and RetroAchievements API Key.
5. Ensure your selected emulator core supports RetroAchievements.

Achievement information is displayed when a supported game has a valid achievement set.

## Commands

| Command              | Description                                                            |
| :------------------- | :--------------------------------------------------------------------- |
| **Browse ROMs**      | Look up your local games, view metadata/achievements, and launch them. |
| **Manage Libraries** | Add, edit, or remove local ROM folders and assign emulator cores.      |

## Actions

### Global Actions

- **Enter** — Launch the selected game (Play Now).

### Browse ROMs

| Action                    | macOS       | Windows      |
| ------------------------- | ----------- | ------------ |
| Play Now                  | Enter       | Enter        |
| Show in Finder / Explorer | Cmd+E       | Ctrl+E       |
| View All Achievements     | Cmd+Shift+A | Ctrl+Shift+A |
| Manage Libraries          | Cmd+M       | Ctrl+M       |
| Copy Full Path            | Cmd+Shift+C | Ctrl+Shift+C |

### Achievements View

| Action                    | macOS       | Windows      |
| ------------------------- | ----------- | ------------ |
| View Achievement Details  | Enter       | Enter        |
| Open on RetroAchievements | Cmd+Shift+R | Ctrl+Shift+R |

### Manage Libraries

| Action          | macOS | Windows |
| --------------- | ----- | ------- |
| Edit Library    | Enter | Enter   |
| Add New Library | Cmd+N | Ctrl+N  |
| Remove Library  | Cmd+X | Ctrl+X  |

## Troubleshooting

- **Achievements not appearing?** Check your RetroAchievements username and Web API Key, internet connection, selected emulator core, and whether the game has a supported achievement set.
- **Cover artwork not appearing?** Ensure your ROM filenames follow recognized Libretro or No-Intro naming conventions. Some games may not have artwork available.
- **Cover Unavailable?** The artwork source may be temporarily inaccessible. Check your internet connection and try again later.
- **Missing game details?** Ensure Show Game Details is enabled in the extension preferences. Individual information fields are only displayed when data is available.
- **Missing or outdated games?** Open Manage Libraries and use Force Update Metadata to refresh your library.
- **Unable to locate a ROM file?** Check that the configured ROM directory and selected file still exist and are accessible.

## Support

If you find this extension useful, consider buying me a coffee.

<a href="https://buymeacoffee.com/glct26" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/default-orange.png" alt="Buy Me A Coffee" height="41" width="174"></a>
