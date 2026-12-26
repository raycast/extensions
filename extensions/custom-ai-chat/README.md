# Custom AI Chat

Chat with OpenAI-compatible models right from Raycast, with or without an API key — use a cloud provider, local server, or proxy, keep every conversation's context separate, summarize, explain, rewrite, fix writing, or translate selected text, test connections, track usage, and monitor model health with dashboard widgets.

Bring your own model, pay your own provider, and stay in control of your data.

![Custom AI Chat — model status and usage widgets](media/custom-ai-chat.png)

## What You Can Do

- **Chat with any OpenAI-compatible model** — cloud providers, local servers, or proxies you point it at
- **Use an API key or not — your choice** — bring your own key for providers that need one, connect to a local server or proxy that doesn't, and reuse any key already configured for another model; each model can have its own key or share one
- **Keep conversations separate** — each chat remembers its own context; pick up where you left off
- **Switch between list and detail views** — browse all chats in a list or focus on a single conversation; toggle anytime with ⌘⇧V, and pick which view opens by default
- **Switch models on the fly** — group models by provider and change them with one click
- **Stream responses** — watch answers appear in real time, and stop generation anytime
- **Test model connectivity** — run a quick connection test per model or across a whole group; results are cached (validity window is configurable) and shown next to each model
- **Track usage** — requests and tokens are counted per model, used for sorting groups and shown in the widgets
- **Dashboard widgets** — two Root Search widgets: Model Availability (availability ring + usage) and Usage by Provider (per-provider group status), both configurable and clickable
- **Work on selected text** — **AI Summarize**, **AI Explain**, **AI Rewrite**, **AI Fix Writing**, and **AI Translate** show streaming results in a detail view; **AI Translate in Place**, **AI Rewrite in Place**, and **AI Fix Writing in Place** replace the selection directly in the original app
- **Configure all commands in one place** — **Manage Commands** lets you set Ask AI's layout and launch behavior, and configure the model, languages, prompt, and optional **Auto Copy Result** for commands that display results

## Commands

### Multi-turn Chat

| Command | What it does |
| --- | --- |
| **Ask AI** | Ask questions in separate, saved conversations with their own context. Launch without a question to type in Raycast, or pass one with the optional `prompt` argument to send it right away. In **Manage Commands**, enable **Include Selected Text** to also attach the current selection to argument questions, **Auto Copy Result** to copy each answer automatically, and **Conversation Retention** to prune old conversations on launch (7/30/90 days or Never). |

### Selected Text

Select text in any app, then run one of these commands. Panel commands show the result in a detail view with **Copy \<Result\>** (e.g. `Copy Translation`, default action), **Regenerate**, **Replace Selected Text**, and **Cancel**. In-place commands have no panel and replace the selection directly; all replacements re-check the original app and selected text before writing.

| Command | What it does | Configurable in Manage Commands |
| --- | --- | --- |
| **AI Summarize** | Summarize the selected text | Prompt, Model, Auto Copy Result |
| **AI Explain** | Explain the selected text in simple terms | Prompt, Model, Auto Copy Result |
| **AI Translate** | Translate the selected text | Primary and Secondary Languages, optional `language` argument for one run, extra Prompt, Model, Auto Copy Result |
| **AI Rewrite** | Rewrite for clarity while preserving meaning | Prompt, Model, Auto Copy Result |
| **AI Fix Writing** | Correct spelling, grammar, and punctuation | Prompt, Model, Auto Copy Result |
| **AI Translate in Place** | Replace the selection with its translation | Shares languages, prompt, and model with **AI Translate** |
| **AI Rewrite in Place** | Replace the selection with a rewritten version | Shares prompt and model with **AI Rewrite** |
| **AI Fix Writing in Place** | Replace the selection with the corrected version | Shares prompt and model with **AI Fix Writing** |

### Management & Widgets

| Command | What it does |
| --- | --- |
| **Manage Models** | Add, edit, and delete models in `providers.yaml`; test connections individually or all at once |
| **Manage Commands** | Configure Ask AI and every selected-text command in one place, including layout, launch behavior, prompts, languages, models, auto-copy, and shared settings |
| **Model Availability** / **Usage by Provider** | Two Root Search widgets showing model health and usage, with configurable click actions |

## Installation

Install **Custom AI Chat** from the Raycast Store. No account or signup is needed — the extension works with whatever models you connect.

## Quick Start

1. **Open the extension.** Search for `Ask AI` in Raycast. To type your question before opening, press **Tab** to jump into the "Ask a Question" input — then type it and press Enter. (You can also press Enter first and ask from the extension's own search bar.)
2. **Add a model.** On your first run you'll be taken to the Add Model form. Fill in:
   - **Base URL** — e.g. `https://api.example.com/v1` or `http://localhost:xxx/v1` for a local model
   - **API Key** — optional: enter a key if your endpoint needs one, otherwise leave it empty
   - **Model ID** — e.g. `gpt-6.3-astra` or `llama3.2`
3. **Save, then ask a question.** Type your question in the search bar and press Enter. The answer streams in, and your chat is saved automatically.

That's it. To add more models, open **Manage Models** and use **Add Model** (⌘N) — models sharing the same Base URL are grouped together.

## Common Workflows

**Keep multiple threads going.** Each conversation is independent. Use ↑/↓ to browse them; the one you used most recently stays at the top. Start a fresh one with ⌘N.

**Browse all chats or focus on one.** The extension has two views: a list of all conversations and a detail view of a single chat. Press ⌘⇧V (Toggle View) to switch between them anytime. Set **Default Layout** for Ask AI in Manage Commands to All Chats, Single Chat, or Last used.

**Connect to a local server or proxy.** Point the Base URL at any OpenAI-compatible local server or proxy. Leave the API Key empty if it needs no credentials, or fill it in if it does — either way, nothing leaves your machine unless you choose a remote endpoint.

**Regenerate a reply.** Open the Action Panel and choose **Regenerate Response** to retry the last question with the current model.

**Check which models work.** Press ⌘⇧T (or choose **Test All Connections**) to test every model and refresh the cached results. A green mark means reachable, red means failed; results expire after the configured validity window and are re-tested automatically when stale.

**Keep conversations under control.** In **Manage Commands**, edit **Ask AI** and set **Conversation Retention** to 7, 30, or 90 days to delete conversations that haven't been updated within that period the next time Ask AI opens. The default is **Never**, so existing history is kept. Usage statistics are not affected.

**Ask about text you've selected.** In **Manage Commands**, edit **Ask AI** and turn on **Include Selected Text** (off by default). Then select text in an app, run **Ask AI** and enter your question in the argument bar — the conversation opens with that text as context, and you can keep asking follow-ups. If nothing is selected, Ask AI still works with just your question. Launching Ask AI without a question never reads the selection or sends a message.

**Work on text you've selected.** Select text in any app and run **AI Summarize**, **AI Explain**, **AI Rewrite**, **AI Fix Writing**, or **AI Translate** to see a streaming result in a detail view, with actions to copy the result (default), replace the selected text, regenerate, or cancel. Edit each command's prompt or model in **Manage Commands**. For **AI Translate in Place**, **AI Rewrite in Place**, and **AI Fix Writing in Place**, the result replaces the selection directly without a panel. Every replacement re-checks the original app and selected text, so a changed selection is never overwritten. Translate, Rewrite, and Fix Writing each share their settings between the panel and in-place versions.

**Copy answers automatically.** In **Manage Commands**, turn on **Auto Copy Result** for Ask AI or any panel command to copy each generated result to the clipboard as soon as it finishes (off by default). In-place commands already replace the selection, so they don't need this option.

**Pick a target language for one translation run.** **AI Translate** shows the original above the streaming translation. Pass a target language as an argument to override the configured languages for that run; otherwise the Primary and Secondary languages set in **Manage Commands** apply.

## Widgets

Two widgets can be added from **Manage Widgets** in Root Search:

- **Model Availability** — a ring showing the fraction of models currently available, with a configurable subtitle (tokens, requests, both, or nothing).
- **Usage by Provider** — one status bar per provider group, sortable by recent use, request count, tokens, name, or config order.

Both widgets have an **On click** preference: test connections, open Ask AI, open Manage Models, or do nothing. Stale results dim the ring/status so you can see when a re-test is due.

## Keyboard Shortcuts

| Action                     | Shortcut     |
| -------------------------- | ------------ |
| Send message               | Enter        |
| Stop generation            | ⌃C           |
| New conversation           | ⌘N           |
| Delete conversation        | ⌃X           |
| Toggle list/detail         | ⌘⇧V          |
| Test all connections       | ⌘⇧T          |
| Add model                  | ⌘N           |
| Delete model               | ⌃X           |
| Test connection            | ⌘T           |
| Rename groups              | ⌘⇧R          |
| Open Ask AI (from manager) | ⌥A           |
| Regenerate response        | Action Panel |

## FAQ

**Do I need a paid API key?**
Not necessarily. You can point the extension at a local server or proxy that needs no key, or bring a key from any provider you already have an account with. A key is only needed if your chosen endpoint requires one.

**Where are my models and keys stored?**
Locally, in a `providers.yaml` file on your Mac — the same file Raycast AI uses. Your keys are only sent to the provider you configure, never to any other service.

**Why a config file instead of settings in Raycast?**
Using Raycast's native `providers.yaml` means the same models work in both Raycast AI and this extension — one file, no duplication. You can edit models through the extension, so you rarely need to touch the file by hand.

**Can I use a different config file?**
Yes. In the extension details you'll see two settings: **Custom Config File** lets you pick a file, and **Config File Path** shows the default path (you can edit it too). If you pick a custom file, that wins; otherwise the path is used.

**What if my config file is broken?**
The extension shows a setup page where you can open the file, fix it, and retry. It won't overwrite a broken file without your say-so.

**Are my conversations sent anywhere?**
Only to the model provider you chose, as part of your chat. Conversations are saved locally on your Mac. Closing the window stops generation.

**How do connection tests work?**
A test sends a tiny non-streaming request to each model and caches the result locally. In Manage Models you can test one model (⌘T) or all of them (⌘⇧T). Results are shown as green (reachable) / red (failed) and are re-tested automatically once stale. Set the validity window with **Connection Test Validity** in the extension preferences.

**What do the widgets show?**
Model Availability shows the fraction of models currently available plus usage; Usage by Provider lists each provider group with its own health bar. Stale test results dim the display. Use each widget's **On click** preference to test connections or jump straight into Ask AI / Manage Models.

**How do I choose the translation language?**
Open **Manage Commands** and edit **AI Translate** (or **AI Translate in Place** — both share the same settings). Set a **Primary Language** and an optional **Secondary Language** for two-way translation, or leave the secondary empty to always translate into the primary. You can also pass a target language as an argument when launching either command to override the configured languages for that run.

**Can I change the default layout or launch behavior?**
Yes — open **Manage Commands** and edit **Ask AI** to set **Default Layout** (All Chats / Single Chat / Last used), **Launch Behavior** (last/new conversation when opened directly), and **Question Launch Behavior** (new/last conversation when a question is passed in). Extension preferences also hold the config file path and connection test validity window.

## Privacy

- Keys stay in your local `providers.yaml` and go only to your chosen provider.
- Conversations and their context are stored locally; closing the window stops generation.

## Advanced: Edit `providers.yaml` Directly

Most users don't need this — the Add Model form writes the file for you. If you prefer to edit it by hand, the default location is `~/.config/raycast/ai/providers.yaml`:

```yaml
providers:
  # Endpoint that needs a key — each model gets its own key entry
  - id: cloud
    name: My Cloud Provider
    base_url: https://api.example.com/v1
    api_keys:
      model-gpt-4o: sk-your-api-key
    models:
      - id: gpt-4o
        name: GPT-4o
        provider: model-gpt-4o
      - id: gpt-4o-mini
        name: GPT-4o Mini

  # Local server or proxy that needs no key — just omit api_keys
  - id: local
    name: My Local Server
    base_url: http://localhost:xxx/v1
    models:
      - id: llama3.2
        name: Llama 3.2
```

- `id` — short identifier for the provider; `name` is what you see in the menu
- `base_url` — the API root (a trailing `/chat/completions` is removed automatically)
- `api_keys` — optional; maps a label to your key. The Add Model form creates a separate `model-<id>` entry per model so changing one key never affects another
- `models[].id` — the exact model name your provider expects; `name` is the display label
- `models[].provider` — optional; points a model at one of the `api_keys` labels. If omitted, the model uses the first non-empty key in the group. To use no key in a group that has keys, point it at an alias whose value is an empty string (`""`).
