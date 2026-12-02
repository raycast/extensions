import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveAddress } from "../src/lib/voyager/address.ts";
import { checkCommandEntry } from "../src/lib/voyager/command-entry.ts";

const prod = resolveAddress("prod", "/Users/tester");
const dev = resolveAddress("dev", "/Users/tester");

test("the command starts immediately when its app is installed", async () => {
  const getApplications = async () => [{ bundleId: dev.bundleId }, {}];
  assert.equal(await checkCommandEntry(prod.bundleId, getApplications), "app_missing");
  assert.equal(await checkCommandEntry(dev.bundleId, getApplications), "ready");
});

test("rechecking detects newly installed and removed apps", async () => {
  let installed = false;
  const getApplications = async () => (installed ? [{ bundleId: prod.bundleId }] : []);
  assert.equal(await checkCommandEntry(prod.bundleId, getApplications), "app_missing");
  assert.equal(await checkCommandEntry(prod.bundleId, getApplications), "app_missing");
  installed = true;
  assert.equal(await checkCommandEntry(prod.bundleId, getApplications), "ready");
  installed = false;
  assert.equal(await checkCommandEntry(prod.bundleId, getApplications), "app_missing");
});

test("a failed installation lookup does not count as an absent app", async () => {
  const result = await checkCommandEntry(prod.bundleId, async () => {
    throw new Error("Application lookup failed");
  });
  assert.equal(result, "check_failed");
});
