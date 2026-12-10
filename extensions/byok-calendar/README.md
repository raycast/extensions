# BYOK Natural Language Calendar

Create macOS & Google Calendar events from natural language on **Raycast Free** using **your own LLM API key** — OpenAI, Anthropic, Google Gemini, OpenRouter, or any local/custom OpenAI-compatible endpoint like Ollama.

Events are written natively through macOS **EventKit**, so any Google, iCloud, or Exchange calendar enabled in **System Settings → Internet Accounts** syncs two-way automatically with zero Google Cloud OAuth setup.

![BYOK Natural Language Calendar Demo](media/demo.gif)

---

## Adaptive Visual Confirmation

Instead of dropping you into a wall of form fields, **Create Calendar Event** lands directly on a zero-input visual preview tailored to the event — with real calendar context, conflict detection, and one-keystroke adjustments.

### 7-Day Week View
Events within the current week appear on a stationary hour grid alongside your existing schedule, so nudging times glides the event smoothly along the axis without reorienting.

![7-Day Week View](metadata/byok-calendar-1.png)

### Multi-Day & Target Month Views
Multi-day spans and dates further out automatically switch to a full month layout with range pills and an existing-event heads-up.

![Multi-Day Span View](metadata/byok-calendar-2.png)

### Today Timeline
Same-day events render on a focused timeline with a live `NOW` marker, relative countdown, and nearby events for the day.

![Today Timeline View](metadata/byok-calendar-3.png)

> Also adapts automatically for **Conflict Warnings** (hatched overlap + one-key snap to the next free slot), **Timezone Conversions**, **Overnight Midnight Bridges**, **Ambiguous Relative Dates**, and **12-Month Horizons**.

---

## Commands

| Command | Description |
| --- | --- |
| **Create Calendar Event** | Type natural language (or pass it inline as an argument) to preview on an adaptive calendar visual, nudge with arrow shortcuts or clickable **Quick Adjust** pills, and press `↵` to save. |
| **Quick Create Calendar Event** | One-shot no-view command for instant creation straight from Raycast root search (pairs great with a short alias like `qe`). |
| **Create Event from Selected Text** | Parses highlighted text from any app into the visual confirmation view. If nothing is selected, prefills clipboard text into the prompt box for review before sending. |

---

## Confirmation Keyboard Controls

Every adjustment is available both via keyboard and as clickable **Quick Adjust** pills in the sidebar:

| Shortcut | Day / Week / Conflict | Month / Multi-Day / Horizon |
| --- | --- | --- |
| `↵` | Save event to calendar | Save event to calendar |
| `⌥ ←` / `⌥ →` | Move ±1 day *(or snap alternate date)* | Move ±1 day *(or snap alternate date)* |
| `⌥ ↑` / `⌥ ↓` | Shift ±30 minutes *(stationary axis)* | Move ±1 week |
| `⌘ ↑` / `⌘ ↓` | Jump ±1 week *(morphs into Month)* | Jump ±3 months *(morphs into Horizon)* |
| `⌘ ←` / `⌘ →` | Step ±1 day | Jump ±1 month |
| `⌘ ⇧ ←` / `⌘ ⇧ →` | Shrink / extend multi-day span (±1d) | Shrink / extend multi-day span (±1d) |
| `⌘ ⇧ ↑` / `⌘ ⇧ ↓` | Shorten / extend duration (±15m) | — |
| `⌘ S` | Snap to next free slot *(on conflict)* | — |
| `⌘ L` | Switch target calendar | Switch target calendar |
| `⌘ ⇧ A` | Toggle All-Day / Timed | Toggle All-Day / Timed |
| `⌘ E` | Open full Edit Form | Open full Edit Form |

---

## Setup

### 1. Sync your calendar on macOS
Open **System Settings → Internet Accounts** (Google, iCloud, or Exchange) and ensure **Calendars** is enabled.

### 2. Configure your BYOK provider & key
Open **Raycast Settings → Extensions → BYOK Natural Language Calendar** and pick your provider. Leave **Model** on **Provider Default (Recommended)** — no model string typing required:

| Provider | Default Model | Notes |
| --- | --- | --- |
| **OpenAI** | `gpt-6-luna` | Fast & low-cost (`reasoning_effort: "none"`) |
| **Google Gemini** | `gemini-2.5-flash-lite` | Ultra-fast parsing |
| **Anthropic (Claude)** | `claude-haiku-4-5` | Fast Claude preset |
| **OpenRouter** | `openai/gpt-6-luna` | Supports OpenAI, Gemini, Claude & custom slugs |
| **Custom (Ollama, Groq, etc.)** | `llama3.2` | Local `http://localhost` or any `https://` OpenAI-compatible API |

You can also choose any model preset from the dropdown, supply a **Custom Model Override**, and set a **Default Calendar Name** (e.g. `Personal` or `Calendar (Google)` if you have matching names across accounts).

### 3. Grant Calendar access
On first run, macOS will prompt to allow Raycast to access Calendars. If you grant permission later in **System Settings → Privacy & Security → Calendars**, press `⌘ ⇧ C` inside the extension to reload calendars immediately.

---

## Privacy & Security

- **Scoped Keychain storage:** Each LLM provider has its own Raycast password field so switching providers never sends one provider's key to another endpoint.
- **Transport safety:** Custom non-localhost base URLs require `https://`.
- **No silent clipboard uploads:** **Create Event from Selected Text** never sends clipboard text to an LLM without showing it in the prompt box for confirmation first.
