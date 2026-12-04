import assert from "node:assert/strict";
import { test } from "node:test";
import { fold, matchesQuery } from "../src/search";

const task = (title: string, description = "", tags: string[] = []) => ({ title, description, tags });

test("fold removes case, accents and the letters NFD leaves whole", () => {
  assert.equal(fold("Żółw"), "zolw");
  assert.equal(fold("ŁÓDŹ Đuro Øl Crème"), "lodz duro ol creme");
});

test("zolw matches Żółw", () => {
  assert.ok(matchesQuery(task("Kupić Żółw"), "zolw"));
  assert.ok(matchesQuery(task("zolw"), "ŻÓŁW"));
});

test("matches title, description and tags", () => {
  assert.ok(matchesQuery(task("a", "Call the dentist"), "dentist"));
  assert.ok(matchesQuery(task("a", "", ["errands"]), "errand"));
  assert.ok(!matchesQuery(task("a", "b", ["c"]), "zzz"));
});

test("words are ANDed in any order", () => {
  const t = task("Write report", "for finance", ["work"]);
  assert.ok(matchesQuery(t, "finance write"));
  assert.ok(matchesQuery(t, "  report   work "));
  assert.ok(!matchesQuery(t, "report home"));
});

test("#word matches tag names only", () => {
  const granola = task("Homemade granola batch");
  const tagged = task("Laundry", "", ["home"]);
  assert.ok(!matchesQuery(granola, "#home"));
  assert.ok(matchesQuery(tagged, "#home"));
  assert.ok(matchesQuery(tagged, "#HOME laundry"));
  assert.ok(matchesQuery(task("x", "", ["Życie"]), "#zycie"));
});

test("empty query matches everything; null fields are fine", () => {
  assert.ok(matchesQuery(task("anything"), ""));
  assert.ok(matchesQuery({ title: "t", description: null, tags: null }, "t"));
});
