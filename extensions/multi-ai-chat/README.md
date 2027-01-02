# Multi AI Chat

Open one prompt in ChatGPT, Claude, Grok, Perplexity, and Gemini from Raycast. Multi AI Chat opens each selected provider in your browser with the prompt included in its query URL, or typed into the page for Grok and Gemini, letting you use your existing browser sessions without configuring API keys.

This extension is designed for comparing or delegating work across separate provider websites. It does not combine responses inside Raycast or call model APIs directly.

## Why Multi AI Chat?

- Open the same prompt on several provider websites in one action.
- Reuse existing browser sessions without API keys or a Raycast AI subscription.
- Save parameterized prompt templates and launch them from Raycast Quicklinks.

## Commands

### Multi AI Chat

Enter a prompt, choose how many tabs to open for each provider, and open the chats. Each provider can be set from zero (off) to five tabs. Every provider defaults to one tab except Gemini, which is off by default.

Tabs open sequentially in this order:

1. ChatGPT
2. Claude
3. Grok
4. Perplexity
5. Gemini

If one tab fails to open, the extension records the failure and continues with the remaining tabs.

Gemini can't take a prompt from its URL, so after a Gemini tab opens, the extension types the prompt and sends it. Grok gets the prompt typed too, but sends it only when **Auto-send Grok prompts** is enabled. This requires Ardia with its **Command Line** plugin on, or Google Chrome, Vivaldi, Brave, or Microsoft Edge with **Allow JavaScript from Apple Events** enabled (see [Grok](#grok)). In other browsers, the Gemini tab opens and you paste the prompt yourself, and the Grok prompt is copied to the clipboard for you to paste.

### Saved Prompts

Saved prompts sync automatically between Macs signed into the same iCloud
Drive account. Each prompt is stored separately under
`iCloud Drive/Raycast/Multi AI Chat/Presets` so unrelated edits do not create a
shared-file conflict. Deletions are synchronized as tombstones to prevent an
older Mac from restoring a removed prompt.

If iCloud is unavailable, saved prompts remain usable on this Mac. You can
create, edit, run, and delete them locally; a notification identifies changes
whose iCloud sync is pending. Synchronization is retried the next time you use
Saved Prompts. Simultaneous edits to the same prompt on different Macs are
resolved to one version rather than merged.

Search, run, create, edit, and delete reusable prompt templates. A saved prompt stores:

- A name
- A prompt template
- The number of tabs to open for each provider
- Optionally, the browser to open them in
- Optionally, ChatGPT and Gemini options and a hotkey label shown in the list

Add named arguments with braces, such as:

```text
Summarize the latest developments in {topic} for an audience of {audience}.
```

Each unique argument becomes a field when the saved prompt runs. Repeated arguments reuse the same value.

The reserved `{browser-url}` placeholder is filled automatically with the URL of the focused browser tab, so it never asks for input. When Ardia is frontmost, it reads the active web page directly from a regular window. Other browsers require the [Raycast browser extension](https://www.raycast.com/browser-extension). For example, with a Quicklink hotkey you can send the market you are viewing to several chats at once:

```text
Estimate the probability of the outcome of this market: {browser-url}
```

Saved prompts that open ChatGPT can also pick a ChatGPT model (Instant, Thinking, or Pro) and open a temporary chat that stays out of your ChatGPT history. These options use ChatGPT's undocumented `model` and `temporary-chat` URL parameters, so ChatGPT may change or ignore them.

A saved prompt can also choose ChatGPT's reasoning level (Instant, Medium, High, Extra High, or Pro). After the tab opens, the extension sets the level on chatgpt.com and sends the prompt. ChatGPT's level slider also switches between Instant, Thinking, and Pro, so a level takes precedence over the model's variant: for example, the GPT-6 Pro model with the High level is sent at High, not with Pro. This works in Ardia with its **Command Line** plugin on, or in Chrome, Vivaldi, Brave, or Edge with **Allow JavaScript from Apple Events** enabled (see Grok below). If the level can't be set, the prompt is still sent with ChatGPT's current level and Raycast shows a warning.

Saved prompts that open Gemini can turn on Deep research. The extension turns it on before sending, so Gemini replies with a research plan for you to start. If Deep research can't be turned on, the prompt is typed but left unsent.

ChatGPT only prefills prompts opened from a link. Enable **Auto-send ChatGPT prompts** in the extension preferences to also send prompts that keep ChatGPT's current reasoning level, in every command that opens prompts. It has the same browser requirements.

You can also create a Raycast Quicklink for a saved prompt. Saved prompts without arguments open the configured chats directly from their Quicklinks; saved prompts with arguments open a form first. Raycast LocalStorage remains the offline cache for synced prompts.

### Agent Bridge

Lets AI agents on your Mac, such as Claude Code or Codex, list, create, edit, duplicate, delete, and run saved prompts, or open a one-off prompt. It runs in the background and isn't meant to be opened by hand.

An agent writes a request file to the extension's support directory and opens the command's deeplink with `launchType=background` and the request ID. The command writes the result next to the request, and the agent deletes the files. Raycast asks for confirmation the first time; always allowing it lets any app on your Mac that can write to that directory use the command. A link alone can't run anything, because the request itself is never in the URL.

To send a request:

1. Pick a new lowercase UUID as the request ID, such as `0b6f3c2e-8d1a-4e47-9a51-2f6c1d9e7b30`.
2. Write the request to `~/Library/Application Support/com.raycast.macos/extensions/multi-ai-chat/agent-bridge/<id>.request.json`, creating the folder if needed:

   ```json
   { "action": "run", "input": { "id": "<saved prompt ID>", "arguments": { "topic": "solar power" } } }
   ```

3. Open `raycast://extensions/matheuscoelho3006/multi-ai-chat/agent-bridge?launchType=background&context=<context>`, where `<context>` is the URL-encoded JSON `{"requestId":"<id>"}`.
4. Wait for `<id>.response.json` in the same folder. It holds `{"ok": true, "result": ...}` or `{"ok": false, "error": "..."}`. Then delete `<id>.request.json`, `<id>.running.json`, and `<id>.response.json` if they remain.

Send one request at a time: a new background launch ends a request that is still running.

| Action | Input |
| --- | --- |
| `list` | None. Returns every saved prompt with its `deeplink`, plus the supported services, browsers, and ChatGPT options |
| `create` | `name`, `template`, and optionally `serviceCounts`, `chatgpt`, `gemini`, `browser`, `hotkey` |
| `update` | `id` and the fields to change |
| `duplicate` | `id` and any fields to change in the copy |
| `delete` | `id` |
| `run` | `id`, `arguments` with a value for each placeholder, and optionally `browser` for this run |
| `open` | `prompt`, `serviceCounts` such as `{"chatgpt": 1, "gemini": 1}`, and optionally `browser` |

## Browser Preference

By default, tabs open in your system browser. You can select one of these browsers in the extension preferences:

- Google Chrome
- Safari
- Vivaldi
- Arc
- Ardia
- Brave
- Microsoft Edge
- Firefox
- ego lite

A saved prompt can choose its own browser, which overrides this preference. Automatic typing and sending work only in the browsers listed under [Grok](#grok).

The selected browser must be installed. Provider authentication is handled by the browser, so you may need to sign in to the provider websites before using the extension.

## Privacy and Delivery

Query URLs open or prefill prompts depending on the provider. Some providers, such as Grok, may ask you to confirm before sending the message. Opening a tab does not guarantee immediate submission.

The complete prompt is placed in the `q` query parameter of the ChatGPT, Claude, and Perplexity URLs. For Grok and Gemini, it is typed into the page instead. As a result, prompts may be retained in browser history, synced between devices, logged by network infrastructure, or handled according to each provider's policies. Avoid sending secrets or sensitive information unless you accept those risks.

Multi AI Chat does not use API keys or response inspection, uses the clipboard only when a prompt can't be typed into Grok, and uses AppleScript only when reading a focused Ardia URL for `{browser-url}`, when ChatGPT auto-send is enabled, a saved prompt sets a ChatGPT reasoning level, or a prompt opens Grok or Gemini. For ChatGPT, Grok, and Gemini, it records the IDs of your open browser tabs before opening new ones and acts only on tabs opened afterwards: for ChatGPT, those whose draft matches the prompt; for Grok and Gemini, those loaded from the URLs it opened, each with a unique fragment, replacing any draft the provider restored there. A successful operation means the browser accepted the request to open a tab; it does not verify that a provider started or completed a response.

The extension does not truncate prompts locally. Browser and provider URL-length limits may still apply.

### Grok

Grok shows an error page instead of the chat for long links and asks you to confirm prompts opened from a link, so the extension opens Grok without the prompt and types it into Grok's message box, as written, including Markdown. With **Auto-send Grok prompts** enabled in the extension preferences, it then clicks **Send**; otherwise the prompt is left for you to send. If a tab can't be typed in within 30 seconds, or the browser isn't supported, the extension copies the prompt to the clipboard and shows a notification asking you to paste it (⌘V).

Typing requires Google Chrome, Vivaldi, Brave, Ardia, or Microsoft Edge as the selected browser. Ardia needs its **Command Line** plugin turned on in **Settings › Plugins**, because its Apple Events JavaScript is blocked on ChatGPT, Grok, and Gemini. The other browsers need **Allow JavaScript from Apple Events** enabled. For Chrome, go to **View › Developer**. In Vivaldi, go to **Settings › Privacy › Apple Events**. macOS also asks you to allow Raycast to control the browser. Enabling that browser setting lets any app with Automation permission run JavaScript on the sites you are signed in to.

## Supported Platforms

Multi AI Chat supports macOS.
