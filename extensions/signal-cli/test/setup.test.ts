import assert from "node:assert/strict";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, test } from "node:test";
import { loadConfig } from "../src/signal/config.ts";
import {
  findSignalCli,
  listLinkedAccounts,
  parseAccounts,
  parseOutdated,
  signalCliVersion,
  startLink,
  writeConfig,
} from "../src/signal/setup.ts";

const FAKE = join(import.meta.dirname, "fixtures", "fake-signal-cli");
const tempDirs: string[] = [];
after(() => tempDirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
afterEach(() => {
  delete process.env.FAKE_ACCOUNTS;
  delete process.env.FAKE_LINK_FAIL;
  delete process.env.FAKE_LINK_DELAY;
});

test("reads the signal-cli version", async () => {
  assert.equal(await signalCliVersion(FAKE), "0.14.11");
});

test("a missing signal-cli fails the version check", async () => {
  await assert.rejects(signalCliVersion("/nonexistent/signal-cli"));
});

test("findSignalCli prefers the configured binary and skips missing ones", () => {
  assert.equal(findSignalCli(FAKE), FAKE);
  const fallback = findSignalCli("/nonexistent/signal-cli");
  assert.notEqual(fallback, "/nonexistent/signal-cli");
});

test("parses linked accounts", async () => {
  assert.deepEqual(parseAccounts(""), []);
  assert.deepEqual(parseAccounts("Number: +4911111111\n"), ["+4911111111"]);
  process.env.FAKE_ACCOUNTS = "+4911111111,+4922222222";
  assert.deepEqual(await listLinkedAccounts(FAKE), ["+4911111111", "+4922222222"]);
});

test("startLink yields the URI first, then the linked number", async () => {
  const order: string[] = [];
  const session = startLink(FAKE, "Raycast (Test)");
  const uri = session.uri.then((u) => (order.push("uri"), u));
  const account = session.done.then((a) => (order.push("done"), a));
  assert.equal(await uri, "sgnl://linkdevice?uuid=fake&pub_key=fake");
  assert.equal(await account, "+4900000000");
  assert.deepEqual(order, ["uri", "done"]);
});

test("a failed link rejects with signal-cli's output", async () => {
  process.env.FAKE_LINK_FAIL = "1";
  const session = startLink(FAKE, "Raycast (Test)");
  await session.uri;
  await assert.rejects(session.done, /Connection closed/);
});

test("cancel stops the link process", async () => {
  process.env.FAKE_LINK_DELAY = "10000";
  const session = startLink(FAKE, "Raycast (Test)");
  await session.uri;
  const started = Date.now();
  session.cancel();
  await assert.rejects(session.done, /cancelled/);
  assert.ok(Date.now() - started < 2000);
});

test("writeConfig writes a private config that loadConfig reads", () => {
  const dir = mkdtempSync(join(tmpdir(), "signal-setup-"));
  tempDirs.push(dir);
  const path = join(dir, "nested", "config.json");
  writeConfig({ account: "+4900000000", signalCli: FAKE }, path);
  assert.equal(statSync(path).mode & 0o777, 0o600);
  const cfg = loadConfig(path);
  assert.equal(cfg.account, "+4900000000");
  assert.equal(cfg.signalCli, FAKE);
});

test("parses brew outdated output", () => {
  assert.equal(parseOutdated('{"formulae":[],"casks":[]}'), undefined);
  assert.equal(
    parseOutdated('{"formulae":[{"name":"signal-cli","installed_versions":["0.14.11"],"current_version":"0.14.12"}]}'),
    "0.14.12",
  );
});
