# BYOK Natural Language Calendar

Create macOS & Google Calendar events from natural language on **Raycast Free** using **your own LLM API key** (OpenAI, Anthropic, Google Gemini, OpenRouter, or any local/custom OpenAI-compatible endpoint like Ollama).

Events are written natively via macOS **EventKit**, so any Google, iCloud, or Exchange calendar enabled in **System Settings → Internet Accounts** syncs two-way automatically with zero Google Cloud OAuth setup.

## Commands

1. **Create Calendar Event** — Type a natural-language prompt (or pass it inline as an argument) and land directly on a **zero-input visual confirmation** preview (same-day timeline, 7-day week grid, conflict overlap detector, target month grid, multi-day/cross-month span, overnight midnight bridge, timezone conversion, or 12-month horizon). Press `↵` to save immediately, nudge in place with keyboard shortcuts (`⌥←/→` ±1 day / snap alternates, `⌥↑/↓` ±30m in Day/Week or ±1 week in Month, `⌘↑/↓` big jump ±1 week into Month or ±3 months into 12-Month Horizon, `⌘←/→` grid step or ±1 month, `⌘⇧←/→` multi-day span, `⌘⇧↑/↓` ±15m duration, `⌘S` snap to next free slot on conflict, `⌘L` switch calendar), click any **Quick Adjust** pill, or press `⌘E` for the full edit form.
2. **Quick Create Calendar Event** — Instant no-preview command for one-shot creation straight from Raycast root search (pair with an alias like `qe`).
3. **Create Event from Selected Text** — Grabs highlighted text from any app and opens the visual confirmation preview. If nothing is selected, prefills clipboard text into the prompt box for your confirmation (never silently uploads clipboard contents).

## Setup

### 1. Sync your calendar on macOS
Open **System Settings → Internet Accounts** (e.g. Google or iCloud) and make sure **Calendars** is enabled.

### 2. Configure your BYOK API key & model
Open Raycast → **Settings → Extensions → BYOK Natural Language Calendar**:
- **LLM Provider:** OpenAI, Anthropic (Claude), Google Gemini, OpenRouter, or Custom OpenAI-Compatible (e.g. Ollama).
- **Model:** Leave on **Provider Default (Recommended)** — no typing required:
  - OpenAI → `gpt-6-luna` (fast & cheap, runs with `reasoning_effort: "none"`)
  - Google Gemini → `gemini-2.5-flash-lite`
  - Anthropic → `claude-haiku-4-5`
  - OpenRouter → `openai/gpt-6-luna`
  - Custom → `llama3.2`
  - Or choose any preset from the dropdown or enter a **Custom Model Override**.
- **Scoped API Keys:** Each provider has its own Keychain password field so switching providers never leaks keys across endpoints. Non-localhost custom URLs require `https://`.
- **Default Calendar Name:** e.g. `Personal`, `Work`, or `Calendar (Google)` (use `"Title (Source)"` if you have duplicate calendar names across accounts).

### 3. Grant Calendar access (first run)
On first run, macOS will ask to allow Raycast to access Calendars. If you need to retry after granting access in **System Settings → Privacy & Security → Calendars**, press `⌘⇧C` inside the extension.
