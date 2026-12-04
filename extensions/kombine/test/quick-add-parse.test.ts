import assert from "node:assert/strict";
import { test } from "node:test";
import { parseQuickAdd } from "../src/quick-add-parse";

test("plain title", () => {
  assert.deepEqual(parseQuickAdd("  Buy   milk "), {
    title: "Buy milk",
    tags: [],
    priority: undefined,
    dueInDays: undefined,
  });
});

test("tags, priority and date are stripped", () => {
  assert.deepEqual(parseQuickAdd("Buy milk #home #errands !high tomorrow"), {
    title: "Buy milk",
    tags: ["home", "errands"],
    priority: "HIGH",
    dueInDays: 1,
  });
});

test("priority aliases", () => {
  assert.equal(parseQuickAdd("a !1").priority, "HIGH");
  assert.equal(parseQuickAdd("a !2").priority, "MEDIUM");
  assert.equal(parseQuickAdd("a !3").priority, "LOW");
  assert.equal(parseQuickAdd("a !MED").priority, "MEDIUM");
  assert.equal(parseQuickAdd("a !low").priority, "LOW");
  assert.equal(parseQuickAdd("a !urgent").priority, undefined);
  assert.equal(parseQuickAdd("a !urgent").title, "a !urgent");
});

test("today/tomorrow only as the last word", () => {
  assert.equal(parseQuickAdd("Call mom today").dueInDays, 0);
  assert.equal(parseQuickAdd("Call mom Tomorrow").title, "Call mom");
  assert.equal(parseQuickAdd("Call mom tomorrow #family !low").dueInDays, 1);
  const mid = parseQuickAdd("today standup notes");
  assert.equal(mid.dueInDays, undefined);
  assert.equal(mid.title, "today standup notes");
  assert.equal(parseQuickAdd("todays plan").dueInDays, undefined);
  assert.equal(parseQuickAdd("Read constructor").dueInDays, undefined);
});

test("only tokens leaves an empty title; bare # stays in the title; duplicate tags dropped", () => {
  assert.equal(parseQuickAdd("#home !high today").title, "");
  assert.equal(parseQuickAdd("Item # 5").title, "Item # 5");
  assert.deepEqual(parseQuickAdd("a #x #x").tags, ["x"]);
});
