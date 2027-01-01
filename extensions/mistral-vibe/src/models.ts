import { getPreferenceValues, type AI } from "@raycast/api";
import { stream } from "./completion";
import { apiKeyFrom, defaultEffort, loadModels, MISSING_KEY, VibeError } from "./vibe";

export const getModels: AI.GetModels = async () => {
  const apiKey = apiKeyFrom(getPreferenceValues<Preferences>());
  // Fail instead of returning no models: Raycast keeps the models it already had when a refresh fails,
  // so clearing the key doesn't remove the models selected in existing chats.
  if (!apiKey) throw new VibeError(MISSING_KEY);
  const models = await loadModels(apiKey);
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
      ...(model.reasoning.length > 0
        ? {
            reasoningEffort: {
              supported: true,
              options: model.reasoning,
              default: defaultEffort(model.reasoning),
            },
          }
        : {}),
    },
  }));
};

export const streamCompletion: AI.StreamCompletion = (model, request) => {
  const { reasoningEffort, sessionId } = request.providerOptions.raycast;
  const apiKey = apiKeyFrom(getPreferenceValues<Preferences>());
  if (!apiKey) throw new VibeError(MISSING_KEY);
  return stream(apiKey, model, {
    system: request.system,
    messages: request.messages,
    temperature: model.capabilities?.temperature?.supported ? request.temperature : undefined,
    tools: request.tools,
    toolChoice: request.toolChoice,
    reasoningEffort,
    sessionId,
  });
};
