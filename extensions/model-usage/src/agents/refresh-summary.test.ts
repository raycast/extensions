import assert from "node:assert/strict";
import test from "node:test";

import { formatClock } from "./format.ts";
import { heldBackStatus, refreshEach, refreshSummary } from "./refresh-summary.ts";

const AT = new Date(2026, 11, 16, 17, 2).getTime();

test("refreshSummary is a plain success when every agent answered", () => {
  assert.deepEqual(refreshSummary([{ name: "Codex", outcome: {} }]), { ok: true, title: "Refreshed" });
});

test("refreshSummary names an agent that kept earlier numbers, with their time", () => {
  const summary = refreshSummary([
    { name: "Codex", outcome: {} },
    { name: "Claude Code", outcome: { heldBack: { type: "rate_limited", message: "429", since: AT } } },
  ]);
  assert.deepEqual(summary, {
    ok: true,
    title: "Refreshed, with older numbers",
    message: `Claude Code rate limited, showing ${formatClock(AT)}`,
  });
});

test("refreshSummary fails when an agent failed, listing failures first", () => {
  const summary = refreshSummary([
    { name: "Claude Code", outcome: { heldBack: { type: "network_error", message: "", since: AT } } },
    { name: "Cursor", outcome: { error: { type: "unauthorized", message: "" } } },
    { name: "Devin", outcome: { error: { type: "unknown", message: "" } } },
  ]);
  assert.equal(summary.ok, false);
  assert.equal(summary.title, "Some agents didn't refresh");
  assert.equal(
    summary.message,
    `Cursor sign-in expired · Devin failed · Claude Code offline, showing ${formatClock(AT)}`,
  );
});

test("heldBackStatus reads on its own, with or without a time", () => {
  assert.equal(heldBackStatus({ type: "rate_limited" }, AT), `Rate limited, showing ${formatClock(AT)}`);
  assert.equal(heldBackStatus({ type: "network_error" }, undefined), "Offline");
});

test("refreshEach runs a shared refresh once, under the first row's name", async () => {
  let calls = 0;
  const accounts = async () => {
    calls += 1;
    return {};
  };
  const cursor = async () => ({ error: { type: "unauthorized", message: "" } });
  const results = await refreshEach([
    { refresh: accounts, name: "Codex" },
    { refresh: accounts, name: "Codex · work" },
    { refresh: cursor, name: "Cursor" },
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(results, [
    { name: "Codex", outcome: {} },
    { name: "Cursor", outcome: { error: { type: "unauthorized", message: "" } } },
  ]);
});
