import test from "node:test";
import assert from "node:assert/strict";
import { lookup, parseDetail, parseResults, literal } from "../src/data.ts";
import { samples } from "../src/samples.ts";
test("recent vs targeted queries never include unrelated sources", () => {
  assert.deepEqual(lookup("note", "  ", 20), { name: "list_notes", arguments: { limit: 20 } });
  assert.deepEqual(lookup("summary", "", 20), {
    name: "get_summaries",
    arguments: { level: "conversation", brief: true, limit: 20 },
  });
  assert.deepEqual(lookup("summary", "  price ", 40), {
    name: "search",
    arguments: { type: "summary", query: "price", limit: 40 },
  });
  assert.equal(lookup("note", "pricing", 20).arguments.type, "note");
});
test("summary groups, search results and note dates", () => {
  const a = { id: "summary:1", from: "2026-12-01", title: "A", snippet: "Summary", provisional: true };
  const b = { id: "note:2", start: "2026-12-03", title: null, tldr: "Call" };
  const result = parseResults({ days: [{ summaries: [a] }, { summaries: [] }] }, "summary", false);
  assert.equal(result[0].when, a.from);
  assert.equal(result[0].provisional, true);
  assert.equal(parseResults({ notes: [b] }, "note", false)[0].excerpt, "Call");
  assert.equal(parseResults({ results: [{ id: "note:a", snippet: "Matched" }] }, "note", true)[0].excerpt, "Matched");
  assert.throws(() => parseResults({ days: "wrong" }, "summary", false));
});
test("detail text, provisional labels, and remote images", () => {
  assert.equal(parseDetail({ id: "note:1", notes: "Public", my_notes: "Private" }), "Public\n\nMy notes\nPrivate");
  assert.equal(parseDetail({ id: "summary:1", provisional: true, summary: "Text" }), "Preliminary summary\n\nText");
  assert.ok(!literal("![image](https://example.org/a)").includes("!["));
  assert.ok(!literal("<img src='a'>").startsWith("<"));
});
test("offline sample search supports both sources", () => {
  assert.equal(samples("summary", "MAYA").length, 1);
  assert.equal(samples("note", "Maya").length, 1);
  assert.equal(samples("note", "unlikely term").length, 0);
});
