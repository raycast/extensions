import assert from "node:assert/strict";
import { test } from "node:test";
import { addEntry, type HistoryEntry, searchEntries } from "../src/history.ts";

const entry = (id: string, openedAt = 0): HistoryEntry => ({ id, title: `Video ${id}`, channel: "Channel", openedAt });

test("moves a reopened video to the top without repeating it", () => {
  const entries = addEntry([entry("a"), entry("b")], entry("b", 5));
  assert.deepEqual(entries, [entry("b", 5), entry("a")]);
});

test("drops the oldest video once history is full", () => {
  let entries: HistoryEntry[] = [];
  for (let i = 0; i < 201; i++) entries = addEntry(entries, entry(String(i)));
  assert.equal(entries.length, 200);
  assert.equal(entries[0].id, "200");
  assert.equal(entries.at(-1)?.id, "1");
});

test("searches titles and channels", () => {
  const entries = [
    { id: "a", title: "But what is a neural network?", channel: "3Blue1Brown", openedAt: 0 },
    { id: "b", title: "Me at the zoo", channel: "jawed", openedAt: 0 },
  ];
  const ids = (query: string) => searchEntries(entries, query).map(({ id }) => id);
  assert.deepEqual(ids(" "), ["a", "b"]);
  assert.deepEqual(ids("3blue NEURAL"), ["a"]);
  assert.deepEqual(ids("jawed"), ["b"]);
  assert.deepEqual(ids("cooking"), []);
});
