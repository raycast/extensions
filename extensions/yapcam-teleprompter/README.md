# YapCam Teleprompter

Send video scripts from Raycast straight into [YapCam](https://yapcam.cc/raycast?utm_source=raycast)'s voice-following teleprompter on the web, in OBS Studio, or on iPhone and iPad. Works out of the box with no account or API key.

## Pricing

YapCam is **free to start** with optional paid Pro plans (subscriptions and one-time lifetime options). The free tier includes unlimited browser teleprompter reading, mirroring, share links, OBS fixed-speed scrolling, speaking-time calculations, and 3 free voice-following recorded takes, floating windows, or OBS voice sessions per week. Paid **Web Pro**, **Web Pro Voice**, and **YapCam Pro** (iPhone, iPad, and Apple Silicon Mac) unlock unlimited sessions. See full details on [YapCam Pricing](https://yapcam.cc/pricing?utm_source=raycast).

## Commands

### Send Script to Teleprompter
Pre-fills automatically from your current text selection or clipboard.
- **Open in Web Teleprompter**: Launches `yapcam.cc/teleprompter` with your script encoded only in the `#s=` URL fragment (never sent to a server).
- **Open in OBS Dock**: Opens the script in `yapcam.cc/dock` for OBS Studio recording.
- **Send to iPhone Camera (QR)**: Creates a private 30-day `/s/<id>` handoff link via `yapcam.cc/api/scripts` and displays a scannable QR code directly inside Raycast so you can film on iPhone or iPad with the lens behind your words.

### Calculate Speaking Time
Measures word count, sentences, paragraphs, and exact spoken duration across four paces (115, 135, 150, and 170 WPM), flags sentences longer than 22 words that force mid-sentence breaths, and shows target word counts for 30s to 10m videos.

### Teleprompter Remote & Toggle Teleprompter Play
Control a live YapCam OBS Studio dock (`yapcam.cc/dock`) or browser teleprompter (`yapcam.cc/teleprompter`) directly from Raycast or a global hotkey:
- Play / Pause, Scroll Faster (+10 WPM), Scroll Slower (-10 WPM), Back 2 Lines, Forward 2 Lines, Start Over, OBS Record toggle, Larger / Smaller Text, and Mirror Text.
- **Setup (30 seconds)**: Open `yapcam.cc/dock` or `yapcam.cc/teleprompter`, click **Remote** and **Copy link**, and paste it into the extension's **YapCam Remote Link** preference.
- **Privacy**: Control messages are end-to-end encrypted with AES-GCM using the key inside your link's `#` fragment, which is never sent to YapCam's servers. Your script stays in your browser.

## Privacy & Support
- Website & Setup Guide: [yapcam.cc/raycast](https://yapcam.cc/raycast?utm_source=raycast)
- Privacy Policy: [yapcam.cc/legal/privacy#raycast](https://yapcam.cc/legal/privacy#raycast)
- Support: hello@yapcam.cc
