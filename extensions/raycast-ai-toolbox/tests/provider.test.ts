import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fetchModels,
  mapHttpError,
  streamChatCompletion,
} from "../src/lib/provider";
import { ChatMessage } from "../src/types";

const messages: ChatMessage[] = [{ role: "user", content: "hi" }];
const baseCfg = {
  apiKey: "sk-test",
  baseUrl: "https://api.deepseek.com/v1",
  model: "deepseek-chat",
  timeoutMs: 5000,
};

function sseResponse(chunks: string[]): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const enc = new TextEncoder();
      for (const c of chunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

test("mapHttpError: status-specific, non-leaking hints", () => {
  assert.match(mapHttpError(401, '{"error":{"message":"bad key"}}').message, /API Key/);
  assert.match(mapHttpError(404, "").message, /\/v1|Model/);
  assert.match(mapHttpError(429, "").message, /限流|额度/);
  assert.match(mapHttpError(500, "").message, /服务端/);
});

test("streamChatCompletion: streams content + reasoning separately", async () => {
  globalThis.fetch = async () =>
    sseResponse([
      'data: {"choices":[{"delta":{"reasoning_content":"r1"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"a1"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"a2"}}]}\n\n',
      "data: [DONE]\n\n",
    ]);

  let answer = "";
  let reasoning = "";
  await streamChatCompletion(
    baseCfg,
    messages,
    {
      onContent: (t) => {
        answer += t;
      },
      onReasoning: (t) => {
        reasoning += t;
      },
    },
    new AbortController().signal,
  );
  assert.equal(answer, "a1a2");
  assert.equal(reasoning, "r1");
});

test("streamChatCompletion: sends Bearer auth and stream:true", async () => {
  let captured: { url: string; init: RequestInit } | undefined;
  globalThis.fetch = async (url, init) => {
    captured = { url: String(url), init: init as RequestInit };
    return sseResponse([
      'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
      "data: [DONE]\n\n",
    ]);
  };
  await streamChatCompletion(
    baseCfg,
    messages,
    { onContent: () => {}, onReasoning: () => {} },
    new AbortController().signal,
  );
  assert.ok(captured);
  assert.equal(captured!.url, "https://api.deepseek.com/v1/chat/completions");
  const headers = captured!.init.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer sk-test");
  const body = JSON.parse(String(captured!.init.body));
  assert.equal(body.stream, true);
  assert.equal(body.model, "deepseek-chat");
});

test("streamChatCompletion: maps HTTP error", async () => {
  globalThis.fetch = async () =>
    new Response('{"error":{"message":"nope"}}', {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  await assert.rejects(
    () =>
      streamChatCompletion(
        baseCfg,
        messages,
        { onContent: () => {}, onReasoning: () => {} },
        new AbortController().signal,
      ),
    /HTTP 401/,
  );
});

test("streamChatCompletion: handles non-streaming JSON fallback", async () => {
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({ choices: [{ message: { content: "direct" } }] }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  let answer = "";
  await streamChatCompletion(
    baseCfg,
    messages,
    {
      onContent: (t) => {
        answer += t;
      },
      onReasoning: () => {},
    },
    new AbortController().signal,
  );
  assert.equal(answer, "direct");
});

test("streamChatCompletion: user cancellation aborts mid-stream", async () => {
  const controller = new AbortController();
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      const enc = new TextEncoder();
      c.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"a"}}]}\n\n'));
    },
    pull() {
      /* never resolves: keep the stream open */
    },
  });
  globalThis.fetch = async () =>
    new Response(body, {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    });

  const promise = streamChatCompletion(
    baseCfg,
    messages,
    { onContent: () => {}, onReasoning: () => {} },
    controller.signal,
  );
  controller.abort();
  await assert.rejects(promise);
});

test("streamChatCompletion: timeout aborts a stalled request", async () => {
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      const enc = new TextEncoder();
      c.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"a"}}]}\n\n'));
    },
    pull() {
      /* keep open */
    },
  });
  globalThis.fetch = async () =>
    new Response(body, {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    });
  await assert.rejects(
    () =>
      streamChatCompletion(
        { ...baseCfg, timeoutMs: 40 },
        messages,
        { onContent: () => {}, onReasoning: () => {} },
        new AbortController().signal,
      ),
    (err: unknown) =>
      (err as { name?: string; message?: string }).name === "TimeoutError" ||
      /timed out|abort/i.test(String((err as Error).message)),
  );
});

test("fetchModels: parses and de-dupes ids", async () => {
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({ data: [{ id: "deepseek-chat" }, { id: "deepseek-chat" }, { id: "deepseek-reasoner" }] }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  const models = await fetchModels(baseCfg, new AbortController().signal);
  assert.deepEqual(
    models.map((m) => m.id),
    ["deepseek-chat", "deepseek-reasoner"],
  );
});
