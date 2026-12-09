import assert from "node:assert/strict";
import { once } from "node:events";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { test, type TestContext } from "node:test";
import { type Message, streamChat } from "../src/lib/chat-api.ts";
import { ChatSession } from "../src/lib/chat-session.ts";

async function listen(
  t: TestContext,
  handler: (request: IncomingMessage, response: ServerResponse) => void,
) {
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return `http://127.0.0.1:${address.port}`;
}

function event(data: object | "[DONE]") {
  return `data: ${typeof data === "string" ? data : JSON.stringify(data)}\n\n`;
}

// Both integrations use an ephemeral loopback fixture and invented bearer tokens.
// No real provider, clipboard, or Raycast account is accessed.
test(
  "real HTTP streaming carries multi-turn context and binds keys to switched endpoints",
  { timeout: 5000 },
  async (t) => {
    const requests: {
      path: string | undefined;
      key: string | undefined;
      body: { model: string; messages: Message[]; stream: boolean };
    }[] = [];
    const base = await listen(t, (request, response) => {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (part) => {
        body += part;
      });
      request.on("end", () => {
        requests.push({
          path: request.url,
          key: request.headers.authorization,
          body: JSON.parse(body),
        });
        response.writeHead(200, { "Content-Type": "text/event-stream" });
        response.write(
          event({
            choices: [
              {
                delta: { content: `Response ${requests.length}` },
                finish_reason: "stop",
              },
            ],
          }),
        );
        response.end(
          event({
            choices: [],
            usage: {
              prompt_tokens: 12,
              completion_tokens: 4,
              total_tokens: 16,
            },
          }) + event("[DONE]"),
        );
      });
    });
    const session = new ChatSession();
    await session.send("First question", {
      profile: {
        endpoint: `${base}/one/v1`,
        model: "one",
        apiKey: "fake-one",
        includeUsage: true,
      },
    });
    await session.send("Follow-up", {
      profile: {
        endpoint: `${base}/two/v1`,
        model: "two",
        apiKey: "fake-two",
        includeUsage: true,
      },
    });
    assert.deepEqual(
      requests.map((r) => [r.path, r.key, r.body.model]),
      [
        ["/one/v1/chat/completions", "Bearer fake-one", "one"],
        ["/two/v1/chat/completions", "Bearer fake-two", "two"],
      ],
    );
    assert.deepEqual(requests[1].body.messages, [
      { role: "user", content: "First question" },
      { role: "assistant", content: "Response 1" },
      { role: "user", content: "Follow-up" },
    ]);
    assert.equal(session.getSnapshot().stats.total, 32);
    assert.equal(session.getSnapshot().turns[1].answer, "Response 2");
  },
);

test(
  "aborting a live HTTP response interrupts the SSE reader",
  { timeout: 5000 },
  async (t) => {
    const base = await listen(t, (request, response) => {
      request.resume();
      response.writeHead(200, { "Content-Type": "text/event-stream" });
      response.write(event({ choices: [{ delta: { content: "Partial" } }] }));
      // Leave the connection open; the client must cancel without waiting for DONE.
    });
    const controller = new AbortController();
    const stream = streamChat(
      { endpoint: `${base}/v1`, model: "fixture" },
      [{ role: "user", content: "Test" }],
      controller.signal,
    );
    const first = await stream.next();
    assert.deepEqual(first.value, {
      type: "delta",
      content: "Partial",
      reasoning: "",
    });
    controller.abort();
    await assert.rejects(stream.next(), { name: "AbortError" });
  },
);
