import type { AI } from "@raycast/api"
import { stream } from "./lib/api-completion.ts"
import { apiKey, loadModels } from "./lib/xai-api.ts"

export const getModels: AI.GetModels = async () => {
  // Fail instead of returning no models: Raycast keeps the models it already had when a refresh fails,
  // so a missing or bad key doesn't silently clear models selected in existing chats.
  const models = await loadModels(apiKey())
  return models.map((model): AI.RegisteredModel => ({
    id: model.id,
    title: model.title,
    description: model.description,
    icon: "extension-icon.png",
    contextWindow: model.contextWindow,
    capabilities: {
      systemMessage: { supported: true },
      temperature: { supported: true },
      streaming: { supported: true },
      tools: { supported: model.tools },
      ...(model.vision ? { vision: { mediaTypes: ["image/png", "image/jpeg", "image/webp"] } } : {}),
      ...(model.reasoning ? { reasoningEffort: { supported: true, ...model.reasoning } } : {}),
    },
  }))
}

export const streamCompletion: AI.StreamCompletion = async (model, request) => {
  const { reasoningEffort, sessionId } = request.providerOptions.raycast
  return stream(apiKey(), model, {
    system: request.system,
    messages: request.messages,
    temperature: model.capabilities?.temperature?.supported ? request.temperature : undefined,
    tools: request.tools,
    toolChoice: request.toolChoice,
    reasoningEffort,
    sessionId,
  })
}
