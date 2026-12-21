import type { AI } from "@raycast/api"
import { createOpenAI } from "@ai-sdk/openai"
import { jsonSchema, streamText, tool, type ToolSet } from "ai"
import { API_BASE, fetchXai, headers, GrokApiError } from "./xai-api.ts"

type Request = Pick<AI.ModelRequest, "system" | "messages" | "temperature" | "tools" | "toolChoice"> & {
  reasoningEffort?: string
  sessionId?: string
}

export async function* stream(
  apiKey: string,
  model: Pick<AI.RegisteredModel, "id" | "capabilities">,
  request: Request,
) {
  const effort = model.capabilities?.reasoningEffort?.options.includes(request.reasoningEffort ?? "")
    ? request.reasoningEffort
    : undefined
  const openai = createOpenAI({
    baseURL: API_BASE,
    apiKey,
    fetch: fetchXai,
    headers: {
      ...headers(),
      // Keeps a conversation on one route so xAI can reuse its prompt cache.
      ...(request.sessionId ? { "x-grok-conv-id": request.sessionId } : {}),
    },
  })
  const result = streamText({
    model: openai.responses(model.id),
    system: request.system,
    messages: (request.messages ?? []) as NonNullable<Parameters<typeof streamText>[0]["messages"]>,
    temperature: request.temperature,
    tools: toTools(request.tools),
    toolChoice: request.toolChoice,
    // Raycast sends the conversation and tool results with each turn. Grok IDs are unknown to the OpenAI SDK.
    providerOptions: { openai: { store: false, ...(effort ? { forceReasoning: true, reasoningEffort: effort } : {}) } },
    onError: () => {}, // Handle errors below without logging raw SDK errors.
    maxRetries: 0,
  })
  try {
    for await (const part of result.fullStream) {
      if (part.type === "error") throw part.error
      yield part as AI.ModelStreamPart
    }
  } catch {
    throw new GrokApiError("Could not stream the Grok response. Check your API key and connection.")
  }
}

function toTools(tools: AI.ModelToolSet | undefined): ToolSet | undefined {
  if (!tools || Object.keys(tools).length === 0) return undefined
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
  )
}

// Keywords whose value maps arbitrary names to subschemas. Their keys are user-chosen names,
// so a field literally called `propertyNames` must survive.
const SCHEMA_MAPS = new Set(["properties", "patternProperties", "$defs", "definitions", "dependentSchemas"])
// Keywords whose value is instance data, not a schema; left untouched.
const DATA_KEYWORDS = new Set(["const", "enum", "default", "examples"])

// The OpenAI provider drops the `propertyNames` keyword before sending and warns about it. Dropping it
// here sends the same schema without the warning; property names are always strings anyway.
function withoutPropertyNames<T>(schema: T): T {
  if (Array.isArray(schema)) return schema.map(withoutPropertyNames) as T
  if (!schema || typeof schema !== "object") return schema
  return Object.fromEntries(
    Object.entries(schema)
      .filter(([key]) => key !== "propertyNames")
      .map(([key, value]) => {
        if (DATA_KEYWORDS.has(key)) return [key, value]
        if (SCHEMA_MAPS.has(key) && value && typeof value === "object" && !Array.isArray(value)) {
          return [
            key,
            Object.fromEntries(Object.entries(value).map(([name, sub]) => [name, withoutPropertyNames(sub)])),
          ]
        }
        return [key, withoutPropertyNames(value)]
      }),
  ) as T
}
