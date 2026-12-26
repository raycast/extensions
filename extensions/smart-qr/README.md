<p align="center"><img src="assets/icon.png" width="88" alt=""></p>
<h1 align="center">Smart QR</h1>
<p align="center">Point at a QR code. Press a hotkey. Paste the result.</p>

Smart QR is a local QR reader for Raycast on macOS. Leave your browser, slides, or video on screen. Move the pointer over the code and run **Smart Scan QR**. If the nearby search misses, Smart QR checks the rest of that display.

A single result goes straight to the clipboard. The confirmation shows up to 40 characters. Wi-Fi and authenticator codes show a generic confirmation. If the same scan finds several different values, choose one to copy. Links never open automatically.

## Try it

Both codes below should copy the text `Smart QR OK`. Try the mint one first, then the tilted one. The second uses two colors that are difficult to tell apart in grayscale.

| Light on dark | Blue on purple · 17° |
| :---: | :---: |
| <img src="docs/inverted.png" alt="Mint QR code on navy" width="200"> | <img src="docs/try.png" alt="Tilted blue QR code on purple" width="212"> |

## Setup

Screen capture requires macOS screen recording access for Raycast. Scanning a copied image works without this permission.

### Build from source

You need Raycast, Node.js with npm, and Xcode Command Line Tools on your Mac. Open a terminal in the extension source directory and run the following commands.

```sh
npm install
npm run dev
```

Once Raycast loads the commands, open **Settings → Extensions → Smart QR** and assign a hotkey to **Smart Scan QR**. If you previously installed the ZIP prototype (`smart-qr-local`), disable its commands so the hotkey runs this version.

## Pick the input

| Raycast command | When to use it |
| --- | --- |
| **Smart Scan QR** | Hover over the code on the display you want to scan. |
| **Scan QR in Selection** | Drag around a specific code on a busy page. Include its border. Press Esc to cancel. |
| **Scan QR from Clipboard** | Copy an image, then run the command. A successful scan replaces the image with text. |

## When a scan misses

- **Clipboard works but screenshots fail** — Check Raycast under **System Settings → Privacy & Security → Screen & System Audio Recording**. Restart Raycast if macOS asks.
- **A different code gets copied** — The first successful region wins. Use Selection to isolate your target.
- **Faint, tilted, or tiny code** — Put the pointer near the center or select the code tightly with a little space around it. Zoom in if individual squares are blurred together. Severe perspective, glare, and missing corners can still prevent decoding.

## How it works

A Swift helper supplies sRGB pixels to [jsQR](https://github.com/cozmo/jsQR). If standard and inverted decoding miss, Smart QR looks for the color channel that best separates the pattern from its background. Sampling near the pointer first keeps a large white or dark page from overwhelming a small symbol.

The scanner runs locally. Screen captures use a temporary directory removed after reading. Clipboard history tools may retain copied text, including sign-in links or Wi-Fi credentials.

## Development

Run `npm test` for the original image fixtures. For the color and angle suite, install `qrencode` and ImageMagick (`brew install qrencode imagemagick`) and run `npm run test:colors`. The suite compares decoded text with the expected payload across six palettes, eight rotations, a perspective transform, and light and dark page backgrounds.

The helper is built from `Scanner.swift` by `npm run native`. The build script compiles macOS 13+ arm64 and x86_64 executables, then combines them with `lipo` into `assets/scanner`. No executable is downloaded at runtime.

Run `npm run build` for a distribution build. Test the three commands in Raycast before release. Image fixtures cannot verify macOS permissions or hotkey behavior.
