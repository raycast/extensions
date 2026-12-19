import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMessages } from "../src/lib/conversation";
import { Turn } from "../src/types";

function turn(
  id: number,
  query: string,
  answer: string,
  extra: Partial<Turn> = {},
): Turn {
  return {
    id,
    query,
    answer,
    reasoning: "",
    model: "deepseek-chat",
    status: "complete",
    ...extra,
  };
}

test("buildMessages: system + windowed history + current user", () => {
  const turns = [turn(1, "q1", "a1"), turn(2, "q2", "a2")];
  const messages = buildMessages(turns, "q3", {
    systemPrompt: "be nice",
    maxTurns: 10,
  });
  assert.deepEqual(messages, [
    { role: "system", content: "be nice" },
    { role: "user", content: "q1" },
    { role: "assistant", content: "a1" },
    { role: "user", content: "q2" },
    { role: "assistant", content: "a2" },
    { role: "user", content: "q3" },
  ]);
});

test("buildMessages: windows to the most recent maxTurns", () => {
  const turns = [turn(1, "q1", "a1"), turn(2, "q2", "a2"), turn(3, "q3", "a3")];
  const messages = buildMessages(turns, "q4", { maxTurns: 2 });
  assert.equal(messages.length, 5);
  assert.equal(messages[0].content, "q2");
  assert.equal(messages[messages.length - 2].content, "a3");
});

test("buildMessages: never resends reasoning, only the final answer", () => {
  const turns = [turn(1, "q1", "a1", { reasoning: "secret chain of thought" })];
  const messages = buildMessages(turns, "q2", { maxTurns: 10 });
  const assistant = messages.find((m) => m.role === "assistant");
  assert.equal(assistant?.content, "a1");
  assert.ok(!messages.some((m) => m.content.includes("chain of thought")));
});

test("buildMessages: skips incomplete turns (no answer yet)", () => {
  const turns = [
    turn(1, "q1", ""),
    turn(2, "q2", "a2"),
    turn(3, "q3", "a3", { status: "error", answer: "" }),
  ];
  const messages = buildMessages(turns, "q4", { maxTurns: 10 });
  // Only the completed q2/a2 pair plus the new query.
  assert.deepEqual(messages, [
    { role: "user", content: "q2" },
    { role: "assistant", content: "a2" },
    { role: "user", content: "q4" },
  ]);
});

test("buildMessages: no system message when prompt is blank", () => {
  const messages = buildMessages([], "hello", {
    systemPrompt: "   ",
    maxTurns: 10,
  });
  assert.deepEqual(messages, [{ role: "user", content: "hello" }]);
});
