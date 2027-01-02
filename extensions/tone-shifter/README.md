# Tone Shifter

Developed by [@raycaster.pro](https://www.raycast.com/raycaster.pro).

A Raycast extension for macOS and Windows that rewrites selected text, previews the result, and only pastes when you choose **Paste Over Selection**.

## Requirements

- [Raycast for macOS or Windows](https://www.raycast.com/), Node.js 22.22.2 or later, and npm for development.
- Allow Raycast Accessibility access in macOS Privacy & Security for selection and paste. Some apps and protected fields do not support these actions.
- One configured provider. You do not need an API key for the default Apple model or local Ollama.

## Install a release

Download the `.rayext` file for your platform from the [latest GitHub release](https://github.com/AbhishekTripathi/raycast-tone-shifter/releases/latest):

- macOS: `tone-shifter-macOS.rayext`
- Windows: `tone-shifter-Windows.rayext`

Open the downloaded file with Raycast or drag it into Raycast. Confirm the import, then open **Raycast Settings > Extensions > Tone Shifter** to choose a provider and configure its settings.

## Development setup

From the cloned extension directory containing `package.json`:

```sh
npm ci
npm run dev
```

Wait for Raycast to import the commands. Restart `npm run dev` after manifest changes or if Raycast reports a missing executable. Configure **Raycast Settings > Extensions > Tone Shifter** before using sensitive text. Preferences are shared across all commands; older command-specific settings may need re-entry.

On Windows use the npm scripts rather than invoking `ray` directly. They generate a Windows-only manifest in `.raycast-windows/` with local directory junctions for the sources, dependencies and assets. Use a local drive that supports junctions. Windows defaults to Ollama and also supports OpenAI-compatible services. A synced Apple provider setting will prompt you to choose a supported provider rather than silently sending text elsewhere.

## Choose a provider

| Provider | Configuration |
| --- | --- |
| Apple Foundation Models (macOS only, default on Mac) | Requires a compatible Mac with Apple Intelligence enabled, the on-device model ready, and [Apple's `fm` CLI](https://developer.apple.com/videos/play/wwdc2026/334/) on macOS 27 or later. Review first-run terms in Terminal and check `fm available --model system`. This is not a Siri API. |
| Ollama | Start Ollama, run `ollama pull llama3.2`, and use `http://localhost:11434` or select another installed model and server. The extension appends `/api/generate`. |
| OpenAI-compatible | Set the API base (for example `https://api.openai.com/v1`), model and optional password preference. The extension appends `/chat/completions`. Use a key scoped to this project and set a spending limit where supported. |

## Use

Search for **Tone Shifter** in Raycast or assign hotkeys to individual commands. Select text in another app and launch **Change Tone to Professional**, **Friendly**, **Casual**, **Direct**, **Polite**, or **Academic**. **Rewrite Text** keeps its existing command ID and defaults to Professional. For **Rewrite with Custom Instruction**, enter the instruction in Raycast's search bar.

Launching starts the rewrite automatically after any required destination approval. Use Raycast's native actions to paste, copy, edit, view the original or dismiss. Missing selections open a manual form. Failed rewrites retain the draft; failed pastes promote Copy without sending another request.

Short previews show the rewrite and original alongside a native sidebar with the tone and before-and-after counts. If either passage exceeds 300 visible characters, the rewrite gets the full width, counts move below it and **View Original** replaces the inline comparison. Only the rewritten text is pasted. Display counts use Unicode segmentation; the request limit uses UTF-16 units. Raycast handles Escape natively. Use **Close Without Pasting** in Actions to dismiss the window directly.

## Privacy and trust

- **Preview is not a consent screen.** The provider receives the original text and instruction before you see a result. Dismissing a preview cannot recall a request. Check provider retention policies and avoid submitting secrets. Raycast and system clipboard history may retain arguments or copied text.
- Apple uses the system `fm` binary by default. Both text and instructions go through standard input. Only override the binary with an absolute path to software you trust: it receives the full request. Keep the `system` model for on-device use.
- Remote HTTPS and key-bearing requests require destination approval. Raycast remembers the last approved endpoint and whether a key was used for each provider, not the key itself in that approval record. Verify the exact URL. **Clear the saved key before switching services.** Raycast stores the key in an [encrypted password preference](https://developers.raycast.com/information/security).
- Keyless loopback requests run automatically. HTTP outside loopback requires confirmation on every request and cannot carry a key. Use HTTPS or a trusted local tunnel instead. Redirects are not followed. Keep credentials out of URLs; URL account details, query strings and fragments are unsupported.
- The extension does not maintain a rewrite history. Review generated text for accuracy before pasting.

## Scripts and verification

```sh
npm run build
npm run lint
npm run typecheck
npm test
npm run bundle
```

`build`, `bundle` and `lint` use Raycast's CLI. `bundle` produces a `.rayext` archive in the current platform's build workspace. Each provider call has a 90-second default timeout (10-300 seconds) and a 1 MB response limit. Input is limited to 20,000 UTF-16 units and instructions to 2,000; individual models may accept less.

To verify a change, use non-sensitive text. Check a preset, custom instructions, manual input, editing, copying, and pasting. Cancel a new destination prompt and confirm the provider receives nothing.

## Sharing source

Commit the source, assets, manifest, lockfile and TypeScript configuration. Review staged files before pushing. Do not include local configuration, credentials, generated builds, dependency folders or private screenshots. The npm package is marked private to prevent accidental npm publication; this does not restrict GitHub visibility.

## Adding a provider

Implement `LLMProvider` in `src/providers/types.ts`, add a provider factory branch in `src/providers/index.ts`, then add its typed preferences to the command manifest and `ExtensionPreferences`.
