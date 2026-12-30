# Advanced Speech to Text Extension for Raycast

Convert speech to text on macOS using either **Google Gemini Live** (with a non-activating floating translucent glass live-caption overlay and zero external CLI dependencies) or **OpenAI** (`GPT-4o Transcribe` and `Whisper-1` via `SoX`).

![Floating Translucent Glass Live Overlay](./media/glass-overlay-showcase.png)

## ✨ Key Features

- **Floating Translucent Glass Live Overlay (Google Gemini)**:
  - Uses a non-activating macOS `NSPanel` that floats above fullscreen terminals, IDEs, and browsers without stealing cursor focus.
  - Streams 16 kHz PCM audio directly from native `AVAudioEngine` (no `sox` required) with 0 ms opening-word pre-buffering, a live reactive waveform, and real-time streaming captions.
  - Automatically removes filler words (*"um"*, *"uh"*, *"like"*), resolves mid-sentence self-corrections, and supports optional in-overlay Raw vs. Clean review before pasting.
- **OpenAI Instant Dictation & Smart Formatting**:
  - Record inside Raycast via `SoX` and transcribe with `gpt-4o-transcribe` or `whisper-1`.
  - Format transcriptions into customizable **Email**, **Slack**, or **Report** templates.
- **Unified Recording History**:
  - Search, copy, paste, or re-polish live Gemini Clean/Raw dictations (into Smart Clean, Crisp AI Agent Prompt, or Bullet List) alongside OpenAI `.wav` recordings in one place.

## 🚀 Available Commands

### Dictate
- **Function**: Record audio via `SoX` in Raycast and auto-transcribe with OpenAI (`gpt-4o-transcribe` or `whisper-1`), with optional Email, Slack, or Report formatting.

### Toggle Live Glass Dictate
- **Function**: Start or stop live Google Gemini (`gemini-transcribe-live-1`) voice dictation in a floating translucent glass overlay without leaving your active app, then auto-paste or review the cleaned transcript.
- **Tip**: Assign a global hotkey (e.g., `⌥ + Space` or `⌘ + ⇧ + D`) in Raycast Settings → Extensions → Advanced Speech to Text. Press `Esc` while speaking to cancel cleanly, or `⌘ + Return` (or your hotkey again) to finish.

### Recording History
- **Function**: Browse, filter, paste, copy, delete, or re-polish both live Gemini Clean/Raw dictations and OpenAI audio recordings.

### Paste Last Clean Dictation
- **Function**: Immediately paste your most recent cleaned live dictation into the active application.

### Restart Glass Overlay Helper
- **Function**: Stop and reset any active glass overlay helper session so the next live dictation starts fresh (the helper launches on demand during dictation and exits automatically as soon as the session closes or if Raycast quits).

## 🚀 Setup & Installation

You can configure **either** Google Gemini, OpenAI, or both in **Raycast Settings → Extensions → Advanced Speech to Text**:

### Option 1: Google Gemini Live Glass Overlay (No `SoX` Required)

1. Create a **Gemini API Key** in [Google AI Studio](https://aistudio.google.com/apikey) and paste it into **Google Gemini API Key** (`Toggle Live Glass Dictate` and AI Re-Polish work on both the free tier and pay-as-you-go plans — see [Gemini API Pricing](https://ai.google.dev/gemini-api/docs/pricing)).
2. Assign a hotkey to **Toggle Live Glass Dictate**.
3. On first launch, allow **Microphone** access for **Raycast**, and ensure **Raycast** is enabled under **System Settings → Privacy & Security → Accessibility** so cleaned text pastes directly at your cursor.

### Option 2: OpenAI Dictate (`GPT-4o Transcribe` / `Whisper-1`)

1. **Install SoX**:
   ```bash
   brew install sox
   ```
2. Create an API key on the [OpenAI Platform](https://platform.openai.com/api-keys) and paste it into **OpenAI API Key** (OpenAI transcription and formatting require pay-as-you-go API credits — see [OpenAI API Pricing](https://openai.com/api/pricing/)).
3. Run **Dictate** in Raycast, speak, and press `Enter` to transcribe (or choose Email, Slack, or Report formatting).

## 🎯 Custom Prompt Configuration (OpenAI Formatting)

In Extension Preferences, you can customize the prompts used by the **Dictate** command for:
- **Custom Email Prompt**
- **Custom Slack Prompt**
- **Custom Report Prompt**

And for **Google Gemini Live**, you can customize:
- **Live Overlay Finish Action** (`Auto-Paste Clean Version Immediately` or `Review in Glass Overlay First`)
- **Live Cleanup Mode** (`Smart Clean`, `Smart + AI Agent Prompt Polish`, or `Verbatim`)
- **Custom Vocabulary** (comma-separated technical terms, brand names, or project jargon)
