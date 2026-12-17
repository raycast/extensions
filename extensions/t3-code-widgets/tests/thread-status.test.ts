import assert from "node:assert/strict";
import { test } from "node:test";
import { elapsedTime, Machine, Project, Thread, threadRows } from "../src/model";
import { projectIcon, subagentIcon } from "../src/project-icon";
import { applyProjects, applyShell } from "../src/watch";

const start = "2026-12-16T12:00:00Z";
const parent: Thread = {
  id: "parent",
  title: "Build",
  status: "running",
  projectId: "p",
  providerInstanceId: "codex",
  updatedAt: "2026-12-16T12:04:58Z",
  activityRunStartedAt: start,
};
const mac: Machine = { id: "mac", name: "Mac", online: true, local: true, threads: [parent] };
const project: Project = { id: "p", title: "Raycast Extension", workspaceRoot: "/test" };

test("timer uses the active run start and drops seconds at one minute", () => {
  const row = threadRows([mac])[0];
  const at = (seconds: number) => elapsedTime(row.startedAt, Date.parse(start) + seconds * 1000);
  assert.deepEqual([-1, 0, 59, 60, 61, 3599, 3600, 4358].map(at), [
    "0s",
    "0s",
    "59s",
    "1m",
    "1m",
    "59m",
    "1h 0m",
    "1h 12m",
  ]);
  assert.equal(elapsedTime(undefined), undefined);
  assert.equal(elapsedTime("invalid"), undefined);
  const fallback = { ...parent, activityRunStartedAt: null, latestRunStartedAt: start };
  assert.equal(threadRows([{ ...mac, threads: [fallback] }])[0].startedAt, start);
  assert.equal(
    threadRows([{ ...mac, threads: [{ ...fallback, latestRunCompletedAt: start }] }])[0].startedAt,
    undefined,
  );
});

test("server counts update live without counting the same child twice", () => {
  const threads = new Map<string, Thread>();
  const tasks = [{ kind: "subagent" }, { kind: "command" }];
  const child = { ...parent, id: "child", lineage: { parentThreadId: parent.id, relationshipToParent: "subagent" } };
  const fork = { ...child, id: "fork", lineage: { ...child.lineage, relationshipToParent: "fork" } };
  applyShell(threads, {
    kind: "snapshot",
    snapshot: { threads: [{ ...parent, pendingBackgroundTasks: tasks }, child, fork] },
  });
  const count = () =>
    threadRows([{ ...mac, threads: [...threads.values()] }]).find((r) => r.id === "mac/parent")?.subagents;
  assert.equal(count(), 1);
  for (const n of [3, 2, 0]) {
    applyShell(threads, {
      kind: "thread.patched",
      location: "active",
      threadId: parent.id,
      patch: { runningSubagentCount: n },
    });
    assert.equal(count(), n);
  }
  const waiting = { ...parent, blockedOnThreadWait: true, pendingBackgroundTasks: tasks };
  assert.equal(threadRows([{ ...mac, threads: [waiting] }])[0].subagents, 1);
  assert.equal(
    threadRows([{ ...mac, threads: [parent, child, { ...child, id: "done", status: "completed" }] }])[0].subagents,
    1,
  );
});

test("project metadata snapshots merge and device-specific updates stay on the right machine", () => {
  const projects = new Map<string, Project>();
  applyProjects(projects, { kind: "snapshot", snapshot: { threads: [parent], projects: [project] } });
  applyProjects(projects, {
    kind: "snapshot",
    resolvedRepositoryIdentityRoots: ["/other"],
    snapshot: { threads: [], projects: [{ ...project, id: "other" }] },
  });
  assert.equal(projects.size, 2);
  const changed = { ...project, title: "New title" };
  applyProjects(projects, { kind: "project.updated", project: changed });
  const remote = { ...mac, id: "mini", local: false, projects: new Map([[project.id, project]]) };
  const rows = threadRows([{ ...mac, projects }, remote]);
  assert.equal(rows[0].project, changed);
  assert.equal(rows[1].project, project);
  applyProjects(projects, { kind: "project.removed", projectId: "p" });
  assert.equal(threadRows([{ ...mac, projects }])[0].project, undefined);
});

test("project icons prefer custom artwork, then the favicon and then T3 initials", () => {
  const svg = (s: string) => Buffer.from(s.split(",")[1], "base64").toString();
  assert.equal(projectIcon({ ...project, projectIcon: { kind: "emoji", emoji: "🪐" } }, "url"), "🪐");
  assert.equal(projectIcon({ ...project, projectIcon: { kind: "emoji", emoji: "👩‍💻" } }), "👩‍💻");
  assert.equal(projectIcon({ ...project, projectIcon: { kind: "emoji", emoji: "🇮🇹" } }), "🇮🇹");
  // Linked machines must not be able to make Raycast load a URL or file.
  for (const emoji of ["https://example.com/x.png", "/etc/hosts", "🪐https://example.com", "icon.png", "🪐🪐🪐"])
    assert.match(projectIcon({ ...project, projectIcon: { kind: "emoji", emoji } }), /^data:image\/svg\+xml;base64,/);
  assert.match(
    svg(projectIcon({ ...project, projectIcon: { kind: "monogram", text: "PO", color: "sky" } }, "url")),
    />PO</,
  );
  assert.match(
    svg(projectIcon({ ...project, projectIcon: { kind: "lucide", name: "message-square-dashed", color: "gray" } })),
    /<path/,
  );
  assert.equal(projectIcon(project, "url"), "url");
  assert.match(svg(projectIcon(project)), />RE</);
  assert.match(svg(subagentIcon), /M12 8V4H8/);
});
