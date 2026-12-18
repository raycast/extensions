import assert from "node:assert/strict";
import test from "node:test";

import { agyFailure, agyUsageToQuotaSummary, classifyAgyOutput } from "./cli.ts";
import { fetchAntigravityUsageWithCli } from "./fetcher.ts";

const AGY_OUTPUT = JSON.stringify({
  status: "SUCCESS",
  command: {
    name: "usage",
    data: {
      groups: [
        {
          name: "Gemini Models",
          buckets: [
            {
              id: "gemini-weekly",
              name: "Weekly Limit Remaining",
              window: "weekly",
              remaining_fraction: 0.99,
              reset_time: "2026-12-21T03:16:52Z",
            },
            {
              id: "gemini-5h",
              name: "Five Hour Limit Remaining",
              window: "5h",
              remaining_fraction: 0.95,
              reset_time: "1970-01-01T00:00:00Z",
            },
            { id: "gemini-argon-wtu-weekly", window: "weekly", remaining_fraction: 1, disabled: true },
          ],
        },
        {
          name: "Claude and GPT models",
          buckets: [{ id: "3p-5h", name: "Five Hour Limit Remaining", window: "5h", remaining_fraction: 1 }],
        },
      ],
    },
  },
});

test("agyUsageToQuotaSummary maps CLI buckets and drops disabled ones and epoch resets", () => {
  const summary = agyUsageToQuotaSummary(AGY_OUTPUT);
  assert.ok(summary);
  const [gemini] = summary.groups as { displayName: string; buckets: Record<string, unknown>[] }[];
  assert.equal(gemini.displayName, "Gemini Models");
  assert.deepEqual(
    gemini.buckets.map((bucket) => [bucket.bucketId, bucket.remainingFraction, bucket.resetTime]),
    [
      ["gemini-weekly", 0.99, "2026-12-21T03:16:52Z"],
      ["gemini-5h", 0.95, undefined],
    ],
  );
  assert.equal(agyUsageToQuotaSummary('{"status":"ERROR"}'), null);
  assert.equal(agyUsageToQuotaSummary("Please sign in to view account usage"), null);
});

test("fetchAntigravityUsageWithCli uses CLI quotas with the identity loader's email and plan", async () => {
  let fallbackCalled = false;
  const result = await fetchAntigravityUsageWithCli(
    async () => ({ stdout: AGY_OUTPUT, error: null }),
    async () => ({ email: "dev@example.com", plan: "Pro" }),
    async () => {
      fallbackCalled = true;
      return { usage: null, error: null };
    },
  );
  assert.equal(fallbackCalled, false);
  assert.equal(result.usage?.accountEmail, "dev@example.com");
  assert.equal(result.usage?.accountPlan, "Pro");
  assert.deepEqual(
    result.usage?.quotaGroups?.flatMap((group) => group.buckets.map((bucket) => [bucket.bucketId, bucket.percentLeft])),
    [
      ["gemini-weekly", 99],
      ["gemini-5h", 95],
      ["3p-5h", 100],
    ],
  );
});

test("fetchAntigravityUsageWithCli keeps CLI quotas when the identity can't be loaded", async () => {
  const result = await fetchAntigravityUsageWithCli(
    async () => ({ stdout: AGY_OUTPUT, error: null }),
    async () => {
      throw new Error("offline");
    },
  );
  assert.equal(result.error, null);
  assert.equal(result.usage?.accountEmail, null);
  assert.equal(result.usage?.quotaGroups?.length, 2);
});

const NOT_RUNNING = { type: "not_running" as const, message: "Antigravity isn't running. Open it, then refresh." };

test("classifyAgyOutput recognises an outdated CLI and an expired sign-in", () => {
  const outdated = classifyAgyOutput('error: unexpected argument "usage" found\n\nUsage: agy [OPTIONS]');
  assert.equal(outdated?.type, "cli_outdated");
  assert.match(outdated?.message ?? "", /agy 1\.5\.22 or later/);

  const signedOut = classifyAgyOutput("Error: Please sign in to view account usage.");
  assert.equal(signedOut?.type, "unauthorized");
  assert.equal(signedOut?.message, "Antigravity sign-in expired. Run `agy login`.");
  assert.equal(signedOut?.hint, "After signing in, press ⌘R to check again.");

  assert.equal(classifyAgyOutput("panic: something else"), null);
});

test("agyFailure never echoes the CLI's output and calls a timeout a network error", () => {
  const generic = agyFailure("secret-looking stderr text");
  assert.equal(generic.type, "unknown");
  assert.doesNotMatch(generic.message, /secret-looking/);
  assert.equal(agyFailure("", { timedOut: true }).type, "network_error");
  assert.equal(agyFailure("Please sign in to view account usage", { timedOut: true }).type, "unauthorized");
});

test("fetchAntigravityUsageWithCli shows the CLI's failure, not 'not running', when every path fails", async () => {
  let identityLoaded = false;
  const result = await fetchAntigravityUsageWithCli(
    async () => ({ stdout: null, error: classifyAgyOutput("Please sign in to view account usage") }),
    async () => {
      identityLoaded = true;
      return null;
    },
    async () => ({ usage: null, error: NOT_RUNNING }),
  );
  assert.equal(identityLoaded, false);
  assert.equal(result.error?.type, "unauthorized");
  assert.equal(result.error?.hint, "After signing in, press ⌘R to check again.");
});

test("fetchAntigravityUsageWithCli classifies a sign-in message the CLI printed on stdout", async () => {
  const result = await fetchAntigravityUsageWithCli(
    async () => ({ stdout: "Please sign in to view account usage", error: null }),
    async () => null,
    async () => ({ usage: null, error: NOT_RUNNING }),
  );
  assert.equal(result.error?.type, "unauthorized");
});

test("fetchAntigravityUsageWithCli falls back when the CLI fails, and keeps the fallback's numbers", async () => {
  const usage = {
    accountEmail: null,
    accountPlan: null,
    models: [],
    primaryModel: null,
    secondaryModel: null,
    tertiaryModel: null,
    quotaGroups: [],
  };
  const result = await fetchAntigravityUsageWithCli(
    async () => ({ stdout: null, error: classifyAgyOutput('unexpected argument "usage"') }),
    async () => null,
    async () => ({ usage, error: null }),
  );
  assert.equal(result.usage, usage);
  assert.equal(result.error, null);
});

test("fetchAntigravityUsageWithCli keeps the fallback's error when the CLI isn't installed", async () => {
  const result = await fetchAntigravityUsageWithCli(
    async () => ({ stdout: null, error: null }),
    async () => null,
    async () => ({ usage: null, error: NOT_RUNNING }),
  );
  assert.equal(result.error?.type, "not_running");
});
