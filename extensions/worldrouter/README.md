# WorldRouter

Use [WorldRouter](https://router.worldclaw.ai) models in Raycast AI Chat, Quick AI, and AI Commands.
WorldRouter is an OpenAI-compatible gateway: one API key reaches Claude, GPT, Gemini, DeepSeek, GLM, and other models, billed per token from a prepaid balance.

## Setup

1. Use Raycast 2.5 or later with a Raycast Pro plan.
2. Sign in at [WorldRouter](https://router.worldclaw.ai) and create an API key.
3. Install this extension.
4. Select WorldRouter in Raycast's model picker and allow its models.
5. Enter your WorldRouter API key when Raycast requests it.
6. Select a model, for example `claude-opus-5-5:value-lite`.

WorldRouter charges your balance for requests. Raycast Pro does not pay for WorldRouter usage.

## Capabilities

The extension reads the chat models available to your key from WorldRouter's `/v1/models` endpoint and lists `claude-opus-5-5:value-lite` and `claude-sonnet-4-6:value-lite` first.
A suffix such as `:value-lite` selects one of WorldRouter's pricing routes for the same model; the [model pages](https://router.worldclaw.ai/models) list each route's price.
It sends text, images, and tool results through WorldRouter's Chat Completions endpoint and streams the reply.
Raycast executes tools and sends their results on the next turn.
Image attachments are enabled for Claude, GPT, and Gemini models.
Image, video, speech, transcription, and embedding models are not listed.

## Data

Raycast stores the API key in a password preference.
The extension sends prompts, conversation history, attachments, and tool results to WorldRouter, which forwards them to the selected model's provider.
The extension adds no analytics and stores no conversation history of its own.
Automatic request retries are off because a retried request can be billed again.

See the [WorldRouter documentation](https://router.worldclaw.ai/docs) for models and pricing.
