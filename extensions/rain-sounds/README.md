<div align="center">
  <img src="./assets/menu-icon.png" alt="Rain Sounds" width="96" />
  <h1>Rain Sounds</h1>
  <p>Calm, loudness-balanced ambient sounds for focus, reading, and relaxation on macOS.</p>
</div>

**Rain Sounds** brings built-in rain and fireplace soundscapes, original offline focus noise and drones, and a curated catalog of ambient sounds directly into Raycast—complete with single-sound playback, unified volume controls, favorites pinning, and an unobtrusive menu bar controller.

## Features

- **Ready Out of the Box** — Built-in layered **Rain** and **Fire** soundscapes plus 6 original stereo focus and drone loops (`Green Noise`, `Velvet Noise`, `Blue Noise`, `Violet Noise`, `Deep Space`, and `Warm Drone (432 Hz)`) play instantly offline.
- **97 Sounds Across 16 Categories** — Browse rain and storms, water and coast, wind, forest and outdoors, focus noise, drones, binaural beats, cafes, ambient spaces, wildlife, pets, city ambience, travel, desk sounds, and vintage tones.
- **Balanced Volume Across Every Track** — All built-in sounds are loudness-normalized to a gentle ambient ceiling so even `100%` stays comfortable. Remote sounds download once on first play, cache locally, and are measured automatically so volume stays consistent when switching tracks.
- **Single-Sound Simplicity** — Starting a new sound automatically stops the previous one, keeping playback and volume control focused and straightforward.
- **Pin Your Favorites** — Star any sound (`⌘F`) to keep it pinned right beside Rain and Fire at the top of the list and inside the menu bar.
- **Detail & Grid Views** — Switch between a clean split-pane detail view and a visual icon grid (`⌘L`).
- **Menu Bar Controls** — A minimal headphones icon appears in the menu bar only while a sound is playing, giving you instant volume adjustments, quick switching, and a one-click stop control.
- **Optional Layered Effects** — Toggle the random thunder/heavy rain swells and fireplace crackles/pops on or off for steady base loops whenever you prefer.

## Commands

| Command | Mode | Description |
| --- | --- | --- |
| **Select Sound** | View | Browse, search, filter by category, pin favorites, and play any sound from the catalog |
| **Rain Sounds** | No View | Toggle the built-in rain soundscape |
| **Fire Sounds** | No View | Toggle the built-in crackling fireplace soundscape |
| **Set Volume** | View | Adjust volume using quick presets (`10%–100%`), `⌘+` / `⌘-`, or a custom value (`5–100%`) |
| **Stop Sounds** | No View | Immediately stop the currently playing sound |
| **Rain Sounds Status** | Menu Bar | Menu bar icon and quick controls shown while a sound is playing |

## Keyboard Shortcuts

### Select Sound

| Action | Shortcut |
| --- | --- |
| Play / Stop | `↵` |
| Pin / Unpin Favorite | `⌘F` |
| Increase Volume (`+5%`) | `⌘+` |
| Decrease Volume (`-5%`) | `⌘-` |
| Quick Volume Levels | `⌘⇧V` |
| Switch Layout (Detail / Grid) | `⌘L` |
| Stop Sound | `⌃⇧X` |

### Set Volume

| Action | Shortcut |
| --- | --- |
| Apply Selected Preset | `↵` |
| Increase Volume (`+5%`) | `⌘+` |
| Decrease Volume (`-5%`) | `⌘-` |
| Set Custom Volume | `⌘⇧C` |

## Preferences

| Preference | Default | Description |
| --- | --- | --- |
| **Menu Bar Icon** | Enabled | Show a status icon in the menu bar while a sound is playing |
| **Layered Effects (Thunder & Crackles)** | Enabled | Include random thunder/heavy rain swells with Rain and crackles/pops with Fire |
| **Default Volume** | `50%` | Starting volume before you adjust it |

## Sound Categories

- **Featured** — Built-in Rain and Fire soundscapes, plus your pinned favorites
- **Rain & Storms** — Light Rain, Heavy Rain, Thunder, Rain on Window, Car Roof, Umbrella, Tent, Leaves
- **Water & Coast** — River, Waves, Waterfall, Droplets, Underwater, Sailboat, Rowing Boat
- **Fire & Wind** — Campfire, Wind, Howling Wind, Wind in Trees
- **Forest & Outdoors** — Jungle, Night Village, Walk in Snow, Walk on Leaves, Walk on Gravel
- **Focus Noise** — Green Noise, Velvet Noise, Blue Noise, Violet Noise, White Noise, Pink Noise, Brown Noise
- **Drones & Atmosphere** — Deep Space, Warm Drone (432 Hz)
- **Binaural Beats** — Delta, Theta, Alpha, Beta, Gamma
- **Cafes & Indoors** — Cafe, Library, Office, Restaurant, Crowded Bar, Supermarket, Laundry Room
- **Ambient Spaces** — Church, Temple, Airport, Subway Station, Laboratory, Carousel, Construction Site
- **Wildlife & Birds** — Birds, Seagulls, Crows, Woodpecker, Owl, Wolf, Frog, Crickets, Beehive, Whale
- **Pets & Farm** — Cat Purring, Dog Barking, Horse Gallop, Chickens, Cows, Sheep
- **City & Traffic** — Highway, Road, Traffic, Busy Street, Crowd, Ambulance Siren, Fireworks
- **Travel & Transit** — Train, Inside a Train, Airplane, Submarine, Windshield Wipers
- **Desk & Home** — Keyboard, Typewriter, Paper, Clock, Ceiling Fan, Dryer, Washing Machine, Boiling Water, Bubbles
- **Tones & Vintage** — Wind Chimes, Singing Bowl, Vinyl Effect, Slide Projector, Tuning Radio, Morse Code

## Credits & License

- Built-in Rain and Fire soundscapes and the 6 procedural focus/drone loops are bundled locally for offline playback.
- Additional ambient sounds download on demand from [Moodist](https://moodist.mvze.net) (by remvze).
- Portions of the macOS playback process-management design and remote catalog metadata are inspired by the MIT-licensed [Moodist Raycast extension](https://github.com/raycast/extensions/tree/f0392f41feaf95bb56fd4b13c4c4ce11f41dcb01/extensions/moodist) by Chandler Van De Water.
- Automatic loudness measurement uses `ffmpeg` (`ebur128`) when available on the system and gracefully falls back to curated levels otherwise.
- Released under the **MIT License**.
