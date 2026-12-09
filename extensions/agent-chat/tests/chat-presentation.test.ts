import assert from "node:assert/strict";
import { test } from "node:test";
import type { Turn } from "../src/lib/conversation.ts";
import {
  answerMarkdown,
  conversationMarkdown,
  conversationPrimaryAction,
  previewText,
  rowStatus,
} from "../src/lib/chat-presentation.ts";

const turn: Turn = {
  id: "turn",
  question: "A long question that belongs in the navigation",
  context: "Selected source text",
  answer: "**The answer.**\n\n- A useful detail",
  reasoning: "Private reasoning",
  status: "complete",
  model: "fixture-model",
  usage: { input: 12, output: 17, total: 29 },
  elapsedMs: 800,
  estimatedCost: { min: 0.001, max: 0.001, source: "configured" },
};

test("the reading pane shows the answer without duplicating input, reasoning or statistics", () => {
  assert.equal(answerMarkdown(turn), turn.answer);
  assert.equal(rowStatus(turn), undefined);
  assert.equal(previewText("  a\n  b  "), "a b");
  assert.equal(previewText("😀😀😀😀", 3), "😀😀…");
});

test("streaming status distinguishes waiting, thinking and responding", () => {
  const waiting = {
    ...turn,
    status: "streaming" as const,
    answer: "",
    reasoning: "",
  };
  const thinking = { ...waiting, reasoning: "First, consider the question." };
  const answering = { ...thinking, answer: "Partial answer" };
  assert.match(answerMarkdown(waiting), /Waiting for response/);
  assert.match(answerMarkdown(thinking), /Thinking….*\n\nFirst, consider/s);
  assert.equal(rowStatus(thinking), "Thinking…");
  assert.equal(rowStatus(answering), "Generating…");
  assert.equal(answerMarkdown(answering), "Partial answer");
});

test("partial responses, regeneration notices and replacement outcomes remain visible", () => {
  const stopped = { ...turn, status: "stopped" as const };
  assert.match(answerMarkdown(stopped), /Stopped.*not included/s);
  assert.equal(rowStatus(stopped), "Stopped");
  const failed = {
    ...turn,
    status: "error" as const,
    error: "Connection lost",
  };
  assert.match(answerMarkdown(failed), /Request failed:.*Connection lost/);
  assert.match(
    answerMarkdown({ ...turn, regenerationNotice: "Previous answer retained" }),
    /Previous answer retained/,
  );
  const rejected = {
    turnId: turn.id,
    status: "not-replaced" as const,
    reason: "Selection changed. No text was replaced.",
  };
  assert.match(
    answerMarkdown(turn, rejected),
    /Not replaced.*Selection changed/s,
  );
  assert.equal(rowStatus(turn, rejected), "Not replaced");
  assert.equal(
    answerMarkdown({ ...turn, id: "another" }, rejected),
    turn.answer,
  );
});

test("Return continues a chat, uses text-action results, and handles active or interrupted requests", () => {
  const state = { running: false, replacing: false, latest: turn };
  assert.equal(conversationPrimaryAction(state), "compose");
  assert.equal(
    conversationPrimaryAction({ ...state, copyFirst: true }),
    "copy",
  );
  assert.equal(
    conversationPrimaryAction({
      ...state,
      latest: { ...turn, status: "stopped" },
    }),
    "retry",
  );
  assert.equal(
    conversationPrimaryAction({
      ...state,
      latest: { ...turn, status: "error" },
    }),
    "retry",
  );
  assert.equal(
    conversationPrimaryAction({ ...state, running: true, copyFirst: true }),
    "stop",
  );
  assert.equal(
    conversationPrimaryAction({ ...state, replacing: true, copyFirst: true }),
    "cancelReplacement",
  );
});

test("the conversation is a chronological reading surface with visually distinct questions and Markdown answers", () => {
  const first = {
    ...turn,
    question: "What is **SSE**?\nSecond line",
    context: undefined,
  };
  const second = {
    ...turn,
    id: "second",
    question: "And WebSockets?",
    answer: "Second answer",
    context: "Original selected text",
  };
  const markdown = conversationMarkdown([first, second]);
  assert.ok(
    markdown.startsWith(
      "> **You** · What is \\*\\*SSE\\*\\*?\n> Second line\n\n",
    ),
  );
  assert.ok(
    markdown.includes(
      first.answer + "\n\n&nbsp;\n\n> **You** · And WebSockets?",
    ),
  );
  assert.ok(markdown.endsWith("_Selected text attached_\n\nSecond answer"));
  assert.ok(!markdown.includes("Original selected text"));
  assert.ok(!markdown.includes("Private reasoning"));
  assert.ok(!markdown.includes("fixture-model"));
});

test("an interrupted code fence cannot swallow the next question or the stopped notice", () => {
  const stopped = {
    ...turn,
    answer: "```ts\nconst x = 1;",
    status: "stopped" as const,
  };
  const next = {
    ...turn,
    id: "next",
    question: "Continue?",
    context: undefined,
  };
  const markdown = conversationMarkdown([stopped, next]);
  assert.ok(markdown.includes("```ts\nconst x = 1;\n```\n\n_Stopped."));
  assert.ok(markdown.includes("\n\n&nbsp;\n\n> **You** · Continue?"));
  assert.ok(!markdown.includes("\n---\n"));
  assert.equal(stopped.answer, "```ts\nconst x = 1;");
});
