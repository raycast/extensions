import type { AI } from "@raycast/api";
import { createMistral } from "@ai-sdk/mistral";
import { jsonSchema, streamText, tool, type ToolSet } from "ai";
import { API_BASE, USER_AGENT } from "./vibe";

type Request = Pick<AI.ModelRequest, "system" | "messages" | "temperature" | "tools" | "toolChoice"> & {
  reasoningEffort?: string;
  sessionId?: string;
};

export function stream(apiKey: string, model: Pick<AI.RegisteredModel, "id" | "capabilities">, request: Request) {
  const effort = model.capabilities?.reasoningEffort?.options.includes(request.reasoningEffort ?? "")
    ? request.reasoningEffort
    : undefined;
  const mistral = createMistral({
    baseURL: API_BASE,
    apiKey,
    headers: {
      "User-Agent": USER_AGENT,
      // Keeps a conversation on one backend so Mistral can reuse its prompt cache, as Vibe does.
      ...(request.sessionId ? { "x-affinity": request.sessionId } : {}),
    },
    fetch: withReasoningEffort(effort),
  });
  return streamText({
    model: mistral.chat(model.id),
    system: request.system,
    messages: (request.messages ?? []) as Parameters<typeof streamText>[0]["messages"] & object,
    temperature: request.temperature,
    tools: toTools(request.tools),
    toolChoice: request.toolChoice,
    maxRetries: 0,
  });
}

// The SDK only sends the reasoning levels it knows for each model ID, and the Vibe catalog serves
// models and levels it doesn't list (DeepSeek, GLM "max"). The catalog is the source of truth, so the
// chosen level is written into the request as is.
function withReasoningEffort(effort: string | undefined): typeof fetch {
  return async (input, init) => {
    if (typeof init?.body !== "string") return fetch(input, init);
    const body = JSON.parse(init.body) as Record<string, unknown>;
    if (effort) body.reasoning_effort = effort;
    else delete body.reasoning_effort;
    return fetch(input, { ...init, body: JSON.stringify(body) });
  };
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
          (definition.inputSchema ?? { type: "object", properties: {} }) as Parameters<typeof jsonSchema>[0],
        ),
      }),
    ]),
  );
}
