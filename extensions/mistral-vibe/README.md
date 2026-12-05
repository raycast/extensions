# Mistral Vibe

Use the models from your [Mistral Vibe](https://mistral.ai/products/vibe) subscription in Raycast AI Chat, Quick AI, and AI Commands.

The extension lists the same models Mistral Vibe offers (Mistral Large, Mistral Medium, and the Mistral-hosted GLM and DeepSeek models, depending on your plan), with their context windows, vision, tool calling, and reasoning levels. Models your plan doesn't include are hidden.

## Setup

1. Sign in to [Mistral Vibe](https://chat.mistral.ai/code/extensions?focus=key) and create a **Vibe API key**.
2. Run **Refresh Models**. If no key is set yet, it opens the extension preferences: paste the key into **Vibe API Key**.
3. Run **Refresh Models** again to load the models.
4. Allow the extension to provide models from the Raycast model picker.

Run **Refresh Models** to update the picker after your plan or Mistral's catalog changes.

## Billing

Mistral bills requests against the key's scope:

- **Vibe API keys** use your Mistral Vibe plan's allowance (Vibe Pro, Team, or Student).
- **Mistral API keys** from the [developer console](https://console.mistral.ai) also work, but requests are billed to that API workspace instead of your Vibe plan.

Using models provided by extensions requires Raycast Pro.
