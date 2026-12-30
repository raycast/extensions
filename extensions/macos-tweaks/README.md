<div align="center">

<div>
    <img src="./assets/extension-icon.png" alt="macOS Tweaks" width="128" height="128" />
</div>

# macOS Tweaks

</div>

Discover and toggle hidden macOS settings without the Terminal. Browse a curated catalog of `defaults write` tweaks for Finder, Dock, Screenshots, Animations, Sound, and more.

## Commands

- **Browse Tweaks** — Browse all hidden settings by category, toggle them on/off, and see current values at a glance
- **My Tweaks** — View only your modified settings, reset individually or all at once, export as shell commands
- **Add Dock Spacer** — Add an empty tile to the Dock to split your apps into groups, small or regular, on either side of the divider
- **Tweaks Menu Bar** — Quick access from the menu bar with badge showing how many tweaks are active

## Widget

- **Modified Tweaks** — Your modified tweaks right in Root Search: click one to open it in My Tweaks, where you can switch it back or reset it to its default. Add it with Raycast's **Manage Widgets** command

![Modified Tweaks widget in Root Search](media/modified-tweaks-widget.png)

## Features

- 129 curated tweaks across 15 categories
- Filter by category or status (All / Modified / Default)
- One-click toggle for boolean settings
- Dropdown selection for enum settings (view style, screenshot format, minimize effect, etc.)
- Copy `defaults write` command to clipboard for any tweak
- Reset individual tweaks or all at once to system defaults
- Export all modified tweaks as a shell script
- Safety warnings for moderate-risk settings
- Automatic process restart (Finder, Dock, SystemUIServer) after applying changes
- Dock spacers: add them from the **Add Dock Spacer** command or the Dock section of Browse Tweaks, which also counts them and removes them all at once
- Quick toggle directly from the menu bar

## Categories

| Category                | Tweaks | Examples                                                                                                    |
| ----------------------- | -----: | ----------------------------------------------------------------------------------------------------------- |
| Finder                  |     21 | Hidden files, path bar, POSIX path in title, .DS_Store on network shares, allow quitting, drives on desktop |
| Dock                    |     17 | Autohide delay & speed, magnification + size, minimize effect, hide recents, static-only, dim hidden apps   |
| Menu Bar & UI           |     13 | Clock format, Control Center icons, menu bar in full screen, graphite appearance                            |
| Desktop & Spaces        |     12 | Hot corners and their modifier keys, auto-rearrange Spaces, reduce wallpaper tinting, switch Space          |
| Keyboard & Input        |     10 | Key repeat rate, press-and-hold, full keyboard access, auto-correct, smart quote styles                     |
| Windows & Stage Manager |      9 | Click wallpaper to show desktop, Stage Manager and its strip, hide desktop icons and widgets, tiled margins |
| Animations              |      8 | Window/Finder/Launchpad animations, Mission Control speed, Reduce Motion & Transparency                     |
| Safari                  |      8 | Full URL, Develop menu, internal Debug menu, restore session at launch, disable search suggestions          |
| Screenshots             |      8 | File format, save location, filename prefix, disable shadow, destination, show clicks in recordings         |
| Trackpad & Mouse        |      7 | Tap to click, three-finger drag, drag lock, two-finger right-click, trackpad & mouse tracking speed         |
| Security & Privacy      |      4 | Password delay after sleep, quarantine warning, limit ad tracking, personalized Apple ads                   |
| Miscellaneous           |      4 | Crash reporter, skip DMG verification, spring loading, save to disk                                         |
| Apps                    |      3 | TextEdit plain text, UTF-8, Activity Monitor all processes                                                  |
| Mail                    |      3 | Copy address only, disable inline attachments, disable send animation                                       |
| Sound                   |      2 | UI sound effects, volume change feedback beep                                                               |

## Author

Developed by [Undolog](https://www.raycast.com/Undolog).

## License

Distributed under the MIT License.
