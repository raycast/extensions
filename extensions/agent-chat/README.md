# Agent Chat

A lightweight, keyboard-first AI chat window for Raycast. Bring your own model and ask a question from anywhere without opening a browser or maintaining a chat history.

## Getting started

1. Open Agent Chat in Raycast Settings, choose a **Provider**, and enter its API key if required. Choose **Custom** to enter your own endpoint and model ID.
2. Select **Chat with AI** in Raycast, fill in its required **Question** argument, and press Return to start the chat.
3. Press Return after any completed answer to ask a follow-up, including after a summary or translation. The newest question and answer appear first; scroll down for earlier turns or choose **View Full Conversation** to read from the beginning.
4. Assign a global hotkey to Chat with AI for instant access from other applications.

Agent Chat works with OpenAI-compatible Chat Completions endpoints, including DeepSeek, OpenAI, Ollama, and compatible proxies. It does not require a Raycast AI subscription. Your provider may charge for requests.

**Automatic** keeps an existing endpoint and model. On a fresh installation it starts with DeepSeek. Choose a preset to fill in the endpoint and model, or enter a **Model ID** to override the preset.

| Provider | API endpoint | Default model ID |
| --- | --- | --- |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-flash` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| Ollama (Local) | `http://localhost:11434/v1` | `llama3.2` (must be installed locally) |
| Custom | Your provider’s base URL or full `/chat/completions` URL | Enter a model ID |

Obtain your API key from your provider and enter it in the password preference. Use trusted HTTPS endpoints for remote services. You can create additional profiles with separate endpoints, credentials, system prompts, and model parameters using **Manage AI Settings**. In **Add Model Profile**, choose a DeepSeek, OpenAI, or local Ollama preset, or enter a custom endpoint. Focus **Provider Models** to fetch the list from that endpoint, or enter a chat model ID manually.

In **Manage AI Settings → Default Provider**, select the profile to use for new chats and selection tasks. A model chosen in **Command Defaults** takes precedence, followed by a model specified in a prompt template.

For sampling, output limits, DeepSeek thinking mode, usage tracking, and pricing, select the **Extension Preferences** profile in **Manage AI Settings** and choose **Cmd+K → Edit Model Options**. For a saved profile, open **Edit Profile** first. After upgrading, check any advanced settings you previously customized. Only values still available from Raycast can be imported.

Use **Test Model Connection** in the profile or its editor to verify a short streaming reply from that model. This sends only a fixed test prompt and may incur a provider charge.

## Commands

- **Chat with AI:** Ask your own question. This command never reads selected text, even when another app has a selection.
- **Ask Selected Text:** Ask about text selected in another application.
- **Summarize, Translate, Rewrite, and Fix Writing:** Transform selected text with configurable prompts.
- **Custom Action:** Apply a saved prompt template.
- **Replace Selected Text:** Generate a result and replace the original selection only after confirmation and revalidation.
- **Manage AI Settings:** Manage model profiles and prompt templates.

For Rewrite and Fix Writing, choose **Preview Changes** after the first result to compare the original and revised text. **Replace Original Selection** checks the original app and selection again before writing; opening the preview alone changes nothing. With more than one model profile, choose **Retry with Another Model** to regenerate the latest turn without changing command defaults.

If no text is selected, most selection commands let you enter text manually. **Replace Selected Text** requires an identifiable original selection; it will not send a request without one. Keep the original application and selection unchanged during automatic replacement. Retrying or regenerating a replacement result does not automatically paste again: use Paste Response manually or start a new Replace Selected Text command.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| Return | Send, stop generation, ask a follow-up, or retry, depending on the current state |
| Control+Shift+H | Hide the window while generating and receive a content-free success or failure reminder; reopen Raycast to return to the conversation. Unavailable during automatic replacement. Exiting the command still stops the request. |
| Cmd+Shift+E | Write a multiline message |
| Cmd+Return | Send the multiline message |
| Cmd+Option+C | Copy the latest answer |
| Cmd+Shift+M | Switch model profile |
| Cmd+R | Regenerate the latest response |
| Cmd+N | Start a new conversation |
| Cmd+Shift+L | View the latest response separately |
| Cmd+K | Open actions, including message details and session usage |

## Usage and billing

The right-hand panel displays the latest model, provider-reported input/output/total tokens, estimated request cost, and session totals. A DeepSeek official account also displays its balance using the [official balance API](https://api-docs.deepseek.com/api/get-user-balance/). Refresh it manually from Actions if needed. Other endpoints may not provide a supported balance API.

Open **Edit Model Options** from the Extension Preferences profile or from a profile editor to set USD prices per million tokens. Supported official DeepSeek models fall back to published off-peak/peak price estimates when no custom prices are provided. These are estimates, not invoice amounts. See [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing/). Usage that the endpoint does not report is marked unavailable instead of counted as free. Session totals include request attempts, including regeneration and failed requests, with coverage counts where usage or pricing is incomplete.

## Privacy

Conversations, selected text, and usage statistics are kept in memory, not persisted as chat history. Provider-separated reasoning text is discarded as it arrives; the UI only shows a Thinking… status until answer text starts streaming. Model profiles, the default provider choice, and prompt templates use Raycast's encrypted local storage. The key entered in Extension Preferences uses a Raycast password preference. Chat content is sent only to the configured model endpoint. For official DeepSeek configurations, the extension also calls the provider's balance API without sending messages. Switching to a different endpoint after a request requires confirmation before saved questions or conversation context can be sent to that service, even if the first request failed or was stopped. HTTP redirects are not followed. There is no analytics or telemetry in the extension.

If an official endpoint requires a key and none is configured, the extension keeps the pending input local. Add the key, choose **Reload Model Settings**, then send when ready. Reloading does not send the input or replace selected text.
