# SomaFM for Raycast

Browse and play [SomaFM](https://somafm.com) internet radio stations directly from Raycast.

> Note: "SomaFM" is the correct branding for this service. The Raycast linter may suggest "Somafm" but we're keeping the official branding.

## Features

### 🎯 Current Features (v1.0)

### 🚀 Quick Access

- **SomaFM Player widget**: Play a station from Root Search or see the current song and stop a background VLC stream.
- **SomaFM Favorites widget**: Use numbered shortcuts to play, switch or stop stations from Root Search.
- **Menu Bar Access**: Always-visible menu bar icon shows your favorite stations
  - Click the 🎵 icon in your menu bar
  - Play any favorite station with one click
  - Updates automatically when you add/remove favorites
- **Menu Bar Player**: While a station plays, the menu bar shows its name
  - Open the menu to see the current song and stop playback (⌘S)
  - Song info refreshes every minute
- **Stop Command**: Run "Stop SomaFM Playback", or give it a hotkey, to stop from anywhere
  - Stop works for stations playing in the background in VLC; IINA, Music.app and the browser have their own controls

### 🎵 Stream Playback

- **Smart Player Detection**: Automatically plays streams in your preferred media player
  - Supports IINA, VLC, and Music.app
  - Falls back to system default if no supported player is found
- **High-Quality Streams**: Uses MP3 format for best compatibility
- **Quick Feedback**: Shows loading status and confirms which player opened
- **One Station at a Time**: Playing a station stops the one already playing
  - VLC plays in the background with no window; stop it from the menu bar or the Stop command
- **Now Playing**: See what's currently playing on each station
  - Grid view shows current track in subtitle
  - List view shows with 🎵 icon
  - Auto-refreshes every 30 seconds

### 🎨 Beautiful Interface

- **Grid View**: Visual 3-column layout with station artwork
- **List View**: Compact view with listener counts
- **Toggle Views**: Switch between grid and list with `⌘+Shift+V`
- **Station Details**: See genre, current listeners, and descriptions

### ⭐ Favorites & History

- **Favorites**: Star your favorite stations for quick access
  - Favorites appear at the top of the list
  - Toggle with `⌘+.` or the star action
  - Persists between sessions
- **Recently Played**: Automatically tracks your last 5 played stations
  - Shows ALL recently played stations (including favorites)
  - Stations appear in both Recently Played AND their regular section
  - Clear history with the menu action when needed
  - Helps you quickly return to stations you just discovered

### 🔍 Smart Search

- Search by station name, genre, or description
- Prioritizes name matches for better results
- Real-time filtering as you type

### 📊 Organization & Sorting

- **Sort Options**:
  - Sort by Name (`⌘+1`) - A-Z or Z-A
  - Sort by Listeners (`⌘+2`) - Least to most or most to least
- **Genre Grouping**: Toggle genre groups with `⌘+G`
- **Station Sections**: Favorites → Recently Played → All Stations

### ⌨️ Keyboard Shortcuts

- `Enter` - Play selected station
- `1-9` - Quick play stations 1-9
- `⌘+.` - Toggle favorite
- `⌘+Shift+V` - Switch between grid/list view
- `⌘+1` - Sort by name
- `⌘+2` - Sort by listeners
- `⌘+G` - Group by genre
- `⌘+⌥+C` - Copy stream URL
- `⌘+R` - Refresh station list
- `⌘+Shift+S` - Stop playback

## Installation

1. Install [Raycast](https://www.raycast.com/) on macOS (2.16 or later for widgets) and Node.js 24 for development
2. Clone this repository
3. With Raycast open, run `npm install && npm run dev` to load the extension
4. Follow the widget setup steps below to add it to Root Search

## Recommended Media Players

For the best experience, install one of these media players:

- [IINA](https://iina.io/) - Modern media player for macOS (recommended)
- [VLC](https://www.videolan.org/vlc/) - Cross-platform media player

Without these, streams will open in Music.app or your default browser.

## Usage

### Root Search widgets

1. Run **Manage Widgets** in Raycast and add **SomaFM Player** and **SomaFM Favorites**. You can use either one on its own.
2. Click the card or press Return to play your last station. If you have no history, the card offers a favorite or opens **Browse All Stations**.
3. With the card selected, press `⌘K` to browse, switch to another favorite or recent station, or refresh.

When VLC is playing in the background, the card shows station artwork and the current song. Click it or press Return to stop. You can also open the station's song history from `⌘K`. The widget checks for updates every 30 seconds while visible and every minute while hidden.

**SomaFM Favorites** shows up to 12 stations in the order you starred them with `⌘.` in Browse. If you have no favorites, it shows recently played stations. Hover a station's icon for song details. With three or fewer stations, the song also appears beside the name.

- Press `↑` from the first search result, then use `←` or `→` to select Favorites.
- Press `⌘1` through `⌘9` to play a visible station, counting down each column. Select the red Stop icon or use the same shortcut again to stop background VLC.
- Use `⌘⇧↓` and `⌘⇧↑` to change pages. Numbering starts over on each page.
- From search results, `⌥⌘` plus a number counts across the entire widget row, including other widgets.

Both widgets use your Audio Player preference. IINA, Music.app and browser playback stay under those players' control.

### Browse & Play

1. Open Raycast (`⌘+Space` by default)
2. Type "soma" or "Browse SomaFM Stations"
3. Browse stations in the grid or search for specific genres/stations
4. Press `Enter` or use number keys `1-9` to play
5. Use `⌘+.` to favorite stations you love

### Menu Bar

1. Look for the 🎵 icon in your menu bar
2. Click to see all your favorite stations
3. Click any station to play immediately
4. The menu updates automatically when you add/remove favorites
5. While a station plays, its name shows in the menu bar; open the menu to see the song or stop it

## About SomaFM

SomaFM is a listener-supported, commercial-free internet radio station broadcasting from San Francisco. With over 30 unique channels of underground/alternative radio, SomaFM has been serving up electronic music, indie rock, and more since 2000.

Consider [supporting SomaFM](https://somafm.com/support/) if you enjoy their stations!

## Development

This extension is built with:

- [Raycast API](https://developers.raycast.com/)
- TypeScript
- React

### Project Structure

```
src/
├── browse-stations.tsx # Main browse command
├── menu-bar-player.tsx # Menu bar extension
├── widgets/            # Player and Favorites widgets
├── types/              # TypeScript interfaces
├── utils/              # API, player, and storage utilities
└── hooks/              # React hooks for state management
```

### To Contribute

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Run `npm run lint` to ensure code quality
5. Run `npm test` to ensure tests pass
6. Submit a pull request

## License

MIT - See LICENSE file for details

## Credits

- Station data and streams provided by [SomaFM](https://somafm.com)
- Extension icon and station artwork © SomaFM
- Built with ❤️ using [Raycast](https://www.raycast.com/)
