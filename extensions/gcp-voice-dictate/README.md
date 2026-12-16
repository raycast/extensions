# GCP Voice Dictate

Dictate speech to text live on macOS with a floating translucent glass caption overlay, automatic filler-word removal, and searchable Clean vs. Raw transcript history powered by Google Gemini (`gemini-transcribe-live-1`).

![Floating Translucent Glass Live Overlay](./media/glass-overlay-showcase.png)

## Features

- **Floating Translucent Glass Live Overlay**:
  - Uses a non-activating macOS `NSPanel` compiled locally on first run from open Swift sources bundled in `assets/native/Sources` — floats over any window or fullscreen space without stealing cursor focus.
  - Displays a live reactive audio waveform, recording timer, and real-time streaming captions while you speak.
  - Pre-buffers `AVAudioEngine` 16 kHz PCM audio from millisecond zero during the WebSocket handshake so opening words are never clipped.
- **Smart Filler-Word & Self-Correction Cleanup**:
  - Streams directly to `gemini-transcribe-live-1` in `SMART` mode to strip conversational filler words (*"um"*, *"uh"*, *"like"*), resolve mid-sentence self-corrections, and apply clean punctuation and list formatting.
  - Includes an automatic synchronous WAV fallback (`gemini-transcribe-1` / `gemini-3.5-flash-lite`) if a live WebSocket connection ever drops mid-sentence.
- **Clean & Raw Dictation History**:
  - **`Find Clean Dictations`** stores both the **Clean Version** and **Raw Spoken Transcript** locally so you can search, compare, copy, paste, or re-polish past dictations into AI coding agent prompts or bulleted lists.

## Requirements

- **macOS 14.0+**
- **Apple Command Line Tools** (`/usr/bin/swiftc` — install with `xcode-select --install` if not already installed)
- **Google Gemini API Key** from [Google AI Studio](https://aistudio.google.com/apikey)

## Getting Started

1. Open **GCP Voice Dictate** in Raycast and paste your **Gemini API Key** when prompted.
2. Open **Raycast Settings → Extensions → GCP Voice Dictate** and assign a global hotkey to **Toggle Dictate** (for example `⌥ + Space` or `⌘ + ⇧ + D`).
3. Press your hotkey once to start speaking (or press `Esc` to cancel cleanly). Press the hotkey again (or `⌘ + Return`) to finalize and auto-paste the cleaned transcript at your cursor.
4. Grant **Microphone** permission when prompted on first launch, and ensure **Raycast** has **Accessibility** permission in **System Settings → Privacy & Security → Accessibility** for automatic pasting.
