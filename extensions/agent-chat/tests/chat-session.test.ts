import assert from "node:assert/strict";
import { test } from "node:test";
import { type Message, type StreamEvent } from "../src/lib/chat-api.ts";
import { ChatSession } from "../src/lib/chat-session.ts";
import { type ChatConfig } from "../src/lib/model.ts";
import { sessionMetrics } from "../src/lib/conversation.ts";

const first: ChatConfig = {
  endpoint: "https://first.example/v1",
  model: "first",
  apiKey: "first-key",
  systemPrompt: "Be brief.",
  pricing: { inputPerMillion: 1, outputPerMillion: 2 },
};
const second: ChatConfig = {
  endpoint: "https://second.example/v1",
  model: "second",
  apiKey: "second-key",
  systemPrompt: "Be accurate.",
};
const delta = (content: string, reasoning = ""): StreamEvent => ({
  type: "delta",
  content,
  reasoning,
});
const usage: StreamEvent = {
  type: "usage",
  usage: { input: 10, output: 5, total: 15 },
};

test("sessions retain completed context, isolate credentials, and apply template instructions per turn", async () => {
  const calls: { profile: ChatConfig; messages: Message[] }[] = [];
  const session = new ChatSession(async function* (profile, messages) {
    calls.push({ profile, messages });
    yield delta(`Answer ${calls.length}`, "Private reasoning");
    yield usage;
  });
  const snapshots = [session.getSnapshot()];
  const unsubscribe = session.subscribe(() =>
    snapshots.push(session.getSnapshot()),
  );
  const original = await session.send("  selected text\n", {
    profile: first,
    instructions: "Summarize.",
  });
  assert.ok(original);
  assert.equal(original.status, "complete");
  assert.deepEqual(original.estimatedCost, {
    min: 0.00002,
    max: 0.00002,
    source: "configured",
  });
  assert.equal(original.endpointHost, "first.example");
  assert.deepEqual(calls[0].messages, [
    { role: "system", content: "Be brief.\n\nSummarize." },
    { role: "user", content: "  selected text\n" },
  ]);
  assert.equal(snapshots[0].turns.length, 0);
  assert.ok(
    snapshots.some(
      (snapshot) =>
        snapshot.running && snapshot.turns[0]?.answer === "Answer 1",
    ),
  );
  assert.equal(
    snapshots.find((snapshot) => snapshot.running)?.turns[0].answer,
    "",
  );
  const regenerated = await session.regenerateLast(original.id, second);
  assert.ok(regenerated);
  assert.equal(regenerated.model, "second");
  assert.equal(calls[1].profile.apiKey, "second-key");
  assert.deepEqual(calls[1].messages, [
    { role: "system", content: "Be accurate.\n\nSummarize." },
    { role: "user", content: "  selected text\n" },
  ]);
  assert.equal(session.getSnapshot().turns.length, 1);
  await session.send("Why?", { profile: second });
  assert.deepEqual(calls[2].messages, [
    { role: "system", content: "Be accurate." },
    { role: "user", content: "  selected text\n" },
    { role: "assistant", content: "Answer 2" },
    { role: "user", content: "Why?" },
  ]);
  assert.equal(await session.regenerateLast(original.id, first), undefined);
  const snapshot = session.getSnapshot();
  assert.equal(snapshot.stats.requests, 3);
  assert.equal(snapshot.stats.total, 45);
  assert.equal(snapshot.stats.priced, 1);
  assert.deepEqual(snapshot.stats.estimatedCost, {
    min: 0.00002,
    max: 0.00002,
  });
  assert.equal(snapshot.turns.length, 2);
  unsubscribe();
});

test("original selection remains separate from the question and is sent intact on retry and follow-up", async () => {
  const requests: Message[][] = [];
  const session = new ChatSession(async function* (_profile, messages) {
    requests.push(messages);
    yield delta("Answer");
  });
  const question = "Explain this";
  const context = "  selected text\n\nwith exact formatting\n";
  const original = await session.send(question, { profile: first, context });
  assert.ok(original);
  assert.equal(original.question, question);
  assert.equal(original.context, context);
  const userMessage = {
    role: "user",
    content: `${question}\n\nSelected text:\n${context}`,
  };
  assert.deepEqual(requests[0].at(-1), userMessage);
  await session.regenerateLast(original.id, first);
  assert.deepEqual(requests[1].at(-1), userMessage);
  await session.send("Why?", { profile: first });
  assert.deepEqual(requests[2].slice(-3), [
    userMessage,
    { role: "assistant", content: "Answer" },
    { role: "user", content: "Why?" },
  ]);
});

test("failed regeneration retains the last valid answer while counting the attempt", async () => {
  let calls = 0;
  const session = new ChatSession(async function* () {
    if (++calls === 1) {
      yield delta("Original answer");
      yield usage;
    } else if (calls === 2) {
      yield delta("Incomplete");
      throw new Error("Connection lost");
    } else yield delta("New answer");
  });
  const firstAnswer = await session.send("Question", { profile: first });
  assert.ok(firstAnswer);
  const failure = await session.regenerateLast(firstAnswer.id, first);
  assert.equal(failure?.status, "error");
  const after = session.getSnapshot();
  assert.equal(after.turns[0].id, firstAnswer.id);
  assert.equal(after.turns[0].answer, "Original answer");
  assert.match(after.turns[0].regenerationNotice ?? "", /Connection lost/);
  assert.equal(after.stats.requests, 2);
  assert.equal(after.stats.reported, 1);
  assert.equal(after.lastRequest?.status, "error");
  assert.equal(after.lastRequest?.usage, undefined);
  assert.equal(after.lastRequest?.estimatedCost, undefined);
  assert.deepEqual(after.turns[0].usage, usage.usage);
  const regenerated = await session.regenerateLast(firstAnswer.id, first);
  assert.equal(regenerated?.answer, "New answer");
  assert.equal(session.getSnapshot().turns[0].regenerationNotice, undefined);
});

test("cancellation preserves partial text and prevents overlapping requests or reset", async () => {
  let unblock!: () => void;
  const firstDelta = new Promise<void>((resolve) => {
    unblock = resolve;
  });
  const session = new ChatSession(async function* (
    _profile,
    _messages,
    signal,
  ) {
    yield delta("Partial");
    unblock();
    await new Promise<void>((_resolve, reject) => {
      if (signal.aborted) reject(signal.reason);
      else
        signal.addEventListener("abort", () => reject(signal.reason), {
          once: true,
        });
    });
  });
  const pending = session.send("Question", { profile: first });
  assert.equal(session.getSnapshot().running, true);
  assert.equal(await session.send("Overlap", { profile: second }), undefined);
  assert.equal(session.reset(), false);
  await firstDelta;
  session.stop();
  const stopped = await pending;
  assert.equal(stopped?.status, "stopped");
  assert.equal(stopped?.answer, "Partial");
  assert.equal(session.getSnapshot().running, false);
  assert.match(
    sessionMetrics(session.getSnapshot().stats),
    /Reported tokens:\*\* Unavailable/,
  );
  assert.equal(session.getSnapshot().stats.requests, 1);
  assert.equal(session.reset(), true);
  assert.equal(session.getSnapshot().turns.length, 0);
  assert.equal(session.getSnapshot().stats.requests, 0);
  assert.equal(session.getSnapshot().lastRequest, undefined);
});

test("reasoning-only replies and failed attempts are not passed to later requests", async () => {
  const requests: Message[][] = [];
  const session = new ChatSession(async function* (_profile, messages) {
    requests.push(messages);
    if (requests.length === 1) yield delta("", "Thinking only");
    else yield delta("OK");
  });
  assert.equal(
    (await session.send("First", { profile: first }))?.status,
    "error",
  );
  await session.send("Second", { profile: first });
  assert.deepEqual(requests[1], [
    { role: "system", content: "Be brief." },
    { role: "user", content: "Second" },
  ]);
});
