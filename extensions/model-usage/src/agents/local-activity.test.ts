import assert from "node:assert/strict";
import { mkdtemp, writeFile, appendFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { localActivity, readSession } from "./local-activity.ts";

const timestamp = "2026-12-15T07:45:00Z";
const now = Date.parse(timestamp);

test("Claude session index deduplicates messages, includes cache writes, and stores only counters", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "usage-log-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, "my-private-session.jsonl");
  const event = {
    timestamp,
    type: "assistant",
    requestId: "private-request",
    message: {
      model: "claude-opus-5-5",
      id: "private-id",
      content: "secret message",
      usage: { input_tokens: 10, cache_read_input_tokens: 30, cache_creation_input_tokens: 10, output_tokens: 5 },
    },
  };
  await writeFile(file, JSON.stringify(event) + "\n" + JSON.stringify(event) + "\n{partial\n");
  const index = new Map<string, string>();
  const rows = await localActivity(root, "claude", index, Math.min(now, Date.now()));
  assert.deepEqual(rows, [
    { model: "claude-opus-5-5", date: "2026-12-15", input: 50, cached: 30, output: 5, cost: 196 / 1e6 },
  ]);
  assert.doesNotMatch(JSON.stringify([...index]), /private|secret/);
  assert.deepEqual(await localActivity(root, "claude", index, Math.min(now, Date.now())), rows);
  await appendFile(file, JSON.stringify({ ...event, requestId: "new" }) + "\n");
  assert.equal((await localActivity(root, "claude", index, Math.min(now, Date.now())))[0].input, 100);
});

test("Codex uses per-call increments and does not double-count cached or reasoning tokens", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "usage-log-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, "session.jsonl");
  const model = { type: "turn_context", payload: { model: "gpt-6.3-astra" } };
  const tokens = {
    type: "event_msg",
    timestamp,
    payload: {
      type: "token_count",
      info: {
        total_token_usage: { total_tokens: 5000 },
        last_token_usage: { input_tokens: 100, cached_input_tokens: 50, output_tokens: 10, reasoning_output_tokens: 5 },
      },
    },
  };
  await writeFile(file, [model, tokens, tokens].map((value) => JSON.stringify(value)).join("\n"));
  assert.deepEqual(await readSession(file, "codex"), [
    { date: "2026-12-15", model: "gpt-6.3-astra", input: 100, output: 10, cached: 50, cost: 820 / 1e6 },
  ]);
});
