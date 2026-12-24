import assert from "node:assert/strict";
import { test } from "node:test";
import { eventSearchKeywords } from "./event-search";

test("finds attendees by name, address and shared domain without changing the event title", () => {
  const keywords = eventSearchKeywords({
    summary: "Weekly review",
    attendees: [
      { displayName: "Ari Lane", email: "ari@example.org" },
      { email: "kim@example.org" },
      { displayName: "Sam" },
      {},
    ],
  });
  assert.deepEqual(keywords, ["Ari Lane", "ari@example.org", "example.org", "kim@example.org", "Sam"]);
});

test("includes plain text and formatted agenda content without HTML attributes", () => {
  assert.deepEqual(eventSearchKeywords({ description: "Review the budget" }), ["Review the budget"]);
  assert.deepEqual(
    eventSearchKeywords({
      description: '<p>Research &amp; design</p><a href="https://example.org">Next&nbsp;steps</a>',
    }),
    ["Research & design Next steps"],
  );
});

test("events with no details still use native title search", () => {
  assert.deepEqual(eventSearchKeywords({ summary: "Lunch", description: null }), []);
});
