# AI by Vercel

Use Vercel AI Gateway models in Raycast AI Chat, Quick AI, and AI Commands. Use **Ask Vercel AI** to save and continue conversations, or **Ask Compare Models** to compare answers to the same prompt.

## Setup

1. Install the extension from Raycast Store.
2. Open [AI Gateway API Keys](https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys&title=AI+Gateway+API+Keys), select your team, and create a key.
3. Paste the key into **AI Gateway API Key** in the extension preferences.
4. To use the models in Raycast AI, turn on **Enable AI Models**. Raycast refreshes the catalog in the background. Both Ask commands also work with this setting off.

After changing the key or **Use Token Pass only**, run **Refresh Vercel AI Models** to update the Raycast model picker immediately.

## Token Pass

Turn on **Use Token Pass only** to show only the models covered by your team's [Token Pass](https://vercel.com/docs/ai-gateway/token-pass). The extension discovers eligible models from the Gateway catalog for your key. This setting applies to Raycast AI and both Ask commands.

With the switch off, the full catalog can show two entries for the same model. For example, both entries below use `moonshotai/kimi-k3`.

| Model picker entry | How the request is routed |
| --- | --- |
| Kimi K3 (Vercel) | Uses [Gateway defaults](https://vercel.com/docs/ai-gateway/token-pass/models-and-routing). With a standard key, eligible requests use Token Pass first and can fall back to AI Gateway credits. |
| Kimi K3 (Vercel Token Pass) | Uses only the `token-pass` provider. If the allowance runs out or the provider is unavailable, the request fails without using AI Gateway credits. |

To enforce the same restriction on every request made with a key, select **Restrict to Token Pass only** under **Advanced Configuration** when creating it.

## Pinned Models

To put GLM 5.4 first and Kimi K3 second in Ask and Compare, paste this into **Pinned Models** in the extension preferences.

```text
zai/glm-5.4, moonshotai/kimi-k3
```

Copy one or more IDs from the [Vercel model catalog](https://vercel.com/ai-gateway/models). Use the `provider/model` ID without the display suffix and separate multiple IDs with commas. If a model has both entries, they appear together.

Pins only reorder the full catalog in Ask and Compare. They have no effect when **Use Token Pass only** is on or in Raycast's native model picker.

## Reasoning effort

The picker shows the [reasoning levels](https://vercel.com/docs/ai-gateway/models-and-providers/reasoning) supported by the model and the AI SDK. Compare shows only levels shared by all selected models. If there are no shared levels, the picker stays hidden.

The extension recommends **High** when available, then **Medium**, **Low**, or the first available level.
