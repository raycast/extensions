import assert from "node:assert/strict";
import { test } from "node:test";

import { readReply } from "./rpc";

const reply = (body: string, type: string) => new Response(body, { headers: { "content-type": type } });

test("reads a JSON reply", async () => {
  const message = await readReply(
    reply(JSON.stringify({ id: "a", result: { structuredContent: { ok: 1 } } }), "application/json"),
    "a",
  );
  assert.deepEqual(message.result?.structuredContent, { ok: 1 });
});

test("finds this request's answer in an event stream", async () => {
  const stream = [
    'event: message\ndata: {"jsonrpc":"2.0","method":"notifications/progress","params":{}}',
    'event: message\ndata: {"jsonrpc":"2.0","id":"b","result":{"content":[{"type":"text","text":"hi"}]}}',
    "",
  ].join("\n\n");
  const message = await readReply(reply(stream, "text/event-stream"), "b");
  assert.equal(message.result?.content?.[0].text, "hi");
});

test("says so when a stream ends without the answer", async () => {
  await assert.rejects(readReply(reply('data: {"id":"other"}\n\n', "text/event-stream"), "b"), /without an answer/);
});
