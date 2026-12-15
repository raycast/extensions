import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, test } from "node:test";
import { checkSetup, checkSignalCli, firstOpenStep, writeConfig } from "../src/signal/setup.ts";

const FAKE = join(import.meta.dirname, "fixtures", "fake-signal-cli");
const dir = mkdtempSync(join(tmpdir(), "signal-setup-checks-"));
after(() => rmSync(dir, { recursive: true, force: true }));
afterEach(() => delete process.env.FAKE_ACCOUNTS);

const BROKEN = join(dir, "broken-signal-cli");
writeFileSync(BROKEN, "#!/bin/sh\necho 'Error: missing libsignal' >&2\nexit 1\n");
chmodSync(BROKEN, 0o755);
const NO_CONFIG = join(dir, "missing", "config.json");
const nowhere = { brewPaths: [join(dir, "no-brew")], signalCliPaths: [join(dir, "no-signal-cli")] };

test("nothing installed: signal-cli is the first open step", async () => {
  const c = await checkSetup({ configPath: NO_CONFIG, ...nowhere });
  assert.deepEqual(c, { brew: undefined, signalCli: undefined, configured: undefined, accounts: [] });
  assert.equal(firstOpenStep(c), "signal-cli");
});

test("Homebrew is found but signal-cli isn't", async () => {
  const c = await checkSetup({ configPath: NO_CONFIG, brewPaths: [FAKE], signalCliPaths: nowhere.signalCliPaths });
  assert.equal(c.brew, FAKE);
  assert.equal(firstOpenStep(c), "signal-cli");
});

test("signal-cli that doesn't start reports its error", async () => {
  const c = await checkSetup({ configPath: NO_CONFIG, ...nowhere, signalCliPaths: [BROKEN] });
  assert.equal(c.signalCli, BROKEN);
  assert.match(c.versionError ?? "", /missing libsignal/);
  assert.equal(firstOpenStep(c), "runs");
});

test("working signal-cli with 0, 1 or 2 linked accounts", async () => {
  for (const accounts of ["", "+4911111111", "+4911111111,+4922222222"]) {
    process.env.FAKE_ACCOUNTS = accounts;
    const c = await checkSetup({ configPath: NO_CONFIG, ...nowhere, signalCliPaths: [FAKE] });
    assert.equal(c.version, "0.14.11");
    assert.deepEqual(c.accounts, accounts.split(",").filter(Boolean));
    assert.equal(c.configured, undefined);
    assert.equal(firstOpenStep(c), "account");
  }
});

test("an existing config supplies the account and the signal-cli path", async () => {
  const configPath = join(dir, "config.json");
  writeConfig({ account: "+4900000000", signalCli: FAKE }, configPath);
  const c = await checkSetup({ configPath, ...nowhere });
  assert.equal(c.signalCli, FAKE);
  assert.equal(c.configured, "+4900000000");
});

test("checkSignalCli for the settings page", async () => {
  assert.deepEqual(await checkSignalCli({ configPath: NO_CONFIG, ...nowhere }), {
    error: "signal-cli is not installed",
  });
  assert.deepEqual(await checkSignalCli({ configPath: NO_CONFIG, signalCliPaths: [FAKE] }), {
    bin: FAKE,
    version: "0.14.11",
  });
  const broken = await checkSignalCli({ configPath: NO_CONFIG, signalCliPaths: [BROKEN] });
  assert.equal(broken.bin, BROKEN);
  assert.match(broken.error ?? "", /missing libsignal/);
});
