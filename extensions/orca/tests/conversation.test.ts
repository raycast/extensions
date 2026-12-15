import assert from "node:assert/strict";
import { test } from "node:test";

import { readFileSync } from "node:fs";

import {
  isAnswered,
  latestError,
  latestReply,
  mergeFragments,
  parseConversation,
} from "../src/conversation.ts";
import { quote } from "../src/markdown.ts";

/** The result of `orca agent read`, shaped like a real Orca's. */
const agentRead = JSON.parse(
  readFileSync("tests/fixtures/agent-read.json", "utf8"),
).result;

test("a conversation keeps its messages and errors, and drops the tool calls", () => {
  const conversation = parseConversation(agentRead);

  assert.deepEqual(conversation.entries, [
    { role: "user", text: "Summarize the open pull requests." },
    { role: "assistant", text: "Let me look at them." },
    {
      role: "assistant",
      text: "There are two open pull requests: one fixes the export, one bumps a dependency.",
    },
    { role: "error", text: "Rate limit reached" },
  ]);
  assert.equal(conversation.state, "done");
  assert.equal(conversation.limited, true);
});

test("an error entry with no text says so rather than vanishing", () => {
  const conversation = parseConversation({ entries: [{ kind: "error" }] });

  assert.deepEqual(conversation.entries, [
    { role: "error", text: "Error without details." },
  ]);
});

test("no state is never read as done", () => {
  const conversation = parseConversation({
    entries: [
      { kind: "message", role: "user", text: "hi" },
      { kind: "message", role: "assistant", text: "hello" },
    ],
  });

  assert.equal(conversation.state, "unknown");
  assert.equal(isAnswered(conversation), false);
});

test("anything that is not a result reads as an empty conversation", () => {
  assert.deepEqual(parseConversation(undefined), {
    state: "unknown",
    entries: [],
    limited: false,
  });
  assert.deepEqual(
    parseConversation({ entries: "oops", state: 3 }).entries,
    [],
  );
});

test("the reply is the assistant's last message after the user's last one", () => {
  const answered = parseConversation({
    state: "done",
    entries: [
      { kind: "message", role: "user", text: "first" },
      { kind: "message", role: "assistant", text: "old reply" },
      { kind: "message", role: "user", text: "second" },
      { kind: "message", role: "assistant", text: "new reply" },
    ],
  });
  const asked = parseConversation({
    state: "done",
    entries: [
      { kind: "message", role: "assistant", text: "old reply" },
      { kind: "message", role: "user", text: "second" },
    ],
  });

  assert.equal(latestReply(answered), "new reply");
  assert.equal(isAnswered(answered), true);
  // The old reply belongs to the previous question.
  assert.equal(latestReply(asked), null);
  assert.equal(isAnswered(asked), false);
});

test("an error that closes the exchange means it was not answered", () => {
  const conversation = parseConversation(agentRead);

  assert.equal(latestError(conversation), "Rate limit reached");
  assert.equal(isAnswered(conversation), false);
});

test("a turn still working is not answered, whatever it has said so far", () => {
  const conversation = parseConversation({
    state: "working",
    entries: [
      { kind: "message", role: "user", text: "go" },
      { kind: "message", role: "assistant", text: "on it" },
    ],
  });

  assert.equal(isAnswered(conversation), false);
});

test("the fragments of one reply are joined, errors are not", () => {
  const entries = [
    { role: "user", text: "q" },
    { role: "assistant", text: "part one" },
    { role: "assistant", text: "part two" },
    { role: "error", text: "e1" },
    { role: "error", text: "e2" },
  ];

  assert.deepEqual(mergeFragments(entries), [
    { role: "user", text: "q" },
    { role: "assistant", text: "part one\n\npart two" },
    { role: "error", text: "e1" },
    { role: "error", text: "e2" },
  ]);
  assert.equal(entries.length, 5);
});

test("quoting puts every line in the block, so markdown in the text stays text", () => {
  assert.equal(quote("a *b*\n`c`"), "> a *b*\n> `c`");
});
