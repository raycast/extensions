# GCP Voice Dictate

Dictate, clean, paste, and search speech transcripts on macOS with a floating translucent glass live-caption overlay powered by Google Gemini (`gemini-transcribe-live-1`).

![Floating Translucent Glass Live Overlay](./media/glass-overlay-showcase.png)

## Commands

- **Toggle Dictate**: Start or stop live voice dictation in a non-activating floating translucent glass overlay (`NSPanel`) and paste the cleaned transcript directly at your active cursor without stealing window focus.
- **Find Clean Dictations**: Search past dictations, compare the **Clean Version** and **Raw Spoken Transcript** side-by-side, paste or copy either version, or re-polish transcripts with Gemini (`Smart Clean`, `Crisp AI Agent Prompt`, or `Concise Bullet List`).
- **Paste Last Clean Dictation**: Immediately paste your most recent cleaned dictation into the focused application.
- **Restart Glass Overlay Helper**: Restart the background native glass overlay helper process if you ever want to reset it.

## Features

- **Floating Translucent Glass Live Overlay**:
  - Uses a non-activating macOS `NSPanel` that floats above any desktop space or fullscreen window while your typing cursor stays focused in your active app.
  - Displays a live reactive audio waveform, recording timer, and real-time streaming captions while you speak.
  - Pre-buffers `AVAudioEngine` 16 kHz PCM audio from millisecond zero during the WebSocket handshake so opening words are never clipped.
- **Smart Filler-Word & Self-Correction Cleanup**:
  - Streams directly to `gemini-transcribe-live-1` in `SMART` mode to strip conversational filler words (*"um"*, *"uh"*, *"like"*), resolve mid-sentence self-corrections, and apply clean punctuation and list formatting.
  - Includes an automatic synchronous WAV fallback (`gemini-transcribe-1` / `gemini-3.5-flash-lite`) if a live WebSocket connection drops before finalization completes.

## Requirements

- **macOS 14.0+**
- **Google Gemini API Key** from [Google AI Studio](https://aistudio.google.com/apikey)

## Getting Started

1. Open **GCP Voice Dictate** in Raycast and paste your **Gemini API Key** when prompted.
2. Open **Raycast Settings → Extensions → GCP Voice Dictate** and assign a global hotkey to **Toggle Dictate** (for example `⌥ + Space` or `⌘ + ⇧ + D`).
3. Press your hotkey once to start speaking (or press `Esc` to cancel cleanly). Press the hotkey again (or `⌘ + Return`) to finalize and auto-paste the cleaned transcript at your cursor.
4. Grant **Microphone** permission to **Raycast** when prompted on first launch, and ensure **Raycast** is enabled under **System Settings → Privacy & Security → Accessibility** so cleaned text pastes directly at your cursor.
