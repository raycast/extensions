import assert from "node:assert/strict";
import { test } from "node:test";
import type { ShellSnapshot, ThreadSummary } from "../src/protocol/types.ts";
import { applyShellChanges, findProject, findSession } from "../src/shell.ts";

const thread = (id: string, title: string): ThreadSummary => ({
  id, title, project: "p1", provider: "claude", model: { model: "default" }, permission_mode: "auto",
  status: "idle", archived: false, turns: 0, queued_turns: 0, open_decisions: 0, created_at: 0, last_activity_at: 0,
});
const shell: ShellSnapshot = {
  projects: [{ id: "p1", title: "web", root: "/Users/o/src/web", created_at: 0 }],
  threads: [thread("0193aaaa-0000-7000-8000-000000000001", "Fix login"), thread("0193bbbb-0000-7000-8000-000000000002", "Fix logout")],
  decisions: [],
};

test("shell changes upsert and remove by id", () => {
  const next = applyShellChanges(shell, [
    { kind: "thread_upserted", thread: { ...shell.threads[0], status: "running" } },
    { kind: "decision_opened", decision: { request: "r1", thread: shell.threads[0].id, project: "p1", turn: "t", details: { kind: "approval", action: "command", summary: "s", options: [] } } },
    { kind: "decision_closed", request: "r1" },
    { kind: "project_removed", project: "p1" },
  ]);
  assert.equal(next.threads.length, 2);
  assert.equal(next.threads.find((t) => t.id === shell.threads[0].id)?.status, "running");
  assert.deepEqual(next.decisions, []);
  assert.deepEqual(next.projects, []);
});

test("a session is found by id, prefix or title, and an ambiguous name lists the candidates", () => {
  assert.deepEqual(findSession(shell, shell.threads[1].id), { session: shell.threads[1] });
  assert.deepEqual(findSession(shell, "0193bbbb"), { session: shell.threads[1] });
  assert.deepEqual(findSession(shell, "fix login"), { session: shell.threads[0] });
  assert.ok("error" in findSession(shell, "fix"), "a part of a title is not enough");
  assert.ok("error" in findSession(shell, "0193"), "an id prefix matching two sessions is not enough");
  assert.ok("error" in findSession(shell, ""));
  const twins = { ...shell, threads: [...shell.threads, { ...shell.threads[0], id: "0193cccc-0000-7000-8000-000000000003" }] };
  const both = findSession(twins, "Fix login");
  assert.ok("error" in both && both.error.startsWith("2 sessions match"));
});

test("a project is found by folder or title", () => {
  assert.equal(findProject(shell, "/Users/o/src/web/")?.id, "p1");
  assert.equal(findProject(shell, "Web")?.id, "p1");
  assert.equal(findProject(shell, "api"), undefined);
});
