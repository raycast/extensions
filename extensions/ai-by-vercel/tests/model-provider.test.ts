import { ReadableStream } from "node:stream/web";
import type { AI } from "@raycast/api";
import { describe, expect, it, vi } from "vitest";
import { createModelProvider } from "../src/model-provider";
import { commandModels } from "../src/token-pass";

const gateway = true;
const baseUrl = "https://ai-gateway.vercel.sh/v4/ai";
const model: AI.RegisteredModel = {
  id: "openai/gpt-oss-120b",
  title: "Chat",
  capabilities: {
    temperature: { supported: true },
    tools: { supported: true },
    reasoningEffort: { supported: true, options: ["low", "medium", "high"], default: "medium" },
  },
};

function sse(chunks: unknown[]) {
  const bytes = new TextEncoder().encode(
    chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("") + "data: [DONE]\n\n",
  );
  return new Response(
    new ReadableStream({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
        controller.close();
      },
    }),
    { headers: { "Content-Type": "text/event-stream" } },
  );
}

function completion(toolCall = false) {
  if (gateway)
    return sse([
      { type: "stream-start", warnings: [] },
      { type: "reasoning-start", id: "r" },
      { type: "reasoning-delta", id: "r", delta: "Thinking" },
      { type: "reasoning-end", id: "r" },
      ...(toolCall
        ? [{ type: "tool-call", toolCallId: "call-1", toolName: "weather", input: '{"city":"Paris"}' }]
        : [
            { type: "text-start", id: "t" },
            { type: "text-delta", id: "t", delta: "Hello" },
            { type: "text-end", id: "t" },
          ]),
      {
        type: "finish",
        finishReason: { unified: toolCall ? "tool-calls" : "stop", raw: "stop" },
        usage: {
          inputTokens: { total: 4, noCache: 4, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 3, text: 2, reasoning: 1 },
        },
      },
    ]);
  const chunk = (delta: object, finish_reason: string | null = null) => ({
    id: "response-1",
    object: "chat.completion.chunk",
    created: 1,
    model: model.id,
    choices: [{ index: 0, delta, finish_reason }],
  });
  return sse([
    chunk({ reasoning: "Thinking" }),
    ...(toolCall
      ? [
          chunk({
            tool_calls: [
              { index: 0, id: "call-1", type: "function", function: { name: "weather", arguments: '{"city":' } },
            ],
          }),
          chunk({ tool_calls: [{ index: 0, function: { arguments: '"Paris"}' } }] }),
        ]
      : [chunk({ content: "Hello" })]),
    {
      ...chunk({}, toolCall ? "tool_calls" : "stop"),
      usage: {
        prompt_tokens: 4,
        completion_tokens: 3,
        total_tokens: 7,
        completion_tokens_details: { reasoning_tokens: 1 },
      },
      x_groq: { usage: { prompt_tokens: 4, completion_tokens: 3, total_tokens: 7 } },
    },
  ]);
}

async function collect(stream: AI.ModelStream) {
  if (!("fullStream" in stream)) throw new Error("Expected a full stream");
  const parts: AI.ModelStreamPart[] = [];
  for await (const part of stream.fullStream) parts.push(part);
  return parts;
}

describe("ai-by-vercel model provider", () => {
  it("limits discovery and command choices to featured models, excluding fast variants", async () => {
    const featured = { id: "zai/glm-5.3", name: "GLM 5.3", type: "language", tags: ["open-weights", "tool-use"] };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({ data: [featured, { ...featured, id: "zai/glm-5.3-fast" }, { ...featured, id: model.id }] }),
    );
    const provider = createModelProvider({ apiKey: "test-key", tokenPassOnly: true, fetch: fetcher });
    expect(await provider.getModels()).toMatchObject([
      { id: featured.id, title: "GLM 5.3 (Vercel · Token Pass)", capabilities: { tools: { supported: true } } },
    ]);
    const choices = commandModels({ tokenPassOnly: true, AI_MODEL: model.id });
    expect(choices).toContain(featured.id);
    expect(choices).not.toContain(model.id);
    expect(commandModels({ tokenPassOnly: false, AI_MODEL: "a, b" })).toEqual(["a", "b"]);
  });

  it("distinguishes eligible DeepSeek models from paid variants in the full catalog", async () => {
    const id = "deepseek/deepseek-v4.1-flash";
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        data: [
          { id, name: "DeepSeek V4.1 Flash", type: "language" },
          { id: `${id}-fast`, name: "DeepSeek V4.1 Flash Fast", type: "language" },
        ],
      }),
    );
    expect(await createModelProvider({ apiKey: "test-key", fetch: fetcher }).getModels()).toMatchObject([
      { id, title: "DeepSeek V4.1 Flash (Vercel · Token Pass)" },
      { id: `${id}-fast`, title: "DeepSeek V4.1 Flash Fast (Vercel)" },
    ]);
  });

  it("restricts SDK routing to Token Pass and blocks stale selections before sending", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(completion());
    const provider = createModelProvider({ apiKey: "test-key", tokenPassOnly: true, fetch: fetcher });
    const request = { messages: [{ role: "user" as const, content: [{ type: "text" as const, text: "Hi" }] }] };
    expect(() => provider.streamCompletion(model, request)).toThrow("Select a Token Pass model");
    await collect(await provider.streamCompletion({ ...model, id: "moonshotai/kimi-k3" }, request));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).providerOptions.gateway.only).toEqual(["token-pass"]);
  });

  it("fails refresh on a missing key or empty selection", async () => {
    expect(() => createModelProvider({ apiKey: " " })).toThrow("API key");
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: [] }));
    const provider = createModelProvider({ apiKey: "test-key", tokenPassOnly: true, fetch: fetcher });
    await expect(provider.getModels()).rejects.toThrow("No matching");
  });

  it("streams text, reasoning and usage through the real SDK and forwards history", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(completion());
    const provider = createModelProvider({ apiKey: "test-key", fetch: fetcher });
    const parts = await collect(
      await provider.streamCompletion(model, {
        system: "Be concise",
        temperature: 0.3,
        messages: [
          { role: "user", content: [{ type: "text", text: "Hi" }] },
          { role: "assistant", content: [{ type: "text", text: "Welcome" }] },
          { role: "user", content: [{ type: "text", text: "Again" }] },
        ],
      }),
    );
    expect(parts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "text-delta", text: "Hello" }),
        expect.objectContaining({ type: "reasoning-delta", text: "Thinking" }),
        expect.objectContaining({
          type: "finish",
          totalUsage: expect.objectContaining({ inputTokens: 4, outputTokens: 3 }),
        }),
      ]),
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toBe(baseUrl + (gateway ? "/language-model" : "/chat/completions"));
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer test-key");
    const body = JSON.parse(String(init?.body));
    expect(body.temperature).toBe(0.3);
    if (gateway)
      expect(body.prompt.map((message: { role: string }) => message.role)).toEqual([
        "system",
        "user",
        "assistant",
        "user",
      ]);
    else {
      expect(body).toMatchObject({ model: model.id, stream: true });
      expect(body.messages.map((message: { content: string }) => message.content)).toEqual([
        "Be concise",
        "Hi",
        "Welcome",
        "Again",
      ]);
    }
  });

  it("returns tool calls for Raycast to execute and forwards JSON schemas and tool choice", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(completion(true));
    const provider = createModelProvider({ apiKey: "test-key", fetch: fetcher });
    const parts = await collect(
      await provider.streamCompletion(model, {
        messages: [{ role: "user", content: [{ type: "text", text: "Weather?" }] }],
        toolChoice: "required",
        tools: {
          weather: {
            description: "Get weather",
            inputSchema: { type: "object", properties: { city: { type: "string" } }, required: ["city"] },
          },
        },
      }),
    );
    expect(parts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "tool-call",
          toolCallId: "call-1",
          toolName: "weather",
          input: { city: "Paris" },
        }),
      ]),
    );
    expect(parts.some((part) => part.type === "tool-result")).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    if (gateway) {
      expect(body.tools[0]).toMatchObject({ name: "weather", inputSchema: { required: ["city"] } });
      expect(body.toolChoice).toEqual({ type: "required" });
    } else {
      expect(body.tools[0]).toMatchObject({
        type: "function",
        function: { name: "weather", parameters: { required: ["city"] } },
      });
      expect(body.tool_choice).toBe("required");
    }
  });

  it("preserves tool result history on the next request", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(completion());
    const provider = createModelProvider({ apiKey: "test-key", fetch: fetcher });
    await collect(
      await provider.streamCompletion(model, {
        messages: [
          { role: "user", content: [{ type: "text", text: "Weather?" }] },
          {
            role: "assistant",
            content: [{ type: "tool-call", toolCallId: "call-1", toolName: "weather", input: { city: "Paris" } }],
          },
          {
            role: "tool",
            content: [
              {
                type: "tool-result",
                toolCallId: "call-1",
                toolName: "weather",
                output: { type: "json", value: { temperature: 20 } },
              },
            ],
          },
        ],
      }),
    );
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    if (gateway)
      expect(body.prompt[2].content[0]).toMatchObject({
        type: "tool-result",
        toolCallId: "call-1",
        output: { value: { temperature: 20 } },
      });
    else
      expect(body.messages[2]).toMatchObject({ role: "tool", tool_call_id: "call-1", content: '{"temperature":20}' });
  });

  it("surfaces inference failures without retrying", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ error: { message: "Rate limited", type: "rate_limit_exceeded" } }, { status: 429 }),
      );
    const parts = await collect(
      await createModelProvider({ apiKey: "test-key", fetch: fetcher }).streamCompletion(model, {
        messages: [{ role: "user", content: [{ type: "text", text: "Hi" }] }],
      }),
    );
    expect(parts.some((part) => part.type === "error")).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403, 429, 500])("reports discovery HTTP %s instead of returning an empty catalog", async (status) => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({}, { status }));
    await expect(createModelProvider({ apiKey: "test-key", fetch: fetcher }).getModels()).rejects.toThrow(
      status === 401 || status === 403 ? "API key" : `HTTP ${status}`,
    );
  });

  it("rejects malformed model catalogs", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ data: [{ id: 42 }] }));
    await expect(createModelProvider({ apiKey: "test-key", fetch: fetcher }).getModels()).rejects.toThrow();
  });
});

it("discovers chat models with catalog capabilities and excludes other output types", async () => {
  const entry = {
    id: "vendor/chat",
    name: "Chat",
    type: "language",
    context_window: 32000,
    temperature: false,
    tags: ["vision", "tool-use"],
    modalities: { input: ["text", "image"], output: ["text"] },
  };
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      data: [
        entry,
        { ...entry, id: "embed", type: "embedding", context_window: 0 },
        { ...entry, id: "image", modalities: { input: ["text"], output: ["text", "image"] } },
      ],
    }),
  );
  expect(await createModelProvider({ apiKey: "test-key", fetch: fetcher }).getModels()).toMatchObject([
    {
      id: "vendor/chat",
      title: "Chat (Vercel)",
      contextWindow: 32000,
      capabilities: {
        tools: { supported: true },
        temperature: { supported: false },
        vision: { mediaTypes: ["image/png", "image/jpeg", "image/webp"] },
      },
    },
  ]);
  expect(fetcher.mock.calls[0][0]).toBe("https://ai-gateway.vercel.sh/v1/models");
});

it("forwards image attachments without downloading them", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(completion());
  await collect(
    await createModelProvider({ apiKey: "test-key", fetch: fetcher }).streamCompletion(model, {
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Describe this" },
            { type: "file", data: "aGVsbG8=", mediaType: "image/png" },
          ],
        },
      ],
    }),
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
  const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
  if (gateway)
    expect(body.prompt[0].content[1]).toMatchObject({
      type: "file",
      data: { type: "data", data: "aGVsbG8=" },
      mediaType: "image/png",
    });
  else
    expect(body.messages[0].content[1]).toMatchObject({
      type: "image_url",
      image_url: { url: "data:image/png;base64,aGVsbG8=" },
    });
});

it("omits temperature for models that do not support it", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(completion());
  await collect(
    await createModelProvider({ apiKey: "test-key", fetch: fetcher }).streamCompletion(
      { ...model, capabilities: { temperature: { supported: false } } },
      {
        temperature: 0.5,
        messages: [{ role: "user", content: [{ type: "text", text: "Hi" }] }],
      },
    ),
  );
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).temperature).toBeUndefined();
});
