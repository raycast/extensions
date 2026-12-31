import { ReadableStream } from "node:stream/web";
import type { AI } from "@raycast/api";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createModelProvider } from "../src/model-provider";
import { commonEfforts, createCatalog, selectedModel } from "../src/catalog";

const gateway = true;
const baseUrl = "https://ai-gateway.vercel.sh/v4/ai";
const raycast = { locale: "en-US", currentDate: "2026-12-27", sessionId: "test-session" };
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
  const agentUrl = "https://ai-gateway.vercel.sh/coding-agent/v1/models";
  const featured = {
    id: "future/new-model",
    name: "New Model",
    type: "language",
    tags: ["tool-use"],
    token_pass: true,
    reasoning_options: [{ type: "toggle" }, { type: "effort", values: ["low", "high", "max", "future"] }],
  };

  it("keeps existing Raycast selections and saved Ask model IDs on normal Gateway routing", async () => {
    const ordinary = { id: model.id, name: "Chat", type: "language" };
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ data: [ordinary, featured] }));
    const options = { apiKey: "test-key", fetch: fetcher, cache: new Map<string, string>() };
    const registered = await createModelProvider(options).getModels();
    const catalog = createCatalog(options);
    const choices = await catalog.commandModels("");
    for (const { id } of [ordinary, featured]) {
      expect(registered.find((entry) => entry.id === id)?.title).toMatch(/\(Vercel\)$/);
      expect(selectedModel(choices, id)?.title).toMatch(/\(Vercel\)$/);
      expect(catalog.requestOptions(id)).toMatchObject({ modelId: id, providerOptions: undefined });
    }
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("continues an old Ask conversation on the same eligible model in Token Pass only mode", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: [featured] }));
    const catalog = createCatalog({ apiKey: "test-key", tokenPassOnly: true, fetch: fetcher });
    const choices = await catalog.commandModels("");
    expect(selectedModel(choices, featured.id)).toEqual(choices[0]);
    expect(selectedModel(choices, model.id)).toBeUndefined();
    expect(catalog.requestOptions(choices[0].id)).toMatchObject({
      modelId: featured.id,
      providerOptions: { gateway: { only: ["token-pass"] } },
    });
  });

  it("shares live pass additions and removals across Raycast, Ask, and Compare", async () => {
    const replacement = { ...featured, id: "future/newer-model" };
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ data: [
        featured,
        { ...featured, id: "future/model-fast", token_pass: "true" },
        { ...featured, id: "zai/glm-5.3", token_pass: false },
        { ...featured, id: "future/image", type: "image" },
        { id: model.id, type: "language", name: "Unmarked" },
      ] }))
      .mockResolvedValueOnce(Response.json({ data: [replacement] }));
    const options = { apiKey: "test-key", tokenPassOnly: true, fetch: fetcher, cache: new Map<string, string>() };
    const provider = createModelProvider(options);
    const registered = await provider.getModels();
    expect(registered).toMatchObject([
      { id: "token-pass/future/new-model", title: "New Model (Vercel Token Pass)", capabilities: {
        tools: { supported: true },
        reasoningEffort: { options: ["low", "high", "max"], default: "high" },
      } },
    ]);
    const commands = createCatalog(options);
    expect(await commands.commandModels(model.id)).toEqual([
      { id: registered[0].id, title: "New Model (Vercel Token Pass)", efforts: ["low", "high", "max"] },
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe(agentUrl);
    expect(new Headers(fetcher.mock.calls[0][1]?.headers).get("authorization")).toBe("Bearer test-key");
    expect([...options.cache.entries()].flat().join("")).not.toContain("test-key");
    expect(() => createCatalog({ ...options, apiKey: "different" }).requestOptions(registered[0].id)).toThrow("Token Pass");
    await provider.getModels();
    expect((await commands.commandModels("")).map(m => m.id)).toEqual(["token-pass/future/newer-model"]);
    expect(() => commands.requestOptions(registered[0].id)).toThrow("Token Pass");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("registers both routes independently and keeps paired models together in preferred order", async () => {
    const regular = { ...featured, token_pass: false, reasoning_options: [{ type: "effort", values: ["medium"] }] };
    const paid = { ...regular, id: "other/paid", name: "Other", reasoning_options: [{ type: "budget_tokens", min: 10 }] };
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async url => Response.json({
      data: String(url) === agentUrl ? [featured] : [regular, paid],
    }));
    const options = { apiKey: "test-key", fetch: fetcher, cache: new Map<string, string>() };
    const models = await createModelProvider(options).getModels();
    expect(models.map(m => m.title)).toEqual(["New Model (Vercel)", "Other (Vercel)", "New Model (Vercel Token Pass)"]);
    expect(new Set(models.map(m => m.id)).size).toBe(3);
    expect(models.map(m => m.capabilities?.reasoningEffort?.default)).toEqual(["medium", undefined, "high"]);
    const commands = createCatalog(options);
    const choices = await commands.commandModels("other/paid, future/new-model");
    expect(choices.map(m => m.title)).toEqual([models[1].title, models[0].title, models[2].title]);
    expect(commands.requestOptions(models[2].id, "medium").reasoning).toBeUndefined();
    expect(commands.requestOptions(models[0].id, "medium").reasoning).toBe("medium");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("preserves the pass ID across modes and sends the original ID with distinct routing through the SDK", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async url =>
      String(url).endsWith("/models") ? Response.json({ data: [featured] }) : completion(),
    );
    const options = { apiKey: "test-key", fetch: fetcher, cache: new Map<string, string>() };
    const provider = createModelProvider(options);
    const [regular, pass] = await provider.getModels();
    const strict = createModelProvider({ ...options, tokenPassOnly: true });
    const [only] = await strict.getModels();
    expect(only.id).toBe(pass.id);
    expect(regular.id).toBe(featured.id);
    expect(only.id).not.toBe(regular.id);
    const request = {
      messages: [{ role: "user" as const, content: [{ type: "text" as const, text: "Hello" }] }],
      providerOptions: { raycast: { ...raycast, reasoningEffort: "high" } },
    };
    expect(() => strict.streamCompletion(regular, request)).toThrow("Token Pass");
    await collect(await provider.streamCompletion(regular, request));
    await collect(await provider.streamCompletion(pass, request));
    await collect(await strict.streamCompletion(only, request));
    const calls = fetcher.mock.calls.slice(3);
    expect(calls).toHaveLength(3);
    for (const [, init] of calls) {
      expect(new Headers(init?.headers).get("ai-language-model-id")).toBe(featured.id);
      expect(JSON.parse(String(init?.body)).reasoning).toBe("high");
    }
    const bodies = calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(bodies[0].providerOptions?.gateway).toBeUndefined();
    expect(bodies[1].providerOptions.gateway).toEqual({ only: ["token-pass"] });
    expect(bodies[2].providerOptions.gateway).toEqual({ only: ["token-pass"] });
  });

  it("never converts a removed subscription selection into the ordinary route", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ data: [featured] }))
      .mockResolvedValueOnce(Response.json({ data: [featured] }))
      .mockResolvedValueOnce(Response.json({ data: [featured] }))
      .mockResolvedValueOnce(Response.json({ data: [] }));
    const catalog = createCatalog({ apiKey: "test-key", fetch: fetcher });
    const [regular, pass] = await catalog.refresh();
    const remaining = await catalog.refresh();
    expect(remaining.map(m => m.id)).toEqual([regular.id]);
    expect(selectedModel(remaining, pass.id)).toBeUndefined();
    expect(() => catalog.requestOptions(pass.id)).toThrow("Token Pass");
    expect(catalog.requestOptions(regular.id).providerOptions).toBeUndefined();
  });

  it("keeps cached Token Pass models during a partial refresh and retries discovery on the next command", async () => {
    const regular = { id: model.id, name: "Chat", type: "language" };
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ data: [featured] }))
      .mockResolvedValueOnce(Response.json({ data: [featured] }))
      .mockResolvedValueOnce(Response.json({ data: [regular] }))
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ data: [regular] }))
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce(Response.json({ data: [regular] }))
      .mockResolvedValueOnce(Response.json({ data: [] }));
    const options = { apiKey: "test-key", fetch: fetcher, cache: new Map<string, string>() };
    const provider = createModelProvider(options);
    const [, pass] = await provider.getModels();
    expect(await provider.getModels()).toEqual([expect.objectContaining({ id: regular.id }), pass]);

    const commands = createCatalog(options);
    expect((await commands.commandModels("")).map(({ id }) => id)).toEqual([regular.id, pass.id]);
    expect(commands.requestOptions(pass.id, "high")).toEqual({
      modelId: featured.id,
      providerOptions: { gateway: { only: ["token-pass"] } },
      reasoning: "high",
    });
    expect((await commands.commandModels("")).map(({ id }) => id)).toEqual([regular.id]);
    expect(() => commands.requestOptions(pass.id)).toThrow("Token Pass");
    expect(fetcher).toHaveBeenCalledTimes(8);
  });

  it("keeps normal mode usable if the agent endpoint is down and never falls back in pass mode", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async url => String(url) === agentUrl
      ? Response.json({}, { status: 503 })
      : Response.json({ data: [{ ...featured, token_pass: undefined }] }));
    const options = { apiKey: "test-key", fetch: fetcher };
    expect(await createModelProvider(options).getModels()).toMatchObject([{ title: "New Model (Vercel)" }]);
    await expect(createCatalog({ ...options, tokenPassOnly: true }).commandModels("")).rejects.toThrow("HTTP 503");
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("loads the same catalog without native AI and only offers common reasoning levels for comparisons", async () => {
    const other = { ...featured, id: "another/model", reasoning_options: [{ type: "effort", values: ["medium", "high"] }] };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: [featured, other] }));
    const catalog = createCatalog({ apiKey: "test-key", fetch: fetcher, tokenPassOnly: true });
    const models = await catalog.commandModels("");
    expect(commonEfforts(models)).toEqual(["high"]);
    expect(commonEfforts([])).toEqual([]);
    expect(catalog.requestOptions(models[1].id, "max").reasoning).toBeUndefined();
    expect(catalog.requestOptions(models[1].id, "high")).toEqual({modelId: other.id, providerOptions: {gateway: {only: ["token-pass"]}}, reasoning: "high"});
  });

  it.each([
    { levels: ["none", "low", "high", "max"], initial: "high" },
    { levels: ["low", "medium", "high", "xhigh", "max"], initial: "high" },
    { levels: ["low", "medium", "max"], initial: "medium" },
    { levels: ["none", "low"], initial: "low" },
    { levels: ["max"], initial: "max" },
  ])("registers only supported levels and selects $initial for $levels", async ({ levels, initial }) => {
    const entry = { ...featured, reasoning_options: [{ type: "effort", values: levels }] };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: [entry] }));
    const [registered] = await createModelProvider({ apiKey: "test-key", tokenPassOnly: true, fetch: fetcher }).getModels();
    expect(registered.capabilities?.reasoningEffort).toEqual({ supported: true, options: levels, default: initial });
  });

  it.each(["low", "high", "max", undefined])("keeps strict routing with %s reasoning through the real SDK", async effort => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ data: [featured] }))
      .mockResolvedValueOnce(completion());
    const options = { apiKey: "test-key", tokenPassOnly: true, fetch: fetcher, cache: new Map<string, string>() };
    const [pass] = await createModelProvider(options).getModels();
    const provider = createModelProvider(options);
    const request = {
      messages: [{ role: "user" as const, content: [{ type: "text" as const, text: "Hi" }] }],
      providerOptions: { raycast: { ...raycast, reasoningEffort: effort } },
    };
    expect(() => provider.streamCompletion(model, request)).toThrow("Select a Token Pass model");
    await collect(await provider.streamCompletion(pass, request));
    expect(fetcher).toHaveBeenCalledTimes(2);
    const body = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
    expect(body.providerOptions.gateway.only).toEqual(["token-pass"]);
    expect(body.reasoning).toBe(effort);
  });

  it("drops previously marked IDs when a refreshed team has no active Token Pass", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ data: [featured] }))
      .mockResolvedValueOnce(Response.json({ data: [{ ...featured, token_pass: undefined }] }));
    const catalog = createCatalog({ apiKey: "test-key", tokenPassOnly: true, fetch: fetcher });
    const [pass] = await catalog.refresh();
    await expect(catalog.refresh()).rejects.toThrow("No matching Token Pass");
    expect(() => catalog.requestOptions(pass.id)).toThrow("Token Pass");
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
        providerOptions: { raycast },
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
        providerOptions: { raycast },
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
        providerOptions: { raycast },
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

  it("keeps Token Pass and reasoning effort on a retry before the first output", async () => {
    const overloaded = sse([
      { type: "stream-start", warnings: [] },
      { type: "error", error: { message: "Service unavailable", statusCode: 503 } },
    ]);
    overloaded.headers.set("retry-after", "0");
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ data: [featured] }))
      .mockResolvedValueOnce(overloaded)
      .mockResolvedValueOnce(completion());
    const provider = createModelProvider({ apiKey: "test-key", tokenPassOnly: true, fetch: fetcher });
    const [pass] = await provider.getModels();
    const parts = await collect(
      await provider.streamCompletion(pass, {
        messages: [{ role: "user", content: [{ type: "text", text: "Hi" }] }],
        providerOptions: { raycast: { ...raycast, reasoningEffort: "high" } },
      }),
    );
    expect(parts.filter((part) => part.type === "text-delta")).toMatchObject([{ text: "Hello" }]);
    expect(parts.some((part) => part.type === "error")).toBe(false);
    const requests = fetcher.mock.calls.slice(1);
    expect(requests).toHaveLength(2);
    for (const [, init] of requests) {
      expect(new Headers(init?.headers).get("ai-language-model-id")).toBe(featured.id);
      expect(JSON.parse(String(init?.body))).toMatchObject({
        providerOptions: { gateway: { only: ["token-pass"] } },
        reasoning: "high",
      });
    }
  });

  it.each([
    { status: 429, type: "rate_limit_exceeded", attempts: 3 },
    { status: 401, type: "authentication_error", attempts: 1 },
  ])("surfaces HTTP $status after $attempts attempt(s)", async ({ status, type, attempts }) => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () =>
      Response.json({ error: { message: "Request failed", type } }, { status, headers: { "retry-after": "0" } }),
    );
    const parts = await collect(
      await createModelProvider({ apiKey: "test-key", fetch: fetcher }).streamCompletion(model, {
        providerOptions: { raycast },
        messages: [{ role: "user", content: [{ type: "text", text: "Hi" }] }],
      }),
    );
    expect(parts.some((part) => part.type === "error")).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(attempts);
  });

  it("does not retry after streaming text", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(
      sse([
        { type: "stream-start", warnings: [] },
        { type: "text-start", id: "t" },
        { type: "text-delta", id: "t", delta: "Partial" },
        { type: "error", error: { message: "Service unavailable", statusCode: 503 } },
      ]),
    );
    const provider = createModelProvider({ apiKey: "test-key", fetch: fetcher });
    const parts = await collect(
      await provider.streamCompletion(model, {
        providerOptions: { raycast },
        messages: [{ role: "user", content: [{ type: "text", text: "Hi" }] }],
      }),
    );
    expect(parts.some((part) => part.type === "text-delta")).toBe(true);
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
      providerOptions: { raycast },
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
        providerOptions: { raycast },
        temperature: 0.5,
        messages: [{ role: "user", content: [{ type: "text", text: "Hi" }] }],
      },
    ),
  );
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).temperature).toBeUndefined();
});

describe("Ask and Compare", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock("../src/gateway-settings");
    vi.resetModules();
  });

  it("compares both routes of a single model and keeps the selected ID for follow-ups", async () => {
    const settings = { apiKey: "test-key", tokenPassOnly: false, cache: new Map<string, string>() };
    const entry = { id: "vendor/test", name: "Test", type: "language", token_pass: true };
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async url =>
      String(url).endsWith("/models") ? Response.json({ data: [entry] }) : completion(),
    );
    vi.doMock("../src/gateway-settings", () => ({ gatewaySettings: () => settings }));
    vi.stubGlobal("fetch", fetcher);
    const { streamAIResponse, askMultipleModels } = await import("../src/services/ai");
    const messages = [{ role: "user" as const, content: "Test" }];
    const choices = await createCatalog(settings).commandModels("");
    expect(choices.map(m => m.title)).toEqual(["Test (Vercel)", "Test (Vercel Token Pass)"]);
    const ids = choices.map(m => m.id);
    const ask = await streamAIResponse(messages, vi.fn(), ids[0]);
    expect(ask.model).toBe(ids[0]);
    const results = await askMultipleModels(messages, ids, vi.fn());
    expect(results.map(r => r.model)).toEqual(ids);
    expect(results.map(r => r.status)).toEqual(["completed", "completed"]);
    const calls = fetcher.mock.calls.slice(2);
    expect(calls.map(([, init]) => new Headers(init?.headers).get("ai-language-model-id"))).toEqual([entry.id, entry.id, entry.id]);
    const routes = calls.map(([, init]) => JSON.parse(String(init?.body)).providerOptions?.gateway);
    expect(routes).toEqual([undefined, undefined, { only: ["token-pass"] }]);
  });

  it("sends each selection with its effort and only Token Pass, blocking removed IDs", async () => {
    const settings = { apiKey: "pass-test", tokenPassOnly: true, cache: new Map<string, string>() };
    const entries = ["test/model-a", "test/model-b"].map(id => ({
      id, name: id, type: "language", token_pass: true,
      reasoning_options: [{ type: "effort", values: ["low", "max"] }],
    }));
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async url =>
      String(url).endsWith("/models") ? Response.json({ data: entries }) : completion(),
    );
    vi.doMock("../src/gateway-settings", () => ({ gatewaySettings: () => settings }));
    vi.stubGlobal("fetch", fetcher);
    const { streamAIResponse, askMultipleModels } = await import("../src/services/ai");
    const messages = [{ role: "user" as const, content: "Test" }];
    const options = await createCatalog(settings).commandModels("");
    const ids = options.map(({ id }) => id);
    const ask = await streamAIResponse(messages, vi.fn(), ids[0], "low");
    expect(ask.fullResponse).toBe("Hello");
    const compare = await askMultipleModels(messages, [...ids, "test/removed"], vi.fn(), "max");
    expect(compare.map(r => r.status)).toEqual(["completed", "completed", "error"]);
    expect(compare[2].error?.message).toContain("Token Pass");
    expect(fetcher).toHaveBeenCalledTimes(4);
    const requests = fetcher.mock.calls.slice(1).map(([, init]) => JSON.parse(String(init?.body)));
    expect(requests.map(body => body.reasoning)).toEqual(["low", "max", "max"]);
    for (const body of requests) expect(body.providerOptions.gateway.only).toEqual(["token-pass"]);
  });
});

describe("Ask AI by Vercel tools", () => {
  const entries = [
    { id: "vendor/alpha-3", name: "Alpha 3", type: "language", token_pass: true },
    { id: "vendor/beta", name: "Beta", type: "language", token_pass: true },
    { id: "vendor/gamma", name: "Gamma", type: "language" },
  ];
  const pass = "token-pass/vendor/alpha-3";

  function setup(tokenPassOnly = false, models = entries) {
    const settings = { apiKey: "test-key", preferred: "vendor/beta", tokenPassOnly, cache: new Map<string, string>() };
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async url =>
      String(url).endsWith("/models") ? Response.json({ data: models }) : completion(),
    );
    vi.doMock("../src/gateway-settings", () => ({ gatewaySettings: () => settings }));
    vi.stubGlobal("fetch", fetcher);
    return fetcher;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock("../src/gateway-settings");
    vi.resetModules();
  });

  it("searches the active catalog without generation or leaking settings", async () => {
    const fetcher = setup();
    const list = (await import("../src/tools/list-models")).default;
    const all = await list({});
    expect(all.total).toBe(5);
    expect(all.models[0].id).toBe("vendor/beta");
    expect(JSON.stringify(all)).not.toContain("test-key");
    expect(await list({ query: "ALPHA-3", tokenPassOnly: true })).toEqual({
      total: 1, nextOffset: null, models: [{ id: pass, title: "Alpha 3 (Vercel Token Pass)" }],
    });
    expect((await list({ query: "missing" })).models).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("paginates a large catalog without a second fetch", async () => {
    const fetcher = setup(false, Array.from({length: 23}, (_, i) => ({...entries[2], id: "vendor/model-"+i})));
    const list = (await import("../src/tools/list-models")).default;
    const first = await list({});
    expect(first.nextOffset).toBe(20);
    const next = await list({offset: first.nextOffset!});
    expect(next.models).toHaveLength(3);
    expect(next.nextOffset).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("shows the chosen route and question, then sends one Token Pass request", async () => {
    const fetcher = setup();
    const tool = await import("../src/tools/ask-model");
    const input = { model: pass, question: "Say hello" };
    const dialog = await tool.confirmation(input);
    expect(dialog?.message).toContain("Token Pass only");
    expect(dialog?.info?.map(item=>item.value)).toEqual([pass,input.question]);
    expect(fetcher).not.toHaveBeenCalled();
    expect(await tool.default(input)).toEqual({model:pass,response:"Hello"});
    expect(fetcher).toHaveBeenCalledTimes(3);
    const init = fetcher.mock.calls[2][1];
    expect(new Headers(init?.headers).get("ai-language-model-id")).toBe("vendor/alpha-3");
    const body = JSON.parse(String(init?.body));
    expect(body.providerOptions.gateway.only).toEqual(["token-pass"]);
    expect(JSON.stringify(body.prompt)).toContain(input.question);
  });

  it("confirms spending, compares distinct routes once and retains a successful answer", async () => {
    const fetcher = setup();
    const tool = await import("../src/tools/compare-models");
    const input = {models:["vendor/beta", pass, pass],question:"Say hello"};
    expect((await tool.confirmation(input))?.message).toContain("AI Gateway credits");
    expect(fetcher).not.toHaveBeenCalled();
    await (await import("../src/tools/list-models")).default({});
    fetcher.mockResolvedValueOnce(completion()).mockResolvedValueOnce(completion(true));
    const results=await tool.default(input);
    expect(results).toEqual([{model:"vendor/beta",response:"Hello"},{model:pass,error:expect.any(String)}]);
    const requests = fetcher.mock.calls.slice(2).map(([,init])=>JSON.parse(String(init?.body)));
    expect(requests.map(b=>b.providerOptions?.gateway)).toEqual([undefined,{only:["token-pass"]}]);
    expect(requests[0].prompt).toEqual(requests[1].prompt);
  });

  it("stops before generation for a missing, disallowed, duplicate or empty selection", async () => {
    const fetcher = setup(true);
    const ask = (await import("../src/tools/ask-model")).default;
    const compare = (await import("../src/tools/compare-models")).default;
    await expect(ask({model:pass,question:"  "})).rejects.toThrow("question");
    await expect(compare({models:[pass,pass],question:"x"})).rejects.toThrow("different");
    expect(fetcher).not.toHaveBeenCalled();
    await expect(ask({model:"vendor/alpha-3",question:"x"})).rejects.toThrow("Unavailable");
    await expect(compare({models:[pass,"made/up"],question:"x"})).rejects.toThrow("Unavailable");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toContain("/coding-agent/v1/models");
  });
});
