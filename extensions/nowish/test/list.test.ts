import { test } from "node:test";
import assert from "node:assert/strict";
import type { Current, Suggestion } from "../src/cli.ts";
import { NOW_ID, START_ID, buildView, isCurrentLine, parseLine, wasAlreadyRunning } from "../src/list.ts";

const running: Current = { id: 1, text: "写周报", tags: ["工作"], started_at: 1_000 };
const note = (value: string): Suggestion => ({ kind: "note", value, count: 0 });
const act = (value: string, count = 5): Suggestion => ({ kind: "activity", value, count });

test("parseLine splits text and tags like the app", () => {
  assert.deepEqual(parseLine("写周报 #工作"), { text: "写周报", tags: ["工作"] });
  assert.deepEqual(parseLine("写报告#工作"), { text: "写报告", tags: ["工作"] });
  assert.deepEqual(parseLine("learn C# today"), { text: "learn C# today", tags: [] });
  assert.deepEqual(parseLine("a #x #y #x"), { text: "a", tags: ["x", "y"] });
  assert.deepEqual(parseLine("a # b"), { text: "a # b", tags: [] });
});

test("isCurrentLine compares text and tag set", () => {
  assert.equal(isCurrentLine("写周报 #工作", running), true);
  assert.equal(isCurrentLine("#工作 写周报", running), true);
  assert.equal(isCurrentLine("写周报", running), false);
  assert.equal(isCurrentLine("写周报 #Work", running), false);
  assert.equal(isCurrentLine("写周报 #工作", null), false);
});

test("detects an activity that was already running", () => {
  assert.equal(wasAlreadyRunning(running, 1_500), false);
  assert.equal(wasAlreadyRunning(running, 2_501), true);
  assert.equal(wasAlreadyRunning(null, 99_999), false);
});

test("empty search: Now, Note, Recent; first note selected; running left out of Recent", () => {
  const v = buildView("  ", running, [
    note("写周报 #工作"),
    note("读书"),
    act("写周报 #工作"),
    act("跑步"),
    act("读书"),
  ]);
  assert.equal(v.now, true);
  assert.deepEqual(
    v.sections.map((s) => s.title),
    ["Note", "Recent"],
  );
  assert.deepEqual(
    v.sections[0].rows.map((r) => [r.value, r.running]),
    [
      ["写周报 #工作", true],
      ["读书", false],
    ],
  );
  assert.deepEqual(
    v.sections[1].rows.map((r) => r.value),
    ["跑步"],
  );
  assert.equal(v.selectedId, "note:写周报 #工作");
});

test("empty search with only history selects the first recent, never Now", () => {
  const v = buildView("", running, [act("跑步"), act("写周报 #工作")]);
  assert.deepEqual(
    v.sections.map((s) => s.title),
    ["Recent"],
  );
  assert.equal(v.selectedId, "activity:跑步");
});

test("recent is capped at three when notes exist", () => {
  const v = buildView("", null, [note("a"), act("b"), act("c"), act("d"), act("e")]);
  assert.equal(v.sections[1].rows.length, 3);
  assert.equal(buildView("", null, [act("b"), act("c"), act("d"), act("e")]).sections[0].rows.length, 4);
});

test("only the running row: Now is selected; nothing running and nothing to show: empty", () => {
  assert.equal(buildView("", running, []).selectedId, NOW_ID);
  const none = buildView("", null, []);
  assert.deepEqual(none, { sections: [], now: false, selectedId: undefined });
});

test("typing: Start first, no Now, suggestions after, Start selected", () => {
  const v = buildView(" fix ", running, [
    note("fix bug"),
    { kind: "tag", value: "fix #work ", count: 2 },
    act("fixture"),
  ]);
  assert.equal(v.now, false);
  assert.deepEqual(
    v.sections.map((s) => s.title),
    ["Start", "Suggestions"],
  );
  assert.equal(v.sections[0].rows[0].id, START_ID);
  assert.equal(v.sections[0].rows[0].value, "fix");
  assert.equal(v.selectedId, START_ID);
  assert.deepEqual(
    v.sections[1].rows.map((r) => r.kind),
    ["note", "tag", "activity"],
  );
  assert.equal(v.sections[1].rows[1].value, "fix #work ");
});

test("an unknown suggestion kind is treated as an activity", () => {
  const v = buildView("", null, [{ kind: "future", value: "x", count: 1 }]);
  assert.equal(v.sections[0].rows[0].kind, "activity");
});

test("before suggestions load, an empty search shows no Now row and selects nothing", () => {
  assert.deepEqual(buildView("", running, [], false), { sections: [], now: false, selectedId: undefined });
  // Typing doesn't wait: Start is there at once.
  assert.equal(buildView("a", running, [], false).selectedId, START_ID);
});
