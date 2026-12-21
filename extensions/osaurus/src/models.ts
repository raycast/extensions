import { logger } from "@chrismessina/raycast-logger";
import { type AI } from "@raycast/api";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { APICallError, jsonSchema, streamText, tool, type ToolSet } from "ai";
import { AccessKeyError, accessKey, baseUrl, isLocalServer, listChatModels } from "./lib/osaurus";

const log = logger.child("[provider]");

export const getModels: AI.GetModels = async () => {
  log.log("getModels called");
  try {
    const isLocal = isLocalServer();
    const models = await listChatModels();
    log.log("getModels returning", { ids: models.map((m) => m.id) });
    return models.map((m): AI.RegisteredModel => ({
      id: m.id,
      title: m.id,
      icon: "extension-icon.png",
      description: [m.parameterSize, m.quantization].filter(Boolean).join(" · ") || m.name,
      isLocal,
      contextWindow: m.contextLength,
      capabilities: {
        systemMessage: { supported: true },
        temperature: { supported: true },
        streaming: { supported: true },
        ...(m.capabilities.includes("tools") ? { tools: { supported: true } } : {}),
        ...(m.capabilities.includes("vision")
          ? { vision: { mediaTypes: ["image/png", "image/jpeg", "image/webp"] } }
          : {}),
      },
    }));
  } catch (error) {
    log.error("getModels failed", error);
    throw error;
  }
};

export const streamCompletion: AI.StreamCompletion = async (model, request) => {
  const sessionId = request.providerOptions.raycast.sessionId;
  const turn = log.child(`[${sessionId.slice(0, 8)}]`);
  const started = performance.now();
  const elapsed = () => `${Math.round(performance.now() - started)}ms`;
  turn.log("Request", {
    model: model.id,
    sessionId,
    // Roles only: message text stays out of the log.
    roles: (request.messages ?? []).map((m) => m.role).join(","),
    system: !!request.system,
    tools: Object.keys(request.tools ?? {}).length,
    temperature: request.temperature,
  });
  let firstChunk = true;
  let reasoningChars = 0;
  let textChars = 0;
  const key = accessKey();
  // Raycast's request has no abort signal: Stop cancels the stream it reads. Since AI SDK 7.1,
  // canceling that stream no longer reaches the HTTP request (it tees the source and keeps a
  // replay branch), so Osaurus kept generating. Aborting this controller in cancel() stops it.
  const controller = new AbortController();
  const provider = createOpenAICompatible({ name: "osaurus", baseURL: `${baseUrl()}/v1`, apiKey: key });
  const result = streamText({
    model: provider(model.id),
    system: request.system,
    messages: request.messages ?? [],
    // Raycast may send system-role messages in history; AI SDK 7 rejects them unless allowed.
    allowSystemInMessages: true,
    temperature: request.temperature,
    tools: toAiTools(request.tools),
    toolChoice: request.toolChoice,
    // Osaurus Classic groups requests with the same session_id into one chat in its History, and
    // Raycast's sessionId is stable across a conversation's turns. 1.0 keeps API chats out of its
    // History, so there it does nothing. The provider copies these into the body.
    providerOptions: { osaurus: { session_id: sessionId } },
    // Raycast owns retries and cancellation.
    maxRetries: 0,
    abortSignal: controller.signal,
    onChunk: ({ chunk }) => {
      if (chunk.type === "reasoning-delta") reasoningChars += chunk.text.length;
      else if (chunk.type === "text-delta") textChars += chunk.text.length;
      else return;
      if (firstChunk) turn.log(`First ${chunk.type === "text-delta" ? "text" : "reasoning"} after ${elapsed()}`);
      firstChunk = false;
    },
    onFinish: ({ finishReason, usage }) =>
      turn.log("Finished", {
        finishReason,
        after: elapsed(),
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        reasoningChars,
        textChars,
      }),
    onError: ({ error }) => turn.error("Failed", { after: elapsed() }, error),
  });

  // Wrapped to stop Osaurus on Stop (above), to log it (AI SDK's onAbort doesn't fire for a canceled
  // stream), and to turn a 401 into the error that says to set Access Key: this request goes through
  // the AI SDK, not request(). These are the parts Raycast read when this returned the streamText
  // result itself; AI SDK's type also allows "custom" parts, which Raycast's type doesn't list and
  // this provider never emits.
  const reader = result.stream.getReader();
  const fullStream = new ReadableStream<AI.ModelStreamPart>({
    async pull(stream) {
      const { done, value } = await reader.read();
      if (done) stream.close();
      else if (value.type === "error" && APICallError.isInstance(value.error) && value.error.statusCode === 401)
        stream.enqueue({ type: "error", error: new AccessKeyError(!!key) });
      else stream.enqueue(value as AI.ModelStreamPart);
    },
    cancel(reason) {
      turn.log("Stopped by Raycast", { after: elapsed(), reasoningChars, textChars });
      controller.abort(reason);
      return reader.cancel(reason);
    },
  });
  return { fullStream };
};

function toAiTools(tools: AI.ModelToolSet | undefined): ToolSet | undefined {
  if (!tools || Object.keys(tools).length === 0) return undefined;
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
