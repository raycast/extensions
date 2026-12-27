import type { AI } from "@raycast/api";
import { jsonSchema, streamText, tool, type ToolSet } from "ai";
import { createGateway } from "@ai-sdk/gateway";
import { createCatalog, initialEffort, type CatalogOptions } from "./catalog";

export function createModelProvider(options: CatalogOptions) {
  const catalog = createCatalog(options);
  const getModels: AI.GetModels = async () => {
    const models = await catalog.refresh();
    return models.map(
      (model): AI.RegisteredModel => ({
        id: model.id,
        title: model.title,
        description: model.description ?? undefined,
        icon: "extension-icon.png",
        contextWindow: model.context_window || undefined,
        capabilities: {
          systemMessage: { supported: true },
          streaming: { supported: true },
          temperature: {
            supported: model.temperature ?? model.supported_parameters?.includes("temperature") ?? false,
          },
          tools: { supported: model.tags?.includes("tool-use") ?? false },
          ...(model.tags?.includes("vision")
            ? { vision: { mediaTypes: ["image/png", "image/jpeg", "image/webp"] } }
            : {}),
          ...(model.efforts.length
            ? {
                reasoningEffort: { supported: true, options: model.efforts, default: initialEffort(model.efforts) },
              }
            : {}),
        },
      }),
    );
  };
  const streamCompletion: AI.StreamCompletion = (model, request) => {
    const { modelId, ...settings } = catalog.requestOptions(model.id, request.providerOptions?.raycast.reasoningEffort);
    const gateway = createGateway({ apiKey: options.apiKey.trim(), fetch: options.fetch });
    return streamText({
      model: gateway(modelId),
      ...settings,
      system: request.system,
      messages: request.messages ?? [],
      temperature: model.capabilities?.temperature?.supported ? request.temperature : undefined,
      tools: toAiTools(request.tools),
      toolChoice: request.toolChoice,
      maxRetries: 0,
    });
  };
  return { getModels, streamCompletion };
}

function toAiTools(tools: AI.ModelToolSet | undefined): ToolSet | undefined {
  if (!tools || Object.keys(tools).length === 0) return undefined;
  // Raycast executes tools and supplies their results on the next request.
  return Object.fromEntries(
    Object.entries(tools).map(([name, definition]) => [
      name,
      tool({
        description: definition.description,
        inputSchema: jsonSchema((definition.inputSchema ?? {}) as Parameters<typeof jsonSchema>[0]),
      }),
    ]),
  );
}
