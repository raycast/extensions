# Screen Magnifier

Magnify the screen around your mouse cursor with a live zoom lens that follows it everywhere, and copy the color under the cursor as HEX, RGB, HSL, OKLCH or your own format. Useful for reading small text, checking pixel alignment, and picking colors from anything on screen.

## Usage

**Toggle Magnifier** turns the lens on or off. Give it a hotkey in Raycast (for example `⌥⌘M`).

While the lens is on:

| Input (default) | What it does |
| --- | --- |
| `Escape` | Closes the lens |
| `⌃ =` / `⌃ −` | Zooms in or out through 1.5×, 2×, 3×, 4×, 6×, 8×, 12× and 16× |
| `⌃⌥ C` | Turns Copy Color on or off |
| Click, while Copy Color is on | Copies the color under the cursor. The lens stays open |

While Copy Color is off, the lens lets clicks through to the app underneath. While it's on, the lens catches clicks and shows the color under the cursor at its bottom edge.

These keys are only taken while the lens is on. You can change them or turn them off in the settings.

**Recent Colors** lists the last 50 colors you copied with the lens, newest first, each with a swatch in the same shape as your lens. Press Enter to copy a color in your Color Format, ⌘ Enter to paste it, or ⌘⇧ C to copy it as HEX, RGB, HSL, HSB, OKLCH, OKLAB or Display P3. ⌘ D shows every format at once. Copying the same color twice in a row keeps one entry.

## Permissions and privacy

The first time you turn the lens on, macOS asks for **Screen Recording** permission for Raycast. Allow it in System Settings → Privacy & Security → Screen Recording, then run the command again. macOS may also ask from time to time whether Raycast can keep recording the screen.

The screen is only captured while the lens is on, and only to draw the lens. Nothing is sent anywhere. The only thing saved is the list of colors you copy, kept in the extension's own folder for Recent Colors. The shortcuts need no Accessibility permission.

## Settings

Raycast Settings → Extensions → Screen Magnifier. Changes apply the next time the lens is turned on.

| Setting | Options |
| --- | --- |
| Close Shortcut | Escape, ⌥ Escape, Off |
| Zoom Shortcuts | ⌃ = / ⌃ −, ⌥ = / ⌥ −, ⌃⌥ = / ⌃⌥ −, ⌘ = / ⌘ −, Off |
| Copy Color Shortcut | ⌃⌥ C, ⌃ C, ⇧⌘ C, Off |
| Copy Color | Start with Copy Color on |
| Color Format | HEX, RGB, HSL, OKLCH, OKLAB, HSB, Display P3 in several styles |
| Custom Color Format | Template that overrides Color Format when filled in (see below) |
| Live color readout | Always show the color under the cursor at the bottom of the lens |
| Starting Zoom | 1.5× to 8× |
| Lens Size | 160, 240, 360 or 480 pt |
| Lens Shape | Circle, Square, Rounded Square, Squircle |
| Border | None (default), or White, Black or System Accent in Thin, Medium or Thick |
| Center Marker | None, Dot, Crosshair (helps aim at a single pixel) |
| Drop shadow | On or off |
| Remember zoom between sessions | Starts at the last zoom used instead of Starting Zoom |
| Smooth magnified pixels | Smooths the magnified pixels instead of showing crisp blocks |

### Custom color format

When filled in, this overrides Color Format. Leave it empty to use the dropdown. Placeholders are replaced with the sampled color, for example `Color(red: {rf}, green: {gf}, blue: {bf})` or `--brand: #{hex};`.

| Placeholder | Value |
| --- | --- |
| `{HEX}` / `{hex}` | `1E90FF` / `1e90ff` (no `#`) |
| `{r}` `{g}` `{b}` | sRGB, 0–255 |
| `{rf}` `{gf}` `{bf}` | sRGB, 0–1 |
| `{h}` `{s}` `{l}` | HSL: hue in degrees, saturation and lightness in % |
| `{hb}` `{sb}` `{bb}` | HSB: hue in degrees, saturation and brightness in % |
| `{L}` / `{L%}` `{C}` `{H}` | OKLCH: lightness 0–1 or percentage, chroma, hue |
| `{okA}` `{okB}` | OKLab a and b |
| `{p3r}` `{p3g}` `{p3b}` | Display P3, 0–1 |

HEX, RGB, HSL and HSB are clamped to sRGB. OKLCH, OKLab and P3 keep wide-gamut colors that sRGB can't represent.

## How it works

The lens is a small native helper in `swift/`, built by Raycast from source with [extensions-swift-tools](https://github.com/raycast/extensions-swift-tools). The command calls `launchMagnifier` (`Helper.swift`), which starts the same executable again as a separate process so the lens keeps running after the command finishes. The command later stops it with `SIGTERM`.

The helper captures the display under the cursor with ScreenCaptureKit, leaving its own window out of the capture. It crops around the cursor and draws the result in a floating panel (`Magnifier.swift`). It samples colors in `Color.swift`, which also saves each copied color for Recent Colors. Recent Colors formats them with the same code, through `formatColors`. The panel lets clicks through unless Copy Color is on. While the lens runs, the shortcuts are registered as global hotkeys (Carbon `RegisterEventHotKey`) and released when it exits.

## Development

```sh
npm install
npm run dev
```

Needs Xcode 16.3 or later. `npm run dev` compiles the Swift package and opens the extension in Raycast.
