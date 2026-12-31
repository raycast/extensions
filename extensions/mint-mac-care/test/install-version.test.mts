import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { installFromDMG } from "../src/install-mint.ts";
import { Judge, readVersionAsync } from "../src/mint-cli.ts";
import { runUpdate } from "../src/update-mint.ts";
import { appVersion, fakeMac } from "./install-fixture.mts";

// Review 12-03, C-F4 + X-F2: a slow version read is "slow", never "too old"; the update never installs an older
// Mint over a newer one, nor one older than the version the feed has ready.

function script(body: string): string {
  const path = join(mkdtempSync(join(tmpdir(), "mint-cli-")), "mint-cli");
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
  return path;
}

async function judged(path: string, timeout: number) {
  const judge = new Judge();
  judge.signature("valid");
  assert.equal(judge.version(path, await readVersionAsync(path, timeout)), undefined);
  return judge.answer();
}

test("a mint-cli version read that runs out of time, or is killed, is slow, not too old", async () => {
  assert.deepEqual(await judged(script("sleep 5"), 300), { status: "slow" });
  assert.deepEqual(await judged(script("kill -9 $$"), 5_000), { status: "slow" });
  // A read that answered, but not as this extension needs, is still too old.
  assert.deepEqual(await judged(script("exit 1"), 5_000), { status: "incompatible" });
  assert.deepEqual(await judged(script(`echo '{"product":"Mint","schemaVersion":1}'`), 5_000), {
    status: "incompatible",
  });
});

test("the update never puts an older Mint over a newer one", async () => {
  const mac = fakeMac({ installed: "1.3.0", dmgVersion: "1.2.7" });
  const result = await installFromDMG(mac.folder, () => undefined, {
    appPath: mac.appPath,
    trash: mac.trash,
    replace: "mint-direct",
    retryDelays: [],
    tools: mac.tools,
  });
  assert.equal(result.outcome, "failed");
  assert.equal(result.outcome === "failed" && result.why, "older");
  assert.equal(appVersion(mac.appPath), "1.3.0", "the newer Mint stays in Applications");
  assert.deepEqual(readdirSync(mac.trash), [], "nothing went to the Trash");
});

test("the update never installs a Mint older than the version the feed has ready", async () => {
  const mac = fakeMac({ installed: "1.2.0", dmgVersion: "1.2.7" });
  const result = await installFromDMG(mac.folder, () => undefined, {
    appPath: mac.appPath,
    trash: mac.trash,
    replace: "mint-direct",
    wanted: "1.2.8",
    retryDelays: [],
    tools: mac.tools,
  });
  assert.equal(result.outcome === "failed" && result.why, "older");
  assert.equal(appVersion(mac.appPath), "1.2.0");
  // The same Mint again (a damaged copy put right) is not older.
  const same = fakeMac({ installed: "1.2.7", dmgVersion: "1.2.7" });
  const again = await installFromDMG(same.folder, () => undefined, {
    appPath: same.appPath,
    trash: same.trash,
    replace: "mint-direct",
    wanted: "1.2.7",
    retryDelays: [],
    tools: same.tools,
  });
  assert.equal(again.outcome, "installed");
});

test("an update that left a Mint older than the one wanted is not called a success", async () => {
  const mac = fakeMac({ installed: "1.2.0", dmgVersion: "1.2.7" });
  const result = await runUpdate(
    { wanted: "1.2.8", folder: mac.folder, confirm: async () => true, started: () => undefined, onProgress: () => {} },
    {
      appPath: mac.appPath,
      running: async () => false,
      findBrew: () => undefined,
      // The DMG path these checks drive, as with `INSTALL_DMG_IN_RAYCAST` on.
      dmgInRaycast: true,
      // Whatever the install says, the version in Applications is what counts.
      installFromDMG: async () => ({ outcome: "installed", app: mac.appPath }),
    },
  );
  assert.equal(result.outcome, "stopped");
});
