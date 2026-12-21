# ToneClone

**Write with AI and still sound like you.**

ToneClone learns how you write from your own emails, messages, and posts. Draft a reply, rewrite a paragraph, or turn a blog article into a LinkedIn post or a thread on X, all in your own voice.

StyleGuard removes common AI tells and your personal writing pet peeves, from overused phrases to unwanted em dashes.

Sign in with your ToneClone account to get started. Free plans available. No API key required. Works on macOS and Windows.

## Set up commands and AI tools

1. Open **Write with ToneClone** in Raycast.
2. Choose **Sign in with ToneClone**, then sign in or create an account in your browser.
3. Approve **ToneClone for Raycast** and return to Raycast.
4. **Optional: train your voice.** ToneClone creates a persona for you when you sign up. To customize it, open **Train ToneClone** in Raycast, select your persona, and paste or upload samples of your writing, such as emails or posts.

**API-key fallback:** If your account has API access, create a key at [API Keys](https://app.toneclone.ai/api-keys) and enter it in Raycast Settings → Extensions → ToneClone → **API Key (Optional)**. An entered key takes precedence over browser sign-in. Custom API URLs require a key and HTTPS. Local development servers can use HTTP on loopback. To return to browser sign-in, clear the key.

A new account may receive a trial with Pro features. Check your account’s current plan and entitlements.

## Commands

| Command                        | What it does                                                                                                     |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| ToneClone Selection Actions    | Pick Reply, Rewrite, Humanize, or Train from one menu.                                                           |
| Rewrite Selection in My Voice  | Rewrite selected text, optionally with instructions such as “shorter,” then preview, paste, or copy it.          |
| Reply to Selection             | Draft an editable reply to a selected message using your persona, instructions, and Knowledge Cards.             |
| Humanize Selection             | Remove common AI tells and your own writing pet peeves with StyleGuard, without rewriting the rest of your text. |
| Write with ToneClone           | Draft with a persona, Knowledge Cards, and reusable prompts; review and edit before copying.                     |
| Write with Browser Tab Context | Use the active browser page as context for a draft on macOS.                                                     |
| Train ToneClone                | Add writing samples by pasting text or uploading a supported file, including PDF and DOCX.                       |
| Train from Selection           | Review selected writing and upload it as a sample for a persona.                                                 |
| Train from Browser Tab         | Add a browser page as a writing sample on macOS.                                                                 |
| Manage Presets                 | Create, edit, reorder, and delete reusable prompts.                                                              |
| Manage Personas                | Open persona management in the ToneClone web app.                                                                |
| Manage Knowledge               | Create, edit, and delete Knowledge Cards.                                                                        |

### Work with selected text

Highlight text in an app and open **ToneClone Selection Actions** from Raycast. Assign it a hotkey in Raycast settings for quick access, or assign separate hotkeys to individual commands. If Raycast cannot read the selection, paste the text into the reply or training form.

- **Reply** opens the message for review. Add instructions like “Thursday works, ask for an invite” and choose **Draft Reply**. Edit or shorten the draft, then copy it into your conversation. ToneClone never sends a reply.
- **Train** opens your sample for editing. Check the persona and remove quoted messages or private details before choosing **Upload Training Content**.
- **Rewrite** and **Humanize** use **After Rewriting a Selection** in extension preferences. Choose **Preview first** to compare the original with the editable result. Replace the selection, copy the result, or press Escape to cancel. Keep **ToneClone Selection Actions** enabled for direct previews.

The default is to paste over the selection. If the source app or selected text no longer matches, ToneClone copies the result instead. Use **Copy to clipboard** when working across documents with identical text or in apps that cannot accept paste.

Rewrite Selection uses the persona remembered for the current app, then Default Persona, then the last used persona.

Humanize Selection uses Default Persona’s StyleGuard rules when configured, otherwise global rules. If an expired plan prevents resolving the saved default, it falls back to global rules and identifies that scope. Global StyleGuard does not require a paid generation plan, but the command still requires a signed-in ToneClone account. Explicitly named AI personas are never silently replaced.

### Write with Browser Tab Context

On macOS, open your latest blog post in your browser and ask ToneClone to turn it into a LinkedIn update, a tweet, or a newsletter intro. No copying and pasting required.

### Browser and selection privacy

Browser commands show the page content before sending it to ToneClone. Review the preview and remove anything private, including sensitive links. Writing includes the site hostname for context. Training uses the hostname and timestamp as the suggested sample name. You can edit it before uploading.

Turn off **Remember Last Selections** to stop remembering personas by app and site, along with Knowledge Card choices. ToneClone clears saved choices on the next connection.

## Raycast AI

Mention `@toneclone` to use **Write in My Voice**, **Rewrite Text**, **Humanize Text**, or **List Personas**. For example:

- `@toneclone write a short reply saying Thursday works`
- `@toneclone rewrite using my Work persona: [text]`
- `@toneclone humanize: [text]`
- `@toneclone which personas do I have?`

The bundled **Write in My Voice** skill guides tool selection, persona use, and fact preservation. Humanize Text uses a named persona, then Default Persona, then global rules. Always review generated content before using it.

## ToneClone MCP sign-in

The bundled [ToneClone MCP server](https://mcp.toneclone.ai/mcp) uses OAuth. Follow Raycast’s **Sign in** prompt, sign in to ToneClone in the browser, and approve **Raycast MCP Client**.

MCP has a separate browser connection from commands and the four extension tools. Commands and extension tools use direct browser sign-in, or the API Key preference when set. Use the same account for both to access the same personas and Knowledge Cards. If needed, reconnect MCP through Raycast. Do not paste OAuth tokens into the API Key field.

## Requirements

Account plan and usage limits apply. API keys remain an optional fallback for accounts with API access. Raycast AI access is required for AI tools, skills, and MCP. The two browser tab commands require macOS and the Raycast Browser Extension. This extension supports macOS and Windows.

## Troubleshooting

- **Sign-in:** Retry browser sign-in after cancellation or an expired authorization. Sign out to switch accounts; remove an entered API key in extension preferences to disconnect it. Never paste OAuth tokens into preferences.
- **API access:** For API-key fallback, check the key, account plan, and usage limits at [ToneClone](https://app.toneclone.ai).
- **Browser context:** On Windows, paste the article into **Write with ToneClone** or select your own writing and run **Train from Selection**. On macOS, install the Raycast Browser Extension, grant access, and keep a browser tab open.
- **Personas:** Use **Train ToneClone** in Raycast to customize your existing persona, or choose an available built-in voice.
- **Help:** Visit the [ToneClone Help Center](https://app.toneclone.ai/help).
