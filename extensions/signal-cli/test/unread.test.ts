import assert from "node:assert/strict";
import { test } from "node:test";
import { groupByChat } from "../src/lib/unread.ts";

const m = (conversationId: string, sentAt: number) => ({ conversationId, sentAt });

test("groups by chat, newest chat first, message order kept", () => {
  const groups = groupByChat([m("a", 1), m("b", 2), m("a", 5), m("c", 3), m("b", 4)]);
  assert.deepEqual(
    groups.map((g) => g.map((x) => `${x.conversationId}${x.sentAt}`)),
    [["a1", "a5"], ["b2", "b4"], ["c3"]],
  );
});

test("empty input", () => {
  assert.deepEqual(groupByChat([]), []);
});
