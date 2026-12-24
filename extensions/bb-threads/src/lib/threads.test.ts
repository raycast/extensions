import { test } from "node:test";
import assert from "node:assert/strict";
import { groupAll, pickThreads, reasonFor, shortAgo, MAX_ITEMS, type BbThread } from "./threads.ts";

function thread(over: Partial<BbThread>): BbThread {
  return {
    id: "thr_x",
    projectId: "proj_a",
    title: "A thread",
    status: "idle",
    parentThreadId: null,
    archivedAt: null,
    lastReadAt: 100,
    latestAttentionAt: 50,
    updatedAt: 100,
    hasPendingInteraction: false,
    runtime: { displayStatus: "idle" },
    ...over,
  };
}

const projects = [{ id: "proj_a", name: "website" }];

test("an idle thread you've read is left off", () => {
  assert.equal(reasonFor(thread({})), null);
});

test("each reason is spotted", () => {
  assert.equal(reasonFor(thread({ status: "error" })), "error");
  assert.equal(reasonFor(thread({ runtime: { displayStatus: "error" } })), "error");
  assert.equal(reasonFor(thread({ hasPendingInteraction: true })), "waiting");
  assert.equal(reasonFor(thread({ latestAttentionAt: 200 })), "unread");
  assert.equal(reasonFor(thread({ latestAttentionAt: 200, lastReadAt: null })), "unread");
  assert.equal(reasonFor(thread({ status: "active" })), "running");
  assert.equal(reasonFor(thread({ status: "error", archivedAt: 1 })), null);
});

test("an error outranks a question, which outranks an unread reply, which outranks running", () => {
  const out = pickThreads(
    [
      thread({ id: "run", status: "active", statusChangedAt: 900 }),
      thread({ id: "unread", latestAttentionAt: 800 }),
      thread({ id: "err", status: "error", statusChangedAt: 10 }),
      thread({ id: "ask", hasPendingInteraction: true, statusChangedAt: 20 }),
    ],
    projects,
    { includeRunning: true },
  );
  assert.deepEqual(
    out.map((t) => t.id),
    ["err", "ask", "unread", "run"],
  );
  assert.equal(out[0].project, "website");
});

test("newest first within a reason", () => {
  const out = pickThreads(
    [thread({ id: "old", latestAttentionAt: 300 }), thread({ id: "new", latestAttentionAt: 900 })],
    projects,
    { includeRunning: true },
  );
  assert.deepEqual(
    out.map((t) => t.id),
    ["new", "old"],
  );
});

test("child threads and (when off) running ones are left off", () => {
  const out = pickThreads(
    [
      thread({ id: "child", status: "error", parentThreadId: "thr_p" }),
      thread({ id: "run", status: "active" }),
      thread({ id: "keep", latestAttentionAt: 900 }),
    ],
    projects,
    { includeRunning: false },
  );
  assert.deepEqual(
    out.map((t) => t.id),
    ["keep"],
  );
});

test("no title falls back to the first words, then a placeholder", () => {
  const [a, b] = pickThreads(
    [
      thread({ id: "a", title: null, titleFallback: "fix the thing", latestAttentionAt: 900 }),
      thread({ id: "b", title: null, titleFallback: null, latestAttentionAt: 800 }),
    ],
    projects,
    { includeRunning: true },
  );
  assert.equal(a.title, "fix the thing");
  assert.equal(b.title, "Untitled thread");
});

test("never more than twelve", () => {
  const many = Array.from({ length: 20 }, (_, i) => thread({ id: `t${i}`, latestAttentionAt: 200 + i }));
  assert.equal(pickThreads(many, projects, { includeRunning: true }).length, MAX_ITEMS);
});

test("shortAgo", () => {
  const now = 10 * 86400000;
  assert.equal(shortAgo(now - 30000, now), "now");
  assert.equal(shortAgo(now - 5 * 60000, now), "5m");
  assert.equal(shortAgo(now - 3 * 3600000, now), "3h");
  assert.equal(shortAgo(now - 2 * 86400000, now), "2d");
});

test("search groups every top-level thread: needs you, running, then the rest by last activity", () => {
  const g = groupAll(
    [
      thread({ id: "quiet-old", updatedAt: 100 }),
      thread({ id: "quiet-new", updatedAt: 500 }),
      thread({ id: "run", status: "active", statusChangedAt: 300 }),
      thread({ id: "unread", latestAttentionAt: 900 }),
      thread({ id: "err", status: "error", statusChangedAt: 10 }),
      thread({ id: "child", parentThreadId: "thr_p" }),
      thread({ id: "gone", archivedAt: 5 }),
    ],
    projects,
  );
  assert.deepEqual(
    g.needYou.map((t) => t.id),
    ["err", "unread"],
  );
  assert.deepEqual(
    g.running.map((t) => t.id),
    ["run"],
  );
  assert.deepEqual(
    g.rest.map((t) => t.id),
    ["quiet-new", "quiet-old"],
  );
  assert.equal(g.rest[0].reason, null);
  assert.equal(g.rest[0].project, "website");
});

test("sample threads fill every group and use only the sample projects", async () => {
  const { sampleThreads, SAMPLE_PROJECTS } = await import("./sample.ts");
  const g = groupAll(sampleThreads(), SAMPLE_PROJECTS);
  assert.ok(g.needYou.length >= 3 && g.running.length >= 1 && g.rest.length >= 1);
  assert.deepEqual([...new Set(g.needYou.map((t) => t.reason))], ["error", "waiting", "unread"]);
  assert.ok([...g.needYou, ...g.running, ...g.rest].every((t) => SAMPLE_PROJECTS.some((p) => p.name === t.project)));
});
