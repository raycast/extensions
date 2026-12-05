import { getPreferenceValues, type AI } from "@raycast/api";
import { stream } from "./completion";
import { apiKeyFrom, billingNote, defaultEffort, loadModels, loadPlan, MISSING_KEY, VibeError } from "./vibe";

export const getModels: AI.GetModels = async () => {
  const apiKey = apiKeyFrom(getPreferenceValues<Preferences>());
  // Without a key there is nothing to list yet; Refresh Models opens the preferences to add one.
  if (!apiKey) return [];
  const [models, plan] = await Promise.all([loadModels(apiKey), loadPlan(apiKey)]);
  const note = billingNote(plan);
  return models.map((model): AI.RegisteredModel => ({
    id: model.id,
    title: model.title,
    description: note ?? model.description,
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
