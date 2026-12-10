# Agent Chat

A lightweight, keyboard-first AI chat window for Raycast. Bring your own model and ask a question from anywhere without opening a browser or maintaining a chat history.

## Getting started

1. Open Agent Chat in Raycast Settings and set your API endpoint, model ID, and API key if required.
2. Launch **Chat with AI**, type a question, and press Return.
3. Press Return again after the answer to ask a follow-up. The conversation stays in the same native window.
4. Assign a global hotkey to Chat with AI for instant access from other applications.

Agent Chat works with OpenAI-compatible Chat Completions endpoints, including DeepSeek, OpenAI, Ollama, and compatible proxies. It does not require a Raycast AI subscription. Your provider may charge for requests.

| Provider | API endpoint | Model ID |
| --- | --- | --- |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-flash` or `deepseek-v4-pro` |
| OpenAI | `https://api.openai.com/v1` | A model available to your account |
| Ollama | `http://localhost:11434/v1` | A locally installed model |
| Other compatible service | Your provider's base URL | Your provider's model ID |

Obtain your API key from your provider and enter it in the password preference. Use trusted HTTPS endpoints for remote services. You can create additional profiles with separate endpoints, credentials, system prompts, and model parameters using **Manage AI Settings**.

## Commands

- **Chat with AI:** Start a multi-turn conversation with streaming Markdown.
- **Ask Selected Text:** Ask about text selected in another application.
- **Summarize, Translate, Rewrite, and Fix Writing:** Transform selected text with configurable prompts.
- **Custom Action:** Apply a saved prompt template.
- **Replace Selected Text:** Generate a result and replace the original selection only after confirmation and revalidation.
- **Manage AI Settings:** Manage model profiles and prompt templates.

If no text is selected, enter text manually. Keep the original application and selection unchanged during automatic replacement. Retrying or regenerating a replacement result does not automatically paste again: use Paste Response manually or start a new Replace Selected Text command.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| Return | Send, stop generation, ask a follow-up, or retry, depending on the current state |
| Cmd+Shift+E | Write a multiline message |
| Cmd+Return | Send the multiline message |
| Cmd+Option+C | Copy the latest answer |
| Cmd+Shift+M | Switch model profile |
| Cmd+R | Regenerate the latest response |
| Cmd+N | Start a new conversation |
| Cmd+Down | Scroll to the latest message |
| Cmd+Shift+L | View the latest response separately |
| Cmd+K | Open actions, including message details and session usage |

## Usage and billing

The right-hand panel displays the latest model, provider-reported input/output/total tokens, estimated request cost, and session totals. A DeepSeek official account also displays its balance using the [official balance API](https://api-docs.deepseek.com/api/get-user-balance/). Refresh it manually from Actions if needed. Other endpoints may not provide a supported balance API.

Configure USD prices per million tokens for your preferred models. Supported official DeepSeek models fall back to published off-peak/peak price estimates when no custom prices are provided. These are estimates, not invoice amounts. See [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing/). Usage that the endpoint does not report is marked unavailable instead of counted as free. Session totals include request attempts, including regeneration and failed requests, with coverage counts where usage or pricing is incomplete.

## Privacy

Conversations, selected text, and usage statistics are kept in memory, not persisted as chat history. Provider-separated reasoning text is discarded as it arrives; the UI only shows a Thinking… status until answer text starts streaming. Model profiles and prompt templates use Raycast's encrypted local storage, and the default API key uses a password preference. Chat content is sent only to the configured model endpoint. For official DeepSeek configurations, the extension also calls the provider's balance API without sending messages. Switching to a different endpoint after a request requires confirmation before saved questions or conversation context can be sent to that service, even if the first request failed or was stopped. HTTP redirects are not followed. There is no analytics or telemetry in the extension.

Raycast's native Detail view does not support an embedded text editor or automatic scrolling to the latest message. Return opens a native follow-up input view; use Cmd+Down to scroll or Cmd+Shift+L to read the latest response separately.
