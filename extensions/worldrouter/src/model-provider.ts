import type { AI } from "@raycast/api";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { jsonSchema, streamText, tool, type ToolSet } from "ai";
import { z } from "zod";

export const baseURL = "https://inference-api.worldrouter.ai/v1";

// The model list returns every model on the account. Raycast only needs chat models.
const nonChatModel =
  /image|dall-e|embed|tts|whisper|transcri|speech|audio|rerank|moderation|video|veo|sora|kling|seedance/i;
const visionModel = /^(claude|gpt|gemini|o\d)/i;
// Show the recommended models first, then Claude and the other families in a stable order.
const pinned = ["claude-opus-5-5:value-lite", "claude-sonnet-4-6:value-lite"];
const familyOrder = ["claude", "gpt", "gemini", "deepseek"];

const catalogSchema = z.object({
  data: z.array(z.object({ id: z.string().min(1) })),
});

function familyRank(id: string) {
  const pin = pinned.indexOf(id);
  if (pin !== -1) return pin - pinned.length;
  const rank = familyOrder.findIndex((family) => id.toLowerCase().startsWith(family));
  return rank === -1 ? familyOrder.length : rank;
}

export function createModelProvider(options: { apiKey: string; fetch?: typeof fetch }) {
  const fetcher = options.fetch ?? fetch;
  const provider = createOpenAICompatible({ name: "worldrouter", baseURL, apiKey: options.apiKey, fetch: fetcher });

  const getModels: AI.GetModels = async () => {
    const response = await fetcher(`${baseURL}/models`, {
      headers: { Authorization: `Bearer ${options.apiKey}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new Error("Model access was denied. Check your WorldRouter API key in extension preferences.");
      }
      throw new Error(`Could not get WorldRouter models (HTTP ${response.status}). Try again later.`);
    }
    const catalog = catalogSchema.parse(await response.json());
    const ids = [...new Set(catalog.data.map((model) => model.id))].filter((id) => !nonChatModel.test(id));
    ids.sort((a, b) => familyRank(a) - familyRank(b) || a.localeCompare(b));
    return ids.map((id): AI.RegisteredModel => ({
      id,
      title: id,
      icon: "extension-icon.png",
      capabilities: {
        systemMessage: { supported: true },
        temperature: { supported: true },
        streaming: { supported: true },
        tools: { supported: true },
        ...(visionModel.test(id)
          ? { vision: { mediaTypes: ["image/png", "image/jpeg", "image/webp", "image/gif"] } }
          : {}),
      },
    }));
  };

  const streamCompletion: AI.StreamCompletion = (model, request) =>
    streamText({
      model: provider.chatModel(model.id),
      system: request.system,
      messages: request.messages ?? [],
      temperature: request.temperature,
      tools: toTools(request.tools),
      toolChoice: request.toolChoice,
      // A retry after the request reaches WorldRouter can be billed twice.
      maxRetries: 0,
    });

  return { getModels, streamCompletion };
}

function toTools(tools: AI.ModelToolSet | undefined): ToolSet | undefined {
  if (!tools || Object.keys(tools).length === 0) return undefined;
  // Raycast executes the tools and supplies their results on the next turn.
  return Object.fromEntries(
    Object.entries(tools).map(([name, definition]) => [
      name,
      tool({
        description: definition.description,
        inputSchema: jsonSchema(
          (definition.inputSchema ?? { type: "object", properties: {} }) as Parameters<typeof jsonSchema>[0],
        ),
      }),
    ]),
  );
}
