# Spotify Player Changelog

## [Spotify Player Widget Works Without the App] - {PR_MERGE_DATE}

- The **Spotify Player** widget reads playback through the Spotify Web API. It shows what's playing on any of your devices, even when the Spotify app on your Mac is closed, and it works on Windows.
- With Spotify Premium, the widget's playback controls go through the Web API. On a free account, they go through the Spotify app on this computer instead, when it's installed. On Windows, skipping 15 seconds needs Premium.
- The widget can skip forward or back 15 seconds, like or unlike the current song, copy its Spotify URL, and open Now Playing.
- A heart after the song title shows whether you've liked it. Turn off the widget's **Show Like Status** setting to hide it.
- When you're signed out, the widget says so and offers a Sign in action. When it can't reach Spotify, it shows the error and offers Refresh.
- Moving to the next or previous song now uses ⌥→ and ⌥← (Alt on Windows), instead of ⌘→ and ⌘← (Ctrl on Windows).
- Open Now Playing replaces the Open Spotify action.
- Songs without Spotify artwork, such as local files, show a placeholder. The widget no longer looks up their artwork in the iTunes catalog.
- While the card is on screen, the widget checks Spotify every 10 seconds instead of every 2, so a change made elsewhere can take up to 10 seconds to show. While Raycast is hidden, it refreshes every 5 minutes instead of every minute.
- Liking or unliking a song no longer shows the old heart for up to 30 seconds when a check of it was already under way.
- **Skip 15 Seconds**, **Back 15 Seconds** and the menu bar's 15-second skips count from where playback is now, instead of from a position read earlier. When a skip fails, the commands show the actual error instead of "Nothing is currently playing".

## [Fix Widget Flicker] - 2026-12-16

- Keep “Nothing playing” visible during quick playback checks when Spotify is closed (#35062).

## [Now Playing Playlist Status & Cache] - 2026-12-13

- Cache track-in-playlist membership in memory by playlist `snapshot_id` so revisiting Now Playing avoids re-scanning unchanged playlists
- Show `Loading…` while checking playlist membership and `None` when the current track is not in any owned playlist in Now Playing
- Refresh Now Playing playlist membership automatically after adding or removing the track in `Add to Playlist` (#34634)

## [Play From the Queue Without Losing It] - 2026-12-11

- Playing a song from **Queue** skips forward to it, as the Spotify app does, instead of replacing the queue with that one song. The songs after it and the playlist or album you were in keep playing. Spotify's API has no way to jump to a queue position, so the skips are sent together, and a jump that stops before or goes past the song says so.
- Pressing Play on another song while a jump is still running shows "Still skipping ahead..." and doesn't skip, so two jumps can't add up and go too far.
- **Queue** shows what's playing in a **Now Playing** section above **Next Up**, with animated bars while it plays and still bars while it's paused. Its main action is Pause, or Play when paused, which resumes the same song and keeps the queue.
- The Now Playing row stays in sync when you pause, resume or change songs in another app or device. Pausing or resuming when Spotify is already in that state no longer fails with "Restriction violated".
- After a jump or a reload, the selection stays on the song it was on and scrolls to it as the queue moves up.

## [Spotify Player Widget] - 2026-12-10

- Add a **Spotify Player** widget that shows the current track with its artwork, and lets you play, pause and change tracks without leaving Raycast. It reads playback from the Spotify app, so it works on macOS only.

## [Fix Sign-Outs, Menu Bar and Windows Playback] - 2026-12-08

- Stay signed in when two commands refresh the Spotify session at the same time, for example the menu bar in the background and the command you opened, or when Spotify is briefly unavailable or rate limits the refresh. A session Spotify revoked still asks you to sign in again (#9988, #23517, #23731, #24265).
- The menu bar shows what's playing from Spotify's API when Raycast can't find the Spotify app, for example when it's installed on an external drive, instead of always showing "Nothing is playing right now" (#16493, #7688).
- On Windows, playing a playlist, album or other item when Spotify is closed or hasn't played anything yet starts playback instead of only opening it in Spotify (#23339).
- Failing to play shows the actual error instead of "missing expected parameter key: modifiers" (#22907, #23523, #24062, #24165, #24332).
- Generate Playlist falls back to your default AI model when Raycast doesn't support the playlist model on your platform (#23022, #23714, #24646).

## [Synced Lyrics in Find Lyrics] - 2026-12-01

- Added real-time synced lyrics support to **Find Lyrics** using LRCLIB timestamps with local playback progress extrapolation and automatic track-change updates.
- Selecting a lyric line and pressing Return (**Seek to …**) seeks Spotify playback to that timestamp (moving selection pauses auto-follow until you seek or resume), with play/pause, next/previous, auto-follow toggle, and plain-lyrics view switching actions.
- Added uncached playback lookup for accurate progress sync and rounded seek timestamps to integer milliseconds.

## [Show the Active Device Reliably] - 2026-11-20

- The device list is no longer cached for 30 seconds. Select Device, and Connect Device in Now Playing and the menu bar, ask Spotify which device is active each time they load, and show the last list until it answers. The menu bar keeps loading until the answer arrives, so it shows it.
- Play no longer picks its device from a list up to 30 seconds old, which could move playback back to a device it had left. Play pressed while a device is still connecting waits for it. Playing songs when Spotify isn't open yet finds its device on the next try once it starts.
- Connecting a device shows it as active at once, and the next time that list opens. A list that doesn't have the device, or failed to load, loads again. Connecting several in quick succession ends on the one chosen last, and a refresh still loading when the device connects asks Spotify again, instead of showing an answer from before.
- Connect Device in the menu bar shows the error when connecting fails, instead of "Connected".

## [Faster Play] - 2026-11-20

- Play starts sooner when Spotify is already active on a device, because it no longer looks up your devices and installed apps first.

## [Fix Duplicate Recent Searches] - 2026-11-20

- Searching for something already in Recent Searches moves it to the top instead of adding it again. Searches that differ only in letter case or surrounding spaces count as the same.
- Only the query you stop typing on is saved, and saving no longer brings back a search you removed in the meantime.

## [Fix Now Playing Play/Pause] - 2026-11-19

- Play/Pause in Now Playing switches as soon as it's pressed, so pressing it again works instead of doing nothing. Quick presses reach Spotify in the order you made them. If playback was already in that state, for example after a change on another device, the button just updates.
- Play, Pause, Next, Previous and Start Radio now clear the cached playback state, so Now Playing no longer shows the previous state or song for up to 10 seconds afterwards.
- Refresh in Now Playing fetches the current playback instead of reusing the cached state.

## [Added new screenshots] - 2026-10-13

## [Reduce Library and Playlist Memory Usage] - 2026-09-26

- Verify the playlist is unchanged before reusing a completed check, and refresh the action if another app changed song membership.
- Remove the unused playlist cache setting and clarify that the duplicate-check preference controls Quicklinks.
- Load playlist actions when opened instead of scanning playlists while browsing songs, search results, or albums.
- Check playlist membership one page at a time, including songs beyond the first 1,000, and cancel checks when the selection changes.
- Keep playlist actions usable during failed or pending checks and allow retrying failed quicklinks.
- Include later-page playlists in Your Library and share playlist loading without repeatedly copying or caching the catalog.

## [Fix Support Next And Previous Actions For Episodes] - 2026-09-03

- Support Next and Previous actions for episodes not just songs.

## [Fix Your Library Memory Usage] - 2026-08-16

- Load only liked songs when rendering the liked songs entry instead of fetching every library category.

## [Copy Embed Code Action] - 2026-07-10

- Add a "Copy Embed Code" action to the action panel and the menu bar

## [Fix Find Lyrics] - 2026-07-09

- Fixed the Find Lyrics command by replacing the broken Genius package integration with LRCLIB lyrics lookup.

## [Show Liked Songs Status in Now Playing] - 2026-06-26

- Now Playing detail view shows a "Liked" field indicating whether the current track is in your Liked Songs

## [Upade README] - 2026-06-24

- Update the extension README to include the 💸 emoji next to each command that requires Spotify Premium, as per the Spotify API docs

## [Fix stale seek position in menu bar] - 2026-06-20

- Skip/back 15 seconds in the menu bar now estimates the current playback position using elapsed time since the last API fetch, instead of using the stale cached value.

## [See Which Playlists Contain the Current Song] - 2026-06-16

- All "Add to Playlist" interactions now show a checkmark on playlists that already contain the song
- Selecting a playlist that already has the song removes it instead of adding a duplicate
- Now Playing detail view shows an "In Playlists" section with thumbnails of every playlist the song is in

## [Fix Podcast Episode Navigation] - 2026-05-28

- Prevent podcast episode navigation from crashing when Spotify omits show details in search results

## [Add Keyboard Shortcuts] - 2026-05-17

- Added shortcuts for opening Your Library and Search from Now Playing and Add Playing Song to Playlist
- Added shortcuts for liking, disliking, adding to playlists, connecting devices, and showing related content
- Added artist action shortcuts for showing albums and popular songs

## [Fix OAuth PKCE invalid_grant] - 2026-04-04

- Clear corrupted tokens on invalid_grant error so the user is prompted to re-authenticate instead of being stuck

## [Reduce API Rate Limiting] - 2026-03-18

- Added tiered API-level caching (short/medium/long TTL) to reduce redundant Spotify API calls
- Removed cascading background command launches from playback commands (next, previous, like, dislike, skip15, back15)
- Lazy-load Your Library sections by selected category instead of fetching all upfront
- Increased menu bar polling interval and added debouncing to prevent refresh bursts
- Simplified rate limit middleware to a single retry after honouring Retry-After

## [Fix Rate Limiting from Spotify API Changes] - 2026-03-08

- Added 429 Retry-After middleware — all API calls now automatically retry on rate limit with proper backoff
- Reduced menu bar polling interval from 10s to 30s, current-track from 30s to 1m
- Consolidated Now Playing to use `is_playing` from currently-playing endpoint, removing a redundant API call
- Lazy-loaded devices, playlists, and user profile in Now Playing — initial mount fires 1 API call instead of 5
- Toggle Play/Pause now uses AppleScript first (zero API calls on macOS)
- Volume Up/Down now reads volume via AppleScript before falling back to API
- Skip/Back 15s and Replay no longer make a redundant currently-playing API call
- Batched play + queue into a single `play({ uris })` call instead of N+1 separate calls
- Debounced menu bar refresh trigger with 5s window to prevent rapid successive refreshes
- Added `keepPreviousData` to hooks for graceful degradation during rate limiting
- Fixed duplicate React key warnings in Add to Playlist and menu bar playlist submenus
- Silenced noisy "No enabled command" console log for disabled commands

## [Fix Menu Bar Unloading Before API Fetch Completes] - 2026-02-17

- Fixed the menu bar icon disappearing permanently when "Hide icon while idle" is enabled and Spotify is restarted
- Replaced mutable ref-based execution control (`shouldExecute`) with computed reactive values (`isSpotifyActive`, `uriChanged`) so the hook re-evaluates when Spotify state changes
- Added a loading `MenuBarExtra` to keep the menu bar mounted while data is still being fetched

## [Generate Playlist: AI Tuning and Improved Playback] - 2026-01-23

- Added AI tuning with history/undo
- Changed argument to optional to access previous generation history
- Added "Play Playlist" and improved playback reliability (URI arrays, auto-open Spotify, retries)
- Reduced max songs from 75 to 10 for faster generation and better quality (tuning allows towards shorter playlists)
- Upgraded AI model (with Sonar for better playlist content), prompt, and Spotify track matching
- Improved error handling for AI outages, rate limits, and invalid responses
- Fixed queueing when no active player exists

## [Fix] - 2026-01-14

- Fixed error toast when Menu Bar Player command is disabled (handles "No enabled command" error)

## [Chore] - 2026-01-13

- Remove `dancannon` from contributors

## [Minor Fixes] - 2026-01-06

- Fixed error toast "Menu Bar Player must be activated" when using Next/Previous in Now Playing without the Menu Bar Player command enabled

## [Show Error View in Queue] - 2026-01-01

- Add "queue" to README and mark as premium-only
- When an error occurs in queue, show the error view
- When an error occurs in devices, show the error view

## [Generate Playlist Improvements] - 2025-12-05

- Updated AI model from **GPT-4o mini** to **GPT-5 Mini** for higher-quality playlist generation
- Strengthened prompt to enforce a **hard minimum of 20 songs** and a **maximum of 75 songs**
- Added strict validation requiring the returned JSON to include a correctly structured `playlist` array
- Improved cultural and thematic vibe inference when no artists are explicitly listed
- Tightened rules for subgenre consistency, smooth energy progression, and removal of generic or low-intent tracks

## [Enhancements] - 2025-11-27

- Fixed detecting if Spotify is installed on Windows
- Fixed error message rendering when adding song to queue
- Added delay after skipping to next/previous track to ensure the track has actually changed before proceeding

## [Add Windows support] - 2025-11-14

- Added Windows to platforms
- Added check for not running menu bar commands on Windows
- Changed all shortcuts to support both macOS and Windows

## [Improvement] - 2025-10-30

- Increase the number of songs you can view in a Playlist when using the `Show All Songs` command. You can view at least 500 songs and this fixes issues with old public playlists that are accessible via Raycast.

## [Chore: Contributor has become inactive] - 2025-09-01

## [Fix Add Playing Song to Playlist Command Using Cached Data] - 2025-08-28

- Fixed race condition in Add Playing Song to Playlist command to properly wait for currently playing data to load
- Improved error handling with proper loading state checks to prevent using stale cached data
- Enhanced user feedback with loading indicators and error messages

## [Include option to prevent duplicate songs in Add to Playlist command] - 2025-08-25

- Introduced an option allowing users to choose whether to allow duplicate songs to be added to their playlists

## [Fix reading values from possibly undefined objects] - 2025-08-22

- Remove unneeded `.tool-versions`
- Fix reading values from possibly undefined objects
- Bump dependencies to the latest & fix linting issues

## [Show the Artist name when liking a song] - 2025-08-04

- Added the artist name into the message in the HUD when liking a new song
- Added the artist name into the message in the HUD attempting to like an already liked song

## [Add toggle to filter song name in menu bar] - 2025-07-08

- Added new toggle for removing extra info like remix titles or versions from the song name in the menubar

## [Fix Search Feature] - 2025-07-03

- Fixed an issue with the search functionality.

## [Fix Noises and Additional data in Find Lyrics Function] - 2025-07-02

- Fixed Noises in retrieved lyrics in Find Lyrics Function,now clean lyrics is extracted without any additional noise or data like contributors count and numbers

## [Add Option to View the Lyrics of the Song playing] - 2025-06-30

- Add new command 'Find Lyrics'.
- Add an option that allows users to See the current song’s Lyrics, artist and title.

## [Add Option to Copy the Current Song’s Artist and Title] - 2025-05-26

- Add new command 'Copy Artist And Title'.
- Add an option in the `NowPlaying` command that allows users to copy the current song’s artist and title.

## [Fix AppleScript fallback for non-premium users] - 2025-05-21

- Fixed AppleScript fallback for functions that use premium-only API endpoints. Most commands now work without a premium subscription except queuing, cycleRepeat (AppleScript can only toggle context off/on) and device selection.

## [✨ AI Enhancements] - 2025-04-30

- Added AI queue interaction (e.g.,"@spotify add 10 random jazz songs to my queue").

## [Fix Select Device] - 2025-02-26

- Fixed a possibly undefined issue from Select Devices command

## [✨ AI Enhancements] - 2025-02-21

## [Fix Missing Playlists in Add Playing Song to Playlist command] - 2025-02-20

- Fixed an issue where some playlists were not appearing when users attempted to add a currently playing song to a playlist.

## [Add Copy Embed Code Command] - 2025-02-20

- Added a new command to copy the iframe embed code for the currently playing song.

## [Add "Skip 15 Seconds" and "Back 15 Seconds" commands] - 2025-02-18

- Added the ability to skip forward or back 15 seconds in the current episode. This adds two new commands as well as two new menu bar items which only show when an 'episode' is playing.

## [Artist Name Visibility Option] - 2025-02-07

- Added the option to hide the artist's name in the Menu Bar Player.

## [Fix Your Library] - 2025-02-04

- Fix a possibly null issue from `getMeAlbums` API.

## [Generate Playlist Improvement - Artists] - 2024-12-03

- Modify the prompt so if the description contains "songs from: artist1, artist2, etc" it will only generate a playlist using those artists

## [Fix Search Command] - 2024-11-22

- Even though it's not documented, the Spotify API can return null items in some cases when searching for items. This has now been fixed.

## [Minor Fixes] - 2024-09-20

- Fixed an issue when "Nothing is playing" popped up after commands `next`, `previous` and `like` having `Current Track` command disabled

## [Generate Playlist Improvement] - 2024-09-06

- Use GPT-4o mini instead of GPT-4o to make it faster.

## [Add "Start DJ" Command] - 2024-09-05

- Added a command to start the DJ using AppleScript, because the Spotify API doesn't support it.

## [Quicklink to Add Playing Song to Playlist] - 2024-08-29

- Adds an action to create a quicklink to add the currently playing song to a specific playlist.

## [Add Preference to Only Show Music in Search Command] - 2024-08-26

- Added a preference to only show music results in the search command for users who don't want to see podcasts and episodes.

## [Add "Remove All Searches" Action in Search Command] - 2024-08-22

- Added `Remove All Searches` action to remove all search history in one click.

## [Log out the user if re-authentication fails] - 2024-07-11

- Automatically log out users if re-authentication fails, instead of displaying an error message.

## [Generate Playlist Fixes] - 2024-06-11

- Removed automatic copying to clipboard after AI generates a result.
- Improved the error message displayed when the playlist generation fails.

## [Generate Playlist] - 2024-06-04

- Added a new feature where Raycast AI can create a playlist for you. You can then add this playlist to Spotify or queue all the songs directly.

## [New Album Actions] - 2024-05-30

- Added new actions in the album panel: `Add To Library` and `Remove From Library`.

## [Automatically Trigger Current Track] - 2024-05-28

- Automatically trigger the current track command when commands that modify the current track state are executed. (Like, Unlike, Next, Previous).

## [New Actions Added] - 2024-05-27

- Added `Like` and `Dislike` actions for tracks.

## [Improvements] - 2024-05-27

- Users can now set their preferred first section for search results.
- Added a new keyboard shortcut for "Add to queue".

## [New "Remove Playing Song from Playlist" command] - 2024-05-27

- New command `Remove Playing Song from Playlist` to remove the current song from the playlist it's in.

## [New "Add Playing Song to Playlist" command] - 2024-02-02

- New command `Add Playing Song to Playlist` to directly add the current song to a playlist of your choice.
- Removed the condition to filter collaborative playlists from other users, since Spotify doesn't update it correctly.

## [New "Queue" Command] - 2023-01-31

- New `Queue` command allowing the user to view songs/epsiodes in the queue.

## [Bug fixes] - 2024-01-31

- Fixed a bug that caused launching the Spotify app to not work properly
- Modified the device selection preference for playback

## [Improvement] - 2024-01-30

- Increase the stale data time from 10 minutes to 2 hours

## [Fix Current Track Like State] - 2023-12-31

- Fix showing the like/disliked state of the current track

## [Feature & Optimisation] - 2023-12-02

- Added `Select Device` command to select the device to play music on.
- Automatically select a device when no device is selected.
- Better handling when no device is found or Spotify is not installed.
- Informative error toast messages.
- Show songs for the `Liked Songs` playlist.
- Fix uri for `Liked Songs` playlist.

## [Feature] - 2023-09-29

- Show a Liked Songs playlist in search and library commands.

## [More Commands] - 2023-09-07

- Added `Current Track` command to view the current track and artist/show, and the like state
- Added `Replay` command to go to the beginning of the song, replaying it
- Added `Set Volume` command to set the volume to an arbitrary percent, using an argument
- Renamed `Toggle Repeat` to `Cycle Repeat` command to cycle between all three repeat states instead of just two states

## [Feature] - 2023-07-31

- New Menu Bar Player preference to hide the icon when Spotify is not running, or when there is nothing playing.

## [Typo] - 2023-07-27

- Fixed a bug that showed 25% when setting the volume to 75%

## [Optimisation] - 2023-07-07

This update introduces a few optimisations to the Menu Bar Command. We've reduced the number of API calls, and we've also reduced the number of requests to the Spotify API. This should result in a faster and more responsive experience.

In order to achieve this, the extension now checks the Spotify Application for the current state of the player. This means that we only need to make API calls when the state changes. With this approach, you can still listen and control Spotify from any connected device.

Please note because of this, it's now required to have the Spotify Application running.

## [Version 2] - 2023-06-19

### Spotify Player v2

Spotify Player first launched in October 2021. It was one of our first extensions, and to this day it stands as one of the most popular in the store. Since then, we've learned a lot, received plenty of feedback, and released new, more performant APIs.

So now it's time for a refresher ✨

Spotify Player v2 is a complete re-write, focusing on performance, maintainability, and user experience. One of our main goals was to keep the list of commands to a minimum but still allow users to tailor their own experience. This way, both new users of Raycast, as well as more advanced ones, can make the most of Spotify Player.

#### New Features

- Updated Extension icon
- Updated Menu Bar icon
- Support Podcasts and Episodes in "Now Playing"/"Menu Bar Player"
- Support Podcasts and Episodes in "Search"/"Your Library"
- Support "Transfer Playback" action, available in "Now Playing"/"Menu Bar Player"
- Support "Add to Playlist" action, available in "Now Playing"/"Menu Bar Player"

#### New Commands

- **Search:** A single unified search command. Use this to search for artists, albums, songs, playlists, podcasts, and episodes. Use the dropdown menu to filter your search to a specific category. Each category offers contextual actions, so you can dive deeper into the search.
- **Your Library:** Use this to see your saved artists, albums, songs, playlists, and podcasts. Similar to the "Search" command, it includes a category dropdown and contextual actions.
- **Quick Actions:** This is a list of lots of Spotify actions. For example: Play/Pause, Like/Dislike current song, Change Volume, and more. If you'd like to have any of these available as a Root Command, you can create Quicklinks via the actions menu (⌘ K).
- **Toggle Play/Pause:** Use this to toggle the playback of the current song.
- **Next:** Use this to skip to the next song/episode.
- **Previous:** Use this to skip to the previous song/episode.

#### Disabled Commands

This extension includes a few commands that are disabled by default. You can enable them by going to the extension's settings. These commands are:

- **Like:**
  Use this to like the current song.
- **Dislike:**
  Use this to dislike the current song.
- **Set Volume to 0%:**
  Use this to mute the volume.
- **Set Volume to 25%:**
  Use this to set the volume to 25%.
- **Set Volume to 50%:**
  Use this to set the volume to 50%.
- **Set Volume to 75%:**
  Use this to set the volume to 75%.
- **Set Volume to 100%:**
  Use this to set the volume to 100%.
- **Turn Volume Down:**
  Use this to turn the volume down by 10%.
- **Turn Volume Up:**
  Use this to turn the volume up by 10%.
- **Toggle Shuffle:**
  Use this to toggle shuffle.
- **Toggle Repeat:**
  Use this to toggle repeat.
- **Start Radio:**
  Use this to start a radio station based on the current song.
- **Copy URL:**
  Use this to copy the URL of the current song/episode.
- **Just Play:**
  Use this to quickly start playing a song based on your query.

#### Removed Commands

- **Search Artists:** Use "Search" instead. You can use the dropdown menu to narrow your search to artists only
- **Search Albums:** Use "Search" instead. You can use the dropdown menu to narrow your search to albums only
- **Search Tracks:** Use "Search" instead. You can use the dropdown menu to narrow your search to songs only
- **Search Playlists:** Use "Search" instead. You can use the dropdown menu to narrow your search to playlists only
- **Browse All:** Use the Spotify App instead
- **Featured Playlists:** Use the Spotify App instead

#### General improvements

- Menu Bar Player Preferences: "Max Text Length" has a default value of 20
- Menu Bar Player Preferences: "showEllipsis" setting has been removed. It'll always show ellipsis if the title needs to be truncated (based on the "Max Text Length" setting)

We hope you enjoy the new and improved Spotify Player Extension — we've [obsessed over every detail](https://twitter.com/peduarte/status/1638101325312577536).

## [Fix] - 2023-01-13

- Allow no-view commands (`Like Current Song`, `Dislike Current Song`, `Just Play` and `Star Radio`) to initialize authorization.

## [Feature] - 2022-12-06

- Change background refresh interval to keep the menu bar in a more updated state

## [Feature] - 2022-11-17

- Add preference to show ellipsis when menu bar title is truncated.

## [Fix] - 2022-11-14

- Fixed a bug that caused `Like Current Song` and `Dislike Current Song` to not function properly.

## [Fix] - 2022-10-28

- Fixed a bug that caused the menubar command to not function properly.

## [Feature] - 2022-10-07

- Implemented add track to queue, can be located in Search Tracks view

## [Feature] - 2022-09-12

- Introduce new command "Dislike Current Song"
- Added dislike action for menu bar

## [Feature] - 2022-08-08

- Introduce new command "Now Playing" to view the current track inside Raycast (and renamed the existing menu bar command to "Now Playing Menu Bar")
- Introduce new command "Featured Playlists"
- Introduce new command "Browse All"

## [Bug Fixes] - 2022-08-01

- Properly handled states for unauthorized state in menu bar and no-view commands
- Added tooltips for menu bar command actions
- Menu bar title will now be updated after performing `Next/Previous Track` actions

## [Features & Bug Fixes] - 2022-07-27

- Added Play Shuffled actions to `Search Playlist`, `Search Albums` commands
- Supported start cross-device playing. Means that if you have the music playing not on your machine - the play actions will trigger playing music whenever you have it.
- Fixed flickering for menu bar items

## [Features & Bug Fixes] - 2022-07-30

- Fixed cases when the Spotify app named not "Spotify" and most of the command didn't work
- `Search Albums` command now is a Grid
- Fixed subtitle updates when there is no Spotify playing

## [Feature] - 2022-07-24

- Add max. length preference for menubar item

## [Feature] - 2022-07-21

- Introduce new command "Just Play"
- Introduce new command "Now Playing" with menu-bar 🔥
- Introduce new command "Play Similar"

## [Feature] - 2022-05-24

- Added OAuth Support
- Introduce new command "Like Curent Song"
- Introduce new command "Search Artists"
- Redesign for existing commands, add feature to preview albums

## [Feature] - 2022-05-23

- Added the ability to open via the Spotify app instead of always using Spotify Web for everything

## [Feature] - 2022-04-26

- Added playlist and album search

## [Metadata] - 2022-03-23

- Added screenshot, changelog and categories for better discoverability

## [Initial Version] - 2021-10-13
