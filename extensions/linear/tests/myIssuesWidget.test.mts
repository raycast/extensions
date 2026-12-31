import assert from "node:assert/strict";
import test from "node:test";

import { isCommandUnavailableError, openWidgetTarget, type OpenWidgetTargetDeps } from "../src/helpers/widgetIssues.ts";

function createMockDeps(
  onLaunch?: (opts: Parameters<OpenWidgetTargetDeps["launch"]>[0]) => Promise<void> | void,
) {
  const calls = {
    launch: [] as Parameters<OpenWidgetTargetDeps["launch"]>[0][],
    openUrl: [] as string[],
    notifyFailure: [] as { error: unknown; title: string }[],
  };
  const deps: OpenWidgetTargetDeps = {
    launch: async (opts) => {
      calls.launch.push(opts);
      await onLaunch?.(opts);
    },
    openUrl: async (url) => {
      calls.openUrl.push(url);
    },
    notifyFailure: async (error, title) => {
      calls.notifyFailure.push({ error, title });
    },
  };
  return { calls, deps };
}

test("isCommandUnavailableError detects Raycast disabled command errors", () => {
  assert.equal(isCommandUnavailableError(new Error("No enabled command: linear/linear/assigned-issues")), true);
  assert.equal(isCommandUnavailableError(new Error("Network timeout")), false);
  assert.equal(isCommandUnavailableError("string"), false);
});

test("openWidgetTarget launches primary command when enabled", async () => {
  const { calls, deps } = createMockDeps();
  await openWidgetTarget(
    "assigned-issues",
    {
      context: { widgetIssueId: "123" },
      fallbackCommands: ["search-issues"],
      fallbackUrl: "https://linear.app/acme/issue/ENG-1",
    },
    deps,
  );
  assert.deepEqual(
    calls.launch.map((c) => ({ name: c.name, context: c.context })),
    [{ name: "assigned-issues", context: { widgetIssueId: "123" } }],
  );
  assert.deepEqual(calls.openUrl, []);
  assert.deepEqual(calls.notifyFailure, []);
});

test("openWidgetTarget falls back to search-issues when primary command is disabled", async () => {
  const { calls, deps } = createMockDeps((opts) => {
    if (opts.name === "assigned-issues") {
      throw new Error("No enabled command: linear/linear/assigned-issues");
    }
  });
  await openWidgetTarget(
    "assigned-issues",
    {
      context: { widgetIssueId: "123" },
      fallbackCommands: ["search-issues"],
      fallbackUrl: "https://linear.app/acme/issue/ENG-1",
    },
    deps,
  );
  assert.deepEqual(
    calls.launch.map((c) => ({ name: c.name, context: c.context })),
    [
      { name: "assigned-issues", context: { widgetIssueId: "123" } },
      { name: "search-issues", context: { widgetIssueId: "123" } },
    ],
  );
  assert.deepEqual(calls.openUrl, []);
  assert.deepEqual(calls.notifyFailure, []);
});

test("openWidgetTarget falls back to issue URL when all target commands are disabled", async () => {
  const { calls, deps } = createMockDeps((opts) => {
    throw new Error(`No enabled command: linear/linear/${opts.name}`);
  });
  await openWidgetTarget(
    "assigned-issues",
    {
      context: { widgetIssueId: "123" },
      fallbackCommands: ["search-issues"],
      fallbackUrl: "https://linear.app/acme/issue/ENG-1",
    },
    deps,
  );
  assert.deepEqual(
    calls.launch.map((c) => ({ name: c.name, context: c.context })),
    [
      { name: "assigned-issues", context: { widgetIssueId: "123" } },
      { name: "search-issues", context: { widgetIssueId: "123" } },
    ],
  );
  assert.deepEqual(calls.openUrl, ["https://linear.app/acme/issue/ENG-1"]);
  assert.deepEqual(calls.notifyFailure, []);
});

test("openWidgetTarget reports friendly disabled message when no URL and commands disabled", async () => {
  const { calls, deps } = createMockDeps((opts) => {
    throw new Error(`No enabled command: linear/linear/${opts.name}`);
  });
  await openWidgetTarget("assigned-issues", { fallbackCommands: ["search-issues"] }, deps);
  assert.equal(calls.notifyFailure.length, 1);
  assert.match(calls.notifyFailure[0].title, /disabled/);
});
