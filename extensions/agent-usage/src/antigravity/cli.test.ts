import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { fetchAntigravityCliUsage, resolveAgyBinaryPath } from "./cli.ts";

const AGY_USAGE_JSON_FIXTURE = JSON.stringify({
  conversation_id: "",
  status: "SUCCESS",
  response: "Gemini Models\tWeekly Limit Remaining\t98%\t2099-12-30T08:03:45Z\n",
  duration_seconds: 0,
  num_turns: 0,
  command: {
    name: "usage",
    data: {
      description: "Within each group, models share a weekly limit and a 5-hour limit.",
      groups: [
        {
          name: "Gemini Models",
          description: "Models within this group: Gemini Neon, Gemini Carbon",
          buckets: [
            {
              id: "gemini-weekly",
              name: "Weekly Limit Remaining",
              window: "weekly",
              remaining_fraction: 0.9789,
              reset_time: "2099-12-30T08:03:45Z",
            },
            {
              id: "gemini-5h",
              name: "Five Hour Limit Remaining",
              window: "5h",
              remaining_fraction: 0.99,
              reset_time: "2099-12-23T18:03:45Z",
            },
          ],
        },
        {
          name: "Claude and GPT models",
          description: "Models within this group: Claude Opus, Claude Sonnet",
          buckets: [
            {
              id: "3p-weekly",
              name: "Weekly Limit Remaining",
              window: "weekly",
              remaining_fraction: 1,
            },
            {
              id: "3p-5h",
              name: "Five Hour Limit Remaining",
              window: "5h",
              remaining_fraction: 1,
            },
          ],
        },
      ],
    },
  },
});

test("resolveAgyBinaryPath finds executable from AGY_PATH env override", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-cli-test-"));
  const binaryPath = path.join(tempDir, "agy");
  fs.writeFileSync(binaryPath, "#!/bin/sh\n");
  fs.chmodSync(binaryPath, 0o755);

  try {
    assert.equal(resolveAgyBinaryPath({ AGY_PATH: binaryPath }, tempDir, "darwin"), binaryPath);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("resolveAgyBinaryPath finds executable in ~/.local/bin when PATH is empty", () => {
  const tempHome = fs.mkdtempSync(path.join(os.tmpdir(), "agy-home-test-"));
  const binDir = path.join(tempHome, ".local", "bin");
  fs.mkdirSync(binDir, { recursive: true });
  const binaryPath = path.join(binDir, "agy");
  fs.writeFileSync(binaryPath, "#!/bin/sh\n");
  fs.chmodSync(binaryPath, 0o755);

  try {
    assert.equal(resolveAgyBinaryPath({ PATH: "" }, tempHome, "darwin"), binaryPath);
  } finally {
    fs.rmSync(tempHome, { recursive: true, force: true });
  }
});

test("fetchAntigravityCliUsage parses agy usage --json output", async () => {
  let receivedBinary = "";
  let receivedArgs: string[] = [];

  const result = await fetchAntigravityCliUsage(
    () => "/usr/local/bin/agy",
    async (binaryPath, args) => {
      receivedBinary = binaryPath;
      receivedArgs = args;
      return AGY_USAGE_JSON_FIXTURE;
    },
  );

  assert.equal(receivedBinary, "/usr/local/bin/agy");
  assert.deepEqual(receivedArgs, ["usage", "--json"]);
  assert.ok(result);
  assert.equal(result.error, null);
  assert.equal(result.usage?.quotaGroups?.length, 2);
  assert.equal(result.usage?.quotaGroups?.[0].displayName, "Gemini Models");
  assert.equal(result.usage?.quotaGroups?.[0].buckets[0].bucketId, "gemini-weekly");
  assert.equal(result.usage?.quotaGroups?.[0].buckets[0].percentLeft, 98);
  assert.equal(result.usage?.quotaGroups?.[0].buckets[0].resetAt, "2099-12-30T08:03:45.000Z");
  assert.equal(result.usage?.quotaGroups?.[0].buckets[1].percentLeft, 99);
  assert.equal(result.usage?.quotaGroups?.[1].displayName, "Claude and GPT models");
  assert.equal(result.usage?.quotaGroups?.[1].buckets[0].percentLeft, 100);
  assert.equal(result.usage?.quotaGroups?.[1].buckets[0].resetAt, null);
});

test("fetchAntigravityCliUsage returns null when agy binary is not installed", async () => {
  const result = await fetchAntigravityCliUsage(() => null);
  assert.equal(result, null);
});

test("fetchAntigravityCliUsage returns null when agy exits with error or non-SUCCESS status", async () => {
  const execFailed = await fetchAntigravityCliUsage(
    () => "/usr/local/bin/agy",
    async () => {
      throw new Error("command failed");
    },
  );
  assert.equal(execFailed, null);

  const errorStatus = await fetchAntigravityCliUsage(
    () => "/usr/local/bin/agy",
    async () => JSON.stringify({ status: "ERROR", command: { name: "usage", data: { groups: [] } } }),
  );
  assert.equal(errorStatus, null);

  const invalidJson = await fetchAntigravityCliUsage(
    () => "/usr/local/bin/agy",
    async () => "not json",
  );
  assert.equal(invalidJson, null);
});
