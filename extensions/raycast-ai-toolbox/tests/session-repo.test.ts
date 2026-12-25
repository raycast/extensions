import { test } from "node:test";
import assert from "node:assert/strict";
import type { KV } from "../src/lib/kv";
import {
  createSessionRepo,
  deriveTitle,
  sessionKey,
  INDEX_KEY,
} from "../src/lib/session-repo";
import { Turn } from "../src/types";

class MemoryKV implements KV {
  private map = new Map<string, string>();
  async get(key: string): Promise<string | null> {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  async set(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }
  async delete(key: string): Promise<void> {
    this.map.delete(key);
  }
  has(key: string): boolean {
    return this.map.has(key);
  }
}

function turn(id: number, query: string, answer: string, extra: Partial<Turn> = {}): Turn {
  return { id, query, answer, reasoning: "", model: "deepseek-chat", status: "complete", ...extra };
}

test("deriveTitle: first line, truncation, fallback", () => {
  assert.equal(deriveTitle("hello world"), "hello world");
  assert.equal(deriveTitle("第一行\n第二行"), "第一行");
  assert.equal(deriveTitle("   "), "新对话");
  assert.equal(deriveTitle("x".repeat(60)).length, 41); // 40 chars + ellipsis
  assert.ok(deriveTitle("x".repeat(60)).endsWith("…"));
});

test("createSession: empty session becomes active", async () => {
  const repo = createSessionRepo(new MemoryKV(), { newId: () => "id1", now: () => 1000 });
  const s = await repo.createSession("deepseek-chat");
  assert.equal(s.id, "id1");
  assert.equal(s.title, "新对话");
  assert.equal(s.turns.length, 0);
  assert.equal(await repo.getActiveId(), "id1");
  assert.deepEqual(await repo.listSummaries(), [
    { id: "id1", title: "新对话", updatedAt: 1000, turnCount: 0, model: "deepseek-chat" },
  ]);
});

test("ensureActive persists across repos sharing one KV (app restart)", async () => {
  const kv = new MemoryKV();
  const a = createSessionRepo(kv, { newId: () => "x", now: () => 5 });
  await a.createSession();
  const b = createSessionRepo(kv, { newId: () => "should-not-be-created" });
  const active = await b.ensureActive();
  assert.equal(active.id, "x");
});

test("ensureActive with no sessions creates one", async () => {
  const repo = createSessionRepo(new MemoryKV(), { newId: () => "fresh", now: () => 1 });
  const s = await repo.ensureActive();
  assert.equal(s.id, "fresh");
});

test("saveSession keeps index recent-first and updates summary", async () => {
  let t = 0;
  let n = 0;
  const repo = createSessionRepo(new MemoryKV(), {
    now: () => ++t,
    newId: () => `id${++n}`,
  });
  await repo.createSession(); // id1, updatedAt 2
  await repo.createSession(); // id2, updatedAt 4
  // Save turns into id1 so it becomes most-recent.
  const s1 = (await repo.getSession("id1"))!;
  s1.turns = [turn(1, "hi", "hello")];
  s1.title = deriveTitle("hi");
  await repo.saveSession(s1);
  const summaries = await repo.listSummaries();
  assert.equal(summaries[0].id, "id1");
  assert.equal(summaries[0].turnCount, 1);
  assert.equal(summaries[0].title, "hi");
});

test("saveSession clamps turns to maxTurns and finalizes streaming", async () => {
  let t = 0;
  const repo = createSessionRepo(new MemoryKV(), {
    maxTurns: 2,
    now: () => ++t,
    newId: () => "only",
  });
  await repo.createSession();
  const s = (await repo.getSession("only"))!;
  s.turns = [
    turn(1, "q1", "a1"),
    turn(2, "q2", "a2"),
    turn(3, "q3", "a3", { status: "streaming" }),
  ];
  await repo.saveSession(s);
  const loaded = (await repo.getSession("only"))!;
  assert.equal(loaded.turns.length, 2);
  assert.equal(loaded.turns[0].query, "q2");
  assert.equal(loaded.turns[1].status, "stopped");
});

test("cap MAX_SESSIONS: overflow sessions are deleted", async () => {
  let t = 0;
  let n = 0;
  const repo = createSessionRepo(new MemoryKV(), {
    maxSessions: 3,
    now: () => ++t,
    newId: () => `id${++n}`,
  });
  for (let i = 0; i < 5; i++) await repo.createSession();
  const summaries = await repo.listSummaries();
  assert.equal(summaries.length, 3);
  const kept = summaries.map((s) => s.id);
  assert.deepEqual(kept, ["id5", "id4", "id3"]);
  assert.ok(!kept.includes("id1"));
});

test("deleteSession removes blob + index entry and advances active", async () => {
  let t = 0;
  let n = 0;
  const repo = createSessionRepo(new MemoryKV(), {
    now: () => ++t,
    newId: () => `id${++n}`,
  });
  await repo.createSession(); // id1
  await repo.createSession(); // id2 (active)
  const { nextActiveId } = await repo.deleteSession("id2");
  assert.equal(nextActiveId, "id1");
  assert.equal(await repo.getSession("id2"), null);
  assert.deepEqual((await repo.listSummaries()).map((s) => s.id), ["id1"]);
});

test("session index key is stable and used", async () => {
  const kv = new MemoryKV();
  const repo = createSessionRepo(kv, { newId: () => "z", now: () => 1 });
  await repo.createSession();
  assert.ok(kv.has(INDEX_KEY));
  assert.ok(kv.has(sessionKey("z")));
});
