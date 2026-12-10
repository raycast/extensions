import type { AI } from "@raycast/api";
import { createOpenAI } from "@ai-sdk/openai";
import { jsonSchema, streamText, tool, type ToolSet } from "ai";
import { API_BASE, headers } from "./xai";

type Request = Pick<AI.ModelRequest, "system" | "messages" | "temperature" | "tools" | "toolChoice"> & {
  reasoningEffort?: string;
  sessionId?: string;
};

export function stream(apiKey: string, model: Pick<AI.RegisteredModel, "id" | "capabilities">, request: Request) {
  const effort = model.capabilities?.reasoningEffort?.options.includes(request.reasoningEffort ?? "")
    ? request.reasoningEffort
    : undefined;
  const openai = createOpenAI({
    baseURL: API_BASE,
    apiKey,
    headers: {
      ...headers(),
      // Keeps a conversation on one route so xAI can reuse its prompt cache.
      ...(request.sessionId ? { "x-grok-conv-id": request.sessionId } : {}),
    },
  });
  return streamText({
    model: openai.responses(model.id),
    system: request.system,
    messages: (request.messages ?? []) as NonNullable<Parameters<typeof streamText>[0]["messages"]>,
    temperature: request.temperature,
    tools: toTools(request.tools),
    toolChoice: request.toolChoice,
    providerOptions: effort ? { openai: { reasoningEffort: effort } } : undefined,
    maxRetries: 0,
  });
}

function toTools(tools: AI.ModelToolSet | undefined): ToolSet | undefined {
  if (!tools || Object.keys(tools).length === 0) return undefined;
  // Raycast executes tools itself and sends their results on the next request.
  return Object.fromEntries(
    Object.entries(tools).map(([name, definition]) => [
      name,
      tool({
        description: definition.description,
        inputSchema: jsonSchema(
          withoutPropertyNames(
            (definition.inputSchema ?? { type: "object", properties: {} }) as Parameters<typeof jsonSchema>[0],
          ),
        ),
      }),
    ]),
  );
}

// The OpenAI provider drops `propertyNames` before sending and warns about it. Dropping it
// here sends the same schema without the warning; property names are always strings anyway.
function withoutPropertyNames<T>(schema: T): T {
  if (Array.isArray(schema)) return schema.map(withoutPropertyNames) as T;
  if (!schema || typeof schema !== "object") return schema;
  return Object.fromEntries(
    Object.entries(schema)
      .filter(([key]) => key !== "propertyNames")
      .map(([key, value]) => [key, withoutPropertyNames(value)]),
  ) as T;
}
