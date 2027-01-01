<div align="center">
  <img src="./media/icon.png" alt="Rain Sounds" width="96" />
  <h1>Rain Sounds</h1>
  <p>Calm, offline, loudness-balanced ambient sounds for focus, reading, and relaxation on macOS.</p>
</div>

**Rain Sounds** is a fully offline macOS ambient sound player for Raycast. It includes dynamic layered **Rain** and **Fire** soundscapes, **21 CC0 / Public Domain field recordings**, and **12 original stereo focus noise, ocean, drone, and binaural loops**—all normalized to a gentle, consistent volume with zero network requests required.

## Features

- **100% Offline, Instant Playback** — All 35 sounds are bundled directly with the extension and start instantly with no downloads or external servers.
- **Dynamic Layered Rain & Fire** — Built-in **Rain** and **Fire** combine a steady base loop with randomized distant thunder, heavy rain swells, wood crackles, and soft pops (toggleable in preferences if you prefer steady loops only).
- **Equalized Volume Across Every Track** — Every audio file is loudness-normalized to a gentle ambient ceiling so switching tracks stays smooth and comfortable even at `100%`.
- **Single-Sound Simplicity** — Starting a new sound automatically stops the previous one, controlled by one unified volume setting.
- **Pin Your Favorites** — Star any sound (`⌘F`) to keep it pinned beside Rain and Fire at the top of the list and inside the menu bar.
- **Detail & Grid Views** — Switch between a clean split-pane detail view and a visual icon grid (`⌘L`).
- **Menu Bar Controls** — A minimal headphones icon appears in the menu bar only while a sound is playing, giving you quick volume controls, favorite switching, and one-click stopping.

## Commands

| Command | Mode | Description |
| --- | --- | --- |
| **Select Sound** | View | Browse, search, filter by category, pin favorites, and play any of the 35 offline sounds |
| **Rain Sounds** | No View | Toggle the built-in dynamic rain soundscape |
| **Fire Sounds** | No View | Toggle the built-in dynamic fireplace soundscape |
| **Set Volume** | View | Adjust volume using quick presets (`10%–100%`), `⌘=` / `⌘-`, or a custom value (`5–100%`) |
| **Stop Sounds** | No View | Immediately stop the currently playing sound |
| **Rain Sounds Status** | Menu Bar | Menu bar icon and quick controls shown while a sound is playing |

## Keyboard Shortcuts

### Select Sound

| Action | Shortcut |
| --- | --- |
| Play / Stop | `↵` |
| Pin / Unpin Favorite | `⌘F` |
| Increase Volume (`+5%`) | `⌘=` |
| Decrease Volume (`-5%`) | `⌘-` |
| Quick Volume Levels | `⌘⇧V` |
| Switch Layout (Detail / Grid) | `⌘L` |
| Stop Sound | `⌃⇧X` |

### Set Volume

| Action | Shortcut |
| --- | --- |
| Apply Selected Preset | `↵` |
| Increase Volume (`+5%`) | `⌘=` |
| Decrease Volume (`-5%`) | `⌘-` |
| Set Custom Volume | `⌘⇧C` |

## Preferences

| Preference | Default | Description |
| --- | --- | --- |
| **Menu Bar Icon** | Enabled | Show a status icon in the menu bar while a sound is playing |
| **Layered Effects (Thunder & Crackles)** | Enabled | Include random thunder/heavy rain swells with Rain and crackles/pops with Fire |
| **Default Volume** | `50%` | Starting volume before you adjust it |

## Sound Library (35 Offline Sounds)

- **Featured** — Layered Rain, Layered Fire (plus your pinned favorites)
- **Rain & Storms** — Window Rain, Rain & Thunder, Veranda Rain, Gentle Rain, Market Rain
- **Water & Coast** — Ocean Surf, Mountain Stream, Water Trickle, Shallow River
- **Nature & Wildlife** — Rainforest Walk, Campfire Crackle, Songbirds, Summer Cicadas, Mediterranean Cicadas
- **Places & Transit** — Cafe Ambience, Train Ride, Steam Train, Sunday Street, City Evening
- **Desk & Home** — Keyboard Typing, Kitchen Clock, Warm Hum
- **Focus Noise** — Green Noise, Velvet Noise, Brown Noise, Pink Noise, White Noise, Blue Noise, Violet Noise
- **Drones & Binaural** — Deep Space, Warm Drone (432 Hz), Alpha Focus (10 Hz), Theta Calm (6 Hz)

## Audio Sources & Licensing

- **Original procedural loops** (`green_noise`, `velvet_noise`, `brown_noise`, `pink_noise`, `white_noise`, `blue_noise`, `violet_noise`, `ocean_surf`, `deep_space`, `warm_drone`, `binaural_alpha`, `binaural_theta`) are synthesized directly with `ffmpeg`.
- **21 field recordings** are sourced from **CC0 / Public Domain** files on [Wikimedia Commons](https://commons.wikimedia.org/), trimmed into smooth loops and loudness-normalized:
  - `Rain against the window.ogg`, `Rain and thunder (1).ogg`, `Rain on a veranda and t.ogg`, `Rain (1).ogg`, `Flea market in the rain.ogg` *(Public Domain)*
  - `433589 jackthemurray stream-river-water-up-close.wav`, `363120 fractalstudios water-trickle.wav` *(CC0)*, `Shallow small river with stony riverbed.ogg` *(Public Domain)*
  - `Walk in the rainforest.ogg`, `Cicadas in Greece.ogg` *(Public Domain)*, `Fire Crackle.wav`, `Cicada 20200619.wav`, `Black-capped Chickadee 201947598.wav` *(CC0)*
  - `Cafe ambiance.ogg`, `Northern Trains 323239 DMSO A, on the Crewe to Manchester line, Jan 2022.ogg`, `The Jacobite steam train - 2026-09-06.ogg` *(CC0)*
  - `Sunday in the city street noise1.ogg`, `Sunday in the city street noise3.ogg`, `Computer keyboard.ogg`, `LA2 kitchen clock.ogg`, `Dishwasher end droning hissing humming.ogg` *(Public Domain)*
- Released under the **MIT License**.
