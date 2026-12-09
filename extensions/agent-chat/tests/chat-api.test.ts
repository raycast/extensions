import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type StreamEvent,
  type Message,
  streamChat,
} from "../src/lib/chat-api.ts";
import { completionURL, type ChatConfig } from "../src/lib/model.ts";
import { buildMessages, type Turn } from "../src/lib/conversation.ts";

const config: ChatConfig = {
  endpoint: "https://example.com/v1",
  model: "test-model",
  apiKey: "test-key",
};
const messages: Message[] = [{ role: "user", content: "Hello" }];
const encoder = new TextEncoder();

function sse(parts: Uint8Array[]) {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const part of parts) controller.enqueue(part);
        controller.close();
      },
    }),
    { headers: { "Content-Type": "text/event-stream; charset=utf-8" } },
  );
}

function chunk(delta: object, finish_reason: string | null = null) {
  return `data: ${JSON.stringify({ choices: [{ delta, finish_reason }] })}\r\n\r\n`;
}

async function collect(stream: AsyncIterable<StreamEvent>) {
  const result: StreamEvent[] = [];
  for await (const delta of stream) result.push(delta);
  return result;
}

test("accepts API base URLs and full completions URLs", () => {
  assert.equal(
    completionURL("https://example.com/v1/"),
    "https://example.com/v1/chat/completions",
  );
  assert.equal(
    completionURL("https://example.com/v1/chat/completions/"),
    "https://example.com/v1/chat/completions",
  );
  assert.equal(
    completionURL("http://localhost:11434/v1"),
    "http://localhost:11434/v1/chat/completions",
  );
  assert.equal(
    completionURL("https://example.com/proxy/v1?tenant=test"),
    "https://example.com/proxy/v1/chat/completions?tenant=test",
  );
  assert.throws(() => completionURL("file:///tmp/chat"));
  assert.throws(() => completionURL("https://user:password@example.com"));
});

test("sends an OpenAI request and parses fragmented UTF-8 SSE with reasoning", async () => {
  const bytes = encoder.encode(
    ": keep-alive\r\n\r\n" +
      chunk({ role: "assistant" }) +
      chunk({ reasoning_content: "思考" }) +
      chunk({ content: "你好" }) +
      chunk({ content: "！" }) +
      chunk({}, "stop") +
      'data: {"choices":[],"usage":{"total_tokens":10}}\r\n\r\n' +
      "data: [DONE]\r\n\r\n",
  );
  const request: typeof fetch = async (input, init) => {
    assert.equal(input, "https://example.com/v1/chat/completions");
    assert.equal(init?.method, "POST");
    assert.equal(
      new Headers(init?.headers).get("Authorization"),
      "Bearer test-key",
    );
    assert.equal(init?.redirect, "error");
    assert.deepEqual(JSON.parse(String(init?.body)), {
      model: "test-model",
      messages,
      stream: true,
    });
    // Split every byte, including CRLF, JSON fields, and multi-byte CJK characters.
    return sse(Array.from(bytes, (byte) => Uint8Array.of(byte)));
  };
  assert.deepEqual(
    await collect(
      streamChat(config, messages, new AbortController().signal, request),
    ),
    [
      { type: "delta", content: "", reasoning: "思考" },
      { type: "delta", content: "你好", reasoning: "" },
      { type: "delta", content: "！", reasoning: "" },
    ],
  );
});

test("yields the first token before the HTTP stream finishes and supports anonymous endpoints", async () => {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const response = new Response(
    new ReadableStream<Uint8Array>({
      start: (value) => {
        controller = value;
      },
    }),
    {
      headers: { "Content-Type": "text/event-stream" },
    },
  );
  const request: typeof fetch = async (_, init) => {
    assert.equal(new Headers(init?.headers).has("Authorization"), false);
    return response;
  };
  const stream = streamChat(
    { ...config, apiKey: "" },
    messages,
    new AbortController().signal,
    request,
  );
  const first = stream.next();
  controller.enqueue(encoder.encode(chunk({ content: "First" })));
  assert.deepEqual(await first, {
    value: { type: "delta", content: "First", reasoning: "" },
    done: false,
  });
  controller.enqueue(encoder.encode(chunk({}, "stop") + "data: [DONE]\n\n"));
  assert.equal((await stream.next()).done, true);
  assert.equal(response.body?.locked, false);
});

test("handles multi-line SSE, LF, and a finish marker without DONE", async () => {
  const request: typeof fetch = async () =>
    sse([
      encoder.encode(
        'data: {"choices": [\ndata: {"delta":{"content":"OK"},"finish_reason":"stop"}]}\n\n',
      ),
    ]);
  assert.deepEqual(
    await collect(
      streamChat(config, messages, new AbortController().signal, request),
    ),
    [{ type: "delta", content: "OK", reasoning: "" }],
  );
});

test("surfaces HTTP and in-stream errors, invalid streams, and truncated output", async () => {
  const run = (request: typeof fetch) =>
    collect(
      streamChat(config, messages, new AbortController().signal, request),
    );
  await assert.rejects(
    run(async () =>
      Response.json({ error: { message: "Invalid API key" } }, { status: 401 }),
    ),
    /HTTP 401: Invalid API key/,
  );
  await assert.rejects(
    run(async () =>
      sse([encoder.encode('data: {"error":{"message":"Rate limited"}}\n\n')]),
    ),
    /Rate limited/,
  );
  await assert.rejects(
    run(async () => Response.json({ choices: [] })),
    /did not return an SSE stream/,
  );
  await assert.rejects(
    run(async () => sse([encoder.encode("data: invalid\n\n")])),
    /invalid streaming event/,
  );
  await assert.rejects(
    run(async () => sse([encoder.encode(chunk({ content: "Partial" }))])),
    /before the model finished/,
  );
  await assert.rejects(
    run(async () => sse([encoder.encode(chunk({}, "length"))])),
    /output token limit/,
  );
});

test("passes cancellation to fetch", async () => {
  const controller = new AbortController();
  const request: typeof fetch = async (_, init) => {
    assert.equal(init?.signal, controller.signal);
    return await new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener(
        "abort",
        () => reject(init.signal?.reason),
        { once: true },
      );
    });
  };
  const result = collect(
    streamChat(config, messages, controller.signal, request),
  );
  controller.abort();
  await assert.rejects(result, { name: "AbortError" });
});

test("requests actual usage and reads the final usage-only event", async () => {
  const request: typeof fetch = async (url, init) => {
    assert.equal(url, "https://api.deepseek.com/v1/chat/completions");
    assert.deepEqual(JSON.parse(String(init?.body)), {
      model: "deepseek-flash",
      messages,
      stream: true,
      temperature: 0,
      max_tokens: 256,
      thinking: { type: "disabled" },
      stream_options: { include_usage: true },
    });
    return sse([
      encoder.encode(
        chunk({ content: "OK" }, "stop") +
          'data: {"choices":[],"usage":{"prompt_tokens":120,"completion_tokens":30,"total_tokens":150,"prompt_cache_hit_tokens":50}}\n\ndata: [DONE]\n\n',
      ),
    ]);
  };
  const result = await collect(
    streamChat(
      {
        endpoint: "https://api.deepseek.com/v1",
        model: "deepseek-chat",
        parameters: { temperature: 0, maxTokens: 256 },
        includeUsage: true,
      },
      messages,
      new AbortController().signal,
      request,
    ),
  );
  assert.deepEqual(result, [
    { type: "delta", content: "OK", reasoning: "" },
    {
      type: "usage",
      usage: { input: 120, output: 30, total: 150, cachedInput: 50 },
    },
  ]);
});

test("reports usage even when finish_reason indicates truncated generation", async () => {
  const events: StreamEvent[] = [];
  const request: typeof fetch = async () =>
    sse([
      encoder.encode(
        chunk({ content: "Partial" }, "length") +
          'data: {"usage":{"prompt_tokens":3,"completion_tokens":2,"prompt_tokens_details":{"cached_tokens":99}}}\n\ndata: [DONE]\n\n',
      ),
    ]);
  await assert.rejects(async () => {
    for await (const event of streamChat(
      config,
      messages,
      new AbortController().signal,
      request,
    ))
      events.push(event);
  }, /output token limit/);
  assert.deepEqual(events, [
    { type: "delta", content: "Partial", reasoning: "" },
    { type: "usage", usage: { input: 3, output: 2, total: 5 } },
  ]);
});

test("redacts echoed credentials in provider errors and does not call fetch after cancellation", async () => {
  const request: typeof fetch = async () =>
    Response.json(
      { error: { message: `Rejected ${config.apiKey}` } },
      { status: 401 },
    );
  await assert.rejects(
    collect(
      streamChat(config, messages, new AbortController().signal, request),
    ),
    (error: Error) =>
      error.message.includes("[redacted]") &&
      !error.message.includes(config.apiKey!),
  );
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    collect(
      streamChat(config, messages, controller.signal, async () => {
        assert.fail("Cancelled request must not call fetch");
      }),
    ),
    { name: "AbortError" },
  );
});

test("invalid bearer keys fail locally and unsupported usage options produce a corrective hint", async () => {
  const signal = new AbortController().signal;
  await assert.rejects(
    collect(
      streamChat(
        { ...config, apiKey: "invalid\nkey" },
        messages,
        signal,
        async () => {
          assert.fail("Invalid credentials must not reach fetch");
        },
      ),
    ),
    /API key must be a single line/,
  );
  const request: typeof fetch = async () =>
    Response.json(
      { error: { message: "Unsupported stream_options" } },
      { status: 400 },
    );
  await assert.rejects(
    collect(
      streamChat({ ...config, includeUsage: true }, messages, signal, request),
    ),
    /Disable Request Token Usage/,
  );
});

test("resends completed conversation turns in order, not failed turns or reasoning", () => {
  const turn: Turn = {
    id: "1",
    question: "My name is Ada",
    answer: "Nice to meet you",
    reasoning: "Private reasoning",
    status: "complete",
    model: "test-model",
  };
  const history: Turn[] = [
    turn,
    { ...turn, id: "2", status: "error" },
    { ...turn, id: "3", status: "stopped" },
  ];
  const question = "What's my name?";
  assert.deepEqual(
    buildMessages(" Be concise. ", history, {
      question,
      instructions: " Answer directly. ",
    }),
    [
      { role: "system", content: "Be concise.\n\nAnswer directly." },
      { role: "user", content: turn.question },
      { role: "assistant", content: turn.answer },
      { role: "user", content: "What's my name?" },
    ],
  );
  assert.deepEqual(buildMessages("", [], { question: "Hello" }), messages);
});
