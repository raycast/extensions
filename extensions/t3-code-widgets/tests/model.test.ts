import assert from "node:assert/strict";
import { test } from "node:test";
import {
  Machine,
  Provider,
  Thread,
  arrangeMachines,
  chosenMetrics,
  health,
  period,
  providerRows,
  quotaLabel,
  remainingPercent,
  summaryWindows,
  threadRows,
  widgetRows,
} from "../src/model";
import { applyShell } from "../src/watch";

const updatedAt = "2026-12-15T01:30:00Z";
const running: Thread = { id: "a", title: "Compile", status: "running", providerInstanceId: "codex", updatedAt };
const needsInput: Thread = {
  ...running,
  id: "b",
  status: "waiting",
  pendingRuntimeRequest: { kind: "user_input", createdAt: updatedAt },
};
const local: Machine = {
  id: "mac",
  name: "Mac",
  online: true,
  threads: [running, needsInput],
  providers: [
    { instanceId: "codex", driver: "codex", enabled: true },
    { instanceId: "other", driver: "codex", enabled: true, usageLimits: { needsUsageAccess: true, windows: [] } },
    { instanceId: "off", driver: "claude", enabled: false },
  ],
};

test("widget lists default to nine rows and honor each native paging limit", () => {
  const items = Array.from({ length: 30 }, (_, index) => index + 1);
  for (const value of [undefined, "invalid", "15", "18", "27"]) {
    assert.deepEqual(widgetRows(items, value), items.slice(0, 9));
  }
  for (const limit of [3, 6, 9, 12]) {
    assert.deepEqual(widgetRows(items, String(limit)), items.slice(0, limit));
  }
});

test("prioritizes input across all environments, newest request first", () => {
  const remote = {
    ...local,
    id: "remote",
    threads: [
      {
        ...needsInput,
        id: "hello:1",
        pendingRuntimeRequest: { kind: "permission", createdAt: "2026-12-16T00:00:00Z" },
      },
    ],
  };
  const rows = threadRows([local, remote]);
  assert.deepEqual(
    rows.map((t) => t.input),
    ["Approval", "Input"],
  );
  assert.equal(rows[0].url, "t3code://threads/remote/hello%3A1");
});
test("thread rows mark which machine is local, even when both machines are laptops", () => {
  for (const thread of [running, needsInput]) {
    const mac: Machine = { ...local, local: true, device: "laptop", threads: [thread] };
    const remote = { ...mac, id: "remote", local: false };
    const rows = threadRows([mac, remote]);
    assert.deepEqual(
      rows.map((r) => [r.local, r.device]),
      [
        [true, "laptop"],
        [false, "laptop"],
      ],
    );
  }
});
test("shows only working threads when there are no requests, then clears", () => {
  const idle = [
    { ...running, status: "completed" },
    { ...running, archivedAt: updatedAt },
    { ...running, blockedOnThreadWait: true },
  ];
  assert.deepEqual(
    threadRows([{ ...local, threads: [...idle, running] }]).map((t) => t.id),
    ["mac/a"],
  );
  assert.deepEqual(threadRows([{ ...local, threads: idle }]), []);
  assert.deepEqual(threadRows([{ ...local, online: false }]), []);
});
test("thread logos follow the selected model even when one provider serves several families", () => {
  const threads = ["gemini-4-neon", "claude-opus-5-5", "openai/gpt-6.3-astra"].map((model) => ({
    ...running,
    id: model,
    providerInstanceId: "antigravity",
    modelSelection: { model },
  }));
  const rows = threadRows([{ ...local, threads }]);
  assert.deepEqual(
    rows.map((t) => t.model.brand),
    ["gemini", "claudeAgent", "codex"],
  );
  assert.equal(rows[0].model.label, "gemini-4-neon");
});
test("threads needing input fall back to their own machine's provider when the model is missing", () => {
  const thread = { ...needsInput, providerInstanceId: "other" };
  const remote = {
    ...local,
    id: "mini",
    threads: [thread],
    providers: [{ instanceId: "other", driver: "claudeAgent", displayName: "Claude", enabled: true }],
  };
  const rows = threadRows([{ ...local, threads: [thread] }, remote]);
  assert.deepEqual(
    rows.map((t) => t.model.brand),
    ["codex", "claudeAgent"],
  );
  assert.equal(rows[1].model.label, "Claude");
});
test("nonblocking questions still count as work, blocking approvals do not", () => {
  const asyncInput = {
    ...needsInput,
    status: "running",
    pendingRuntimeRequest: { ...needsInput.pendingRuntimeRequest!, blocking: false },
  };
  const m = { ...local, threads: [asyncInput, needsInput] };
  assert.equal(health(m).running, 1);
  assert.equal(threadRows([m]).length, 2);
});
test("distinguishes provider accounts and machines, including missing usage access", () => {
  const rows = providerRows([local, { ...local, id: "remote", threads: [needsInput] }]);
  assert.equal(rows.length, 4);
  assert.deepEqual(
    rows.filter((p) => p.active).map((p) => p.id),
    ["mac/codex"],
  );
  assert.equal(rows.find((p) => p.id === "mac/other")?.hint, "Allow usage");
});
test("shows remaining quota from full to exhausted and bounds out-of-range readings", () => {
  const left = (usedPercent: number) => remainingPercent({ label: "Weekly", kind: "weekly", usedPercent });
  assert.deepEqual([-1, 0, 12.5, 75, 90, 100, 105].map(left), [100, 100, 87.5, 25, 10, 0, 0]);
});
test("retains all model limits but summarizes the tightest quota per period", () => {
  const windows = [
    { label: "A", kind: "session", usedPercent: 20 },
    { label: "B", kind: "weekly", usedPercent: 0 },
    { label: "C", kind: "session", usedPercent: 90 },
  ];
  assert.deepEqual(summaryWindows(windows).map(remainingPercent), [10, 100]);
  assert.equal(windows.length, 3);
});
test("calculates host memory and CPU, distinguishes zero and missing data", () => {
  const m = { ...local, resources: { cpuUtilization: 0.253, totalMemoryBytes: 200, availableMemoryBytes: 50 } };
  assert.deepEqual(health(m), { status: "Active", cpu: "25%", ram: "75%", disk: "—", diskFree: "—", running: 1 });
  assert.equal(health({ ...m, severe: true }).status, "Overloaded");
  assert.equal(health({ ...m, resources: { ...m.resources, cpuUtilization: 0.9 } }).status, "Overloaded");
  assert.equal(health({ ...m, resources: { ...m.resources, availableMemoryBytes: 20 } }).status, "Overloaded");
  const blank = { cpu: "—", ram: "—", disk: "—", diskFree: "—" };
  assert.deepEqual(health({ ...m, online: false }), { status: "Inactive", ...blank, running: undefined });
  assert.deepEqual(health({ ...local, threads: [] }), { status: "Active", ...blank, running: 0 });
});
test("reports disk usage and free space from T3 host resources", () => {
  const resources = { cpuUtilization: 0.2, totalMemoryBytes: 8, availableMemoryBytes: 4 };
  const disk = (diskFreeBytes?: number, diskTotalBytes?: number) =>
    health({ ...local, resources: { ...resources, diskFreeBytes, diskTotalBytes } });
  assert.deepEqual(
    [disk(249102331904, 994662584320).disk, disk(249102331904, 994662584320).diskFree],
    ["75%", "249 GB"],
  );
  assert.equal(disk(1_500_000_000_000, 2e12).diskFree, "1.5 TB");
  assert.deepEqual([disk(undefined, 100).disk, disk(5, 0).disk, disk().diskFree], ["—", "—", "—"]);
});
test("machine statuses keep up to three distinct readings in the chosen order", () => {
  assert.deepEqual(chosenMetrics(["diskSpace", "none", "threads"]), ["diskSpace", "threads"]);
  assert.deepEqual(chosenMetrics(["cpu", "cpu", "gpuTemp", "memory", "diskUsage"]), ["cpu", "memory", "diskUsage"]);
  assert.deepEqual(chosenMetrics([undefined, "none", ""]), []);
});
test("applies thread patches and ignores project-only snapshots", () => {
  const threads = new Map<string, Thread>();
  applyShell(threads, { kind: "snapshot", snapshot: { threads: [running] } });
  applyShell(threads, { kind: "snapshot", snapshot: { threads: [] }, resolvedRepositoryIdentityRoots: [] });
  applyShell(threads, { kind: "thread.patched", location: "active", threadId: "a", patch: { status: "completed" } });
  assert.equal(threads.get("a")?.status, "completed");
  applyShell(threads, { kind: "thread.updated", location: "archive", thread: running });
  assert.equal(threads.size, 0);
});

const short = {
  kind: "session",
  label: "Session",
  windowDurationMins: 300,
  usedPercent: 50,
  resetsAt: "2026-12-16T11:49:22Z",
};
const week = { kind: "weekly", label: "Weekly", usedPercent: 8, resetsAt: "2026-12-23T06:49:22Z" };
const limits = { checkedAt: updatedAt, windows: [short, week] };
const account = { email: "dev@example.org", workspaceId: "work" };
function host(id: string, changes: Partial<Provider> = {}): Machine {
  return {
    id,
    name: id,
    online: true,
    providers: [
      { instanceId: "codex", driver: "codex", enabled: true, auth: account, usageLimits: limits, ...changes },
    ],
  };
}

test("shared account keeps the latest complete reading, combined activity and a stable private ID", () => {
  const a = { ...host("Mac"), threads: [running] };
  const b = host("Mini", {
    instanceId: "other",
    auth: { email: " DEV@Example.org " },
    usageLimits: { checkedAt: "2026-12-16T01:00:00Z", windows: [{ ...short, usedPercent: 3 }, week] },
  });
  const rows = providerRows([a, b, { ...host("Offline"), online: false }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].machine, "Mac, Mini");
  assert.equal(rows[0].active, true);
  assert.deepEqual(
    rows[0].windows.map((w) => w.usedPercent),
    [3, 8],
  );
  assert.equal(rows[0].id, providerRows([b, a])[0].id);
  assert.equal(rows[0].id, providerRows([a])[0].id);
  assert.ok(!JSON.stringify(rows).includes(account.email));
  const unavailable = host("Third", {
    usageLimits: { checkedAt: "2026-12-17T01:00:00Z", windows: [], unavailable: true },
  });
  assert.deepEqual(providerRows([unavailable, a])[0].windows, limits.windows);
});

test("keeps conflicting accounts and workspaces separate even with identical quota windows", () => {
  const hosts = [
    host("A"),
    host("B", { auth: { ...account, workspaceId: "personal" } }),
    host("C", { auth: { email: account.email } }),
    host("D", { auth: { email: "other@example.org" } }),
    host("E", { auth: undefined }),
    host("F", { driver: "different" }),
  ];
  assert.equal(providerRows(hosts).length, 6);
});

test("matches a peer missing its login only with multiple specific, matching resets", () => {
  const a = host("Mac");
  const b = host("Mini", { auth: undefined, usageLimits: { windows: [week, short] } });
  assert.equal(providerRows([b, a]).length, 1);
  assert.equal(providerRows([b, a])[0].id, providerRows([a])[0].id);
  for (const windows of [[short], [short, { ...week, resetsAt: "2026-12-23T06:49:23Z" }]]) {
    assert.equal(providerRows([a, host("Mini", { auth: undefined, usageLimits: { windows } })]).length, 2);
  }
  const calendar = {
    windows: [
      { ...short, resetsAt: "2026-12-16T12:00:00Z" },
      { ...week, resetsAt: "2026-12-23T00:00:00Z" },
    ],
  };
  assert.equal(
    providerRows([host("A", { usageLimits: calendar }), host("B", { auth: undefined, usageLimits: calendar })]).length,
    2,
  );
});

test("matches credentials and source accounts, keeping loopback quota endpoints machine-local", () => {
  const usageLimits = { ...limits, credentialFingerprint: "private" };
  const hosts = ["A", "B"].map((id) => ({
    ...host(id, { auth: undefined, usageLimits }),
    sources: [
      {
        id: "proxy",
        label: "Proxy",
        endpoint: "http://127.0.0.1:9000",
        accounts: [{ id: "a", driver: "codex", usageLimits }],
        quotaAccounts: [{ id: "b", label: "Budget", windows: [week] }],
      },
    ],
  }));
  const rows = providerRows(hosts);
  assert.equal(rows.length, 3);
  assert.ok(!JSON.stringify(rows).includes("private"));
  for (const m of hosts) m.sources[0].endpoint = "https://example.org/quotas";
  assert.equal(providerRows(hosts).length, 2);
});

test("uses compact periods and preserves model names in detail", () => {
  assert.equal(period(short), "5h");
  assert.equal(period(week), "7d");
  assert.equal(period({ ...short, windowDurationMins: 90 }), "90m");
  assert.equal(quotaLabel({ ...short, label: "Model A · Session" }), "Model A · 5h");
  assert.equal(quotaLabel({ ...short, windowDurationMins: undefined }), "Now");
});

test("environments list connected machines first and leave out hidden ones", () => {
  const machine = (id: string, extra: Partial<Machine>): Machine => ({ id, name: id, online: true, ...extra });
  const machines = [
    machine("Offline Box", { online: false, connected: true }),
    machine("To Link", {}),
    machine("Laptop", { connected: true }),
    machine("This Mac", { local: true }),
    machine("Old Server", { online: false }),
  ];
  const names = (list: Machine[]) => list.map((m) => m.name);
  assert.deepEqual(names(arrangeMachines(machines, false)), names(machines));
  assert.deepEqual(names(arrangeMachines(machines, true)), [
    "Laptop",
    "This Mac",
    "To Link",
    "Offline Box",
    "Old Server",
  ]);
  assert.deepEqual(names(arrangeMachines(machines, true, new Set(["Laptop", "Old Server"]))), [
    "This Mac",
    "To Link",
    "Offline Box",
  ]);
});
