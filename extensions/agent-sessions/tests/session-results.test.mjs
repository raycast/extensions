import { groupSessions, displayStatus } from "../src/groups.ts";
import {
  clearableReadSessions,
  canClearSession,
  sessionResumed,
} from "../src/dismissals.ts";
import { sessionDetail, pullRequests } from "../src/session-detail.ts";
import { responseText } from "../src/previews.ts";

import assert from "node:assert/strict";
import { test } from "node:test";
import { readLinear } from "../src/linear.ts";
import {
  hasUnreadResult,
  readResultPrefix,
  schedulePreviewRead,
  unreadSinceKey,
} from "../src/unread.ts";

test("preview reads only the result that stays selected and preserves later completions", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const first = { id: "codex:a", status: "completed", updatedAt: 20 };
  const second = { id: "claude:b", status: "completed", updatedAt: 21 };
  const busy = { id: "devin:c", status: "working", updatedAt: 22 };
  const items = [first, second, busy];
  const stored = { [unreadSinceKey]: 10 };
  const markRead = t.mock.fn(async (item) => {
    stored[readResultPrefix + item.id] = item.updatedAt;
  });
  for (const id of [null, "settings", busy.id]) {
    assert.equal(schedulePreviewRead(items, id, markRead), undefined);
  }
  const cancel = schedulePreviewRead(items, first.id, markRead);
  t.mock.timers.tick(300);
  cancel();
  schedulePreviewRead(items, second.id, markRead);
  t.mock.timers.tick(649);
  assert.equal(markRead.mock.callCount(), 0);
  t.mock.timers.tick(1);
  assert.equal(markRead.mock.callCount(), 1);
  assert(hasUnreadResult(first, stored));
  assert(!hasUnreadResult(second, stored));
  assert.deepEqual(clearableReadSessions(items, stored), [second]);
  assert(hasUnreadResult({ ...second, updatedAt: 30 }, stored));
});

test("an unread result clears on open and returns only for a later completion", () => {
  const ready = {
    id: "codex:thread",
    status: "completed",
    updatedAt: 20,
    lastWorkAt: 20,
  };
  const stored = { [unreadSinceKey]: 15 };
  assert(!hasUnreadResult(ready, {}));
  assert(!hasUnreadResult({ ...ready, updatedAt: 11, lastWorkAt: 11 }, stored));
  assert(hasUnreadResult(ready, stored));

  stored[readResultPrefix + ready.id] = 20;
  assert(!hasUnreadResult({ ...ready, updatedAt: 25 }, stored));
  assert(
    !hasUnreadResult({ ...ready, status: "working", lastWorkAt: 30 }, stored),
  );
  assert(hasUnreadResult({ ...ready, updatedAt: 40, lastWorkAt: 40 }, stored));
});

test("Linear reads the owner's coding sessions and uses exact issue or Workbench links", async (t) => {
  const now = new Date().toISOString();
  const row = {
    status: "complete",
    summary: "Audit",
    updatedAt: now,
    endedAt: now,
    url: null,
    creator: { id: "me" },
    appUser: { name: "Linear Code" },
    activities: {
      nodes: [
        { content: { type: "response", body: "Yes. I verified the fix." } },
      ],
    },
  };
  const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.linear.app/graphql");
    assert.equal(options.headers.Authorization, "test-key");
    assert.equal(options.redirect, "error");
    return Response.json({
      data: {
        viewer: { id: "me" },
        organization: { urlKey: "workspace" },
        agentSessions: {
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: [
            { ...row, id: "completed" },
            {
              ...row,
              id: "waiting",
              status: "awaitingInput",
              url: "https://linear.app/workspace/issue/TEAM-123?agentSession=waiting",
              activities: {
                nodes: [
                  {
                    content: {
                      type: "elicitation",
                      body: "Which branch should I use?",
                    },
                  },
                ],
              },
            },
            { ...row, id: "other-owner", creator: { id: "someone-else" } },
            { ...row, id: "other-agent", appUser: { name: "Other Agent" } },
          ],
        },
      },
    });
  });
  assert.deepEqual(await readLinear({}), { sessions: [] });
  const { sessions } = await readLinear({ linearApiKey: "test-key" });
  assert.equal(fetch.mock.callCount(), 1);
  assert.deepEqual(
    sessions.map(({ status }) => status),
    ["completed", "attention"],
  );
  assert.equal(sessions[0].latestResponse, "Yes. I verified the fix.");
  assert.equal(sessions[0].summary, "I verified the fix.");
  assert.equal(
    sessions[0].originUrl,
    "https://linear.app/workspace/workbench/completed",
  );
  assert.equal(sessions[1].attentionDetail, "Which branch should I use?");
  assert.equal(
    sessions[1].originUrl,
    "https://linear.app/workspace/issue/TEAM-123?agentSession=waiting",
  );
});

test("running workers collapse under their root while requests and errors keep their own rows", () => {
  const parent = { id: "codex:main", status: "completed", updatedAt: 10 };
  const worker = { id: "codex:child", parentId: parent.id, status: "working" };
  const waiting = { id: "codex:ask", parentId: worker.id, status: "attention" };
  const error = { id: "codex:err", parentId: parent.id, status: "error" };
  const [group, ...rest] = groupSessions([parent, worker, waiting, error]);
  assert.deepEqual(group.workers, [worker, waiting, error]);
  assert.deepEqual(rest, [waiting, error]);
  assert.equal(displayStatus(group), "working");
  assert.equal(displayStatus({ ...group, status: "attention" }), "attention");
  assert.equal(parent.workers, undefined);
  assert(hasUnreadResult(group, { [unreadSinceKey]: 5 }));
  assert(!canClearSession(group));
  assert(sessionResumed(group, 15));
  assert.deepEqual(groupSessions([parent]), [parent]);
});

test("Workbench groups cloud and local workers and leaves side questions independent", () => {
  const parent = {
    id: "codex:parent",
    linearSessionId: "a",
    status: "working",
  };
  const child = { id: "claude:child", linearSessionId: "b", status: "working" };
  const nested = {
    id: "claude:child:x",
    parentId: child.id,
    parentSessionId: "child",
    linearSessionId: "b",
    status: "working",
  };
  const cloud = { id: "linear:c", linearSessionId: "c", status: "working" };
  const side = {
    id: "antigravity:side",
    status: "working",
    parentTitle: "Main",
  };
  const [group, ...remaining] = groupSessions(
    [parent, child, nested, cloud, side],
    { b: "a", c: "a" },
  );
  assert.deepEqual(group.workers, [child, nested, cloud]);
  assert.deepEqual(remaining, [side]);
});

test("worker fallback never drops orphans or cycles", () => {
  const a = { id: "a", parentId: "b", status: "working" };
  const b = { id: "b", parentId: "a", status: "working" };
  assert.deepEqual(groupSessions([a]), [a]);
  assert.deepEqual(groupSessions([a, b]), [a, b]);
});

test("bulk clear selects read Ready and Idle sessions across providers, never active or unread rows", () => {
  const stored = {
    [unreadSinceKey]: 10,
    [readResultPrefix + "devin:read"]: 20,
  };
  const ready = { id: "devin:read", status: "completed", updatedAt: 20 };
  const idle = { id: "claude:idle", status: "idle" };
  const sessions = [
    ready,
    idle,
    { ...ready, id: "linear:unread" },
    { ...idle, id: "codex:busy", workers: [{ status: "attention" }] },
    ...["attention", "working", "error", "unknown"].map((status) => ({
      id: status,
      status,
    })),
  ];
  assert.deepEqual(clearableReadSessions(sessions, stored), [ready, idle]);
  assert.deepEqual(
    clearableReadSessions([{ ...ready, updatedAt: 21 }], stored),
    [],
  );
  assert(sessionResumed({ ...idle, status: "working" }, 20));
  assert(sessionResumed({ ...ready, lastWorkAt: 21 }, 20));
  assert(sessionResumed({ ...ready, updatedAt: 21 }, 20));
  assert(!sessionResumed({ ...idle, updatedAt: 21 }, 20));
});

test("details show pending requests, worker updates, relative paths and validated review links", () => {
  const url = "https://github.com/team/repo/pull/21";
  const item = {
    title: "Work",
    status: "attention",
    attentionKind: "approval",
    attentionDetail: "Run tests?",
    pendingCount: 2,
    latestResponse: responseText(
      "<think>private</think>Fixed. [PR](" +
        url +
        ") ![tracker](https://unsafe.test/image) [go](app://unsafe)",
    ),
    links: [
      url,
      "https://github.com.evil/team/project/pull/10",
      "https://gitlab.com/group/a/project/-/merge_requests/5",
    ],
    workers: [{ title: "Test worker", status: "working", summary: "Testing" }],
    changedFiles: ["/project/src/main.ts"],
    cwd: "/project",
  };
  const result = sessionDetail(item, "Codex", "Needs You", "1m ago");
  assert.match(result, /Approval needed · 2 pending/);
  assert.match(result, /Run tests\?/);
  assert.match(result, /Working.*Test worker.*Testing/);
  assert.match(result, /File edits\n\n- src\/main.ts/);
  assert.equal(pullRequests(item).length, 2);
  assert(result.includes(url));
  assert.doesNotMatch(result, /unsafe|private|evil/);
  assert.equal(responseText("shown<think>hidden"), "shown");
  assert.equal(responseText("a".repeat(3200)).length, 3000);
});

test("Linear retains old active and waiting sessions separately from its 40 most recent results", async (t) => {
  const row = (id, status, age) => ({
    id,
    status,
    updatedAt: new Date(Date.now() - age * 1000).toISOString(),
    appUser: { name: "Linear Code" },
    creator: { id: "me" },
    activities: { nodes: [] },
  });
  const history = Array.from({ length: 41 }, (_, i) =>
    row(String(i), "complete", i),
  );
  const pages = [
    history.slice(0, 30),
    [
      ...history.slice(30),
      row("old", "complete", 172800),
      row("active", "active", 172800),
      row("waiting", "awaitingInput", 172800),
    ],
  ];
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const next = JSON.parse(options.body).variables.after === "next";
    return Response.json({
      data: {
        viewer: { id: "me" },
        organization: { urlKey: "demo" },
        agentSessions: {
          nodes: pages[Number(next)],
          pageInfo: { hasNextPage: !next, endCursor: next ? null : "next" },
        },
      },
    });
  });
  const result = await readLinear({ linearApiKey: "history-fixture" });
  assert(!result.warning);
  assert.deepEqual(
    result.sessions.map((item) => item.sessionId),
    [...history.slice(0, 40).map((item) => item.id), "active", "waiting"],
  );
});
