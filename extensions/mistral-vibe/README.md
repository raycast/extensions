# Mistral Vibe

Use the models from Mistral Vibe in Raycast AI Chat, Quick AI, and AI Commands.

The extension lists the models Mistral Vibe offers (Mistral Large, Mistral Medium, and the Mistral-hosted GLM and DeepSeek models), with their context windows, vision, tool calling, and reasoning levels. Models your plan doesn't include are hidden.

## Setup

1. Create a Mistral API key, either in [Mistral Vibe](https://chat.mistral.ai/code/extensions?focus=key) under **Code › Vibe CLI** or in [Mistral AI Studio](https://console.mistral.ai/api-keys).
2. In the model picker of AI Chat or Quick AI, select **Mistral Vibe**, choose **Allow Background Refresh**, and paste the key into **API Key** when asked.

Run **Refresh Models** to update the picker after your plan or Mistral's catalog changes.

## Billing

Mistral counts requests from third-party tools such as this extension against your plan's monthly **API allowance**, not the Vibe allowance used by Mistral's own apps. Pro, Education, and Team plans include an API allowance; the Free plan doesn't. Once the allowance is used up, requests stop or are billed as pay-as-you-go, depending on your organization's settings. See Mistral's [plan and billing notes](https://docs.mistral.ai/vibe/code/cli/api-keys-profiles).

Using models provided by extensions requires Raycast Pro.
