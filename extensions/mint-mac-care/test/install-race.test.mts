import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { installFromDMG } from "../src/install-mint.ts";
import { appVersion, dmgBytes, fakeMac, serve } from "./install-fixture.mts";

// Review 12-03, C-F11: a second ↵ never shares a first run's files, a copy is checked again before it goes in,
// and the page offers nothing that starts a second run while one goes on.

const src = new URL("../src/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, src), "utf8");

test("two runs at once each download and copy into files of their own", async () => {
  const mac = fakeMac({ installed: "1.2.6", fetch: serve(dmgBytes(), { delayMs: 20 }) });
  const options = {
    appPath: mac.appPath,
    trash: mac.trash,
    replace: "any" as const,
    retryDelays: [],
    tools: mac.tools,
  };
  await Promise.all([
    installFromDMG(mac.folder, () => undefined, options),
    installFromDMG(mac.folder, () => undefined, options),
  ]);
  const dmgs = mac.calls.filter((call) => call.startsWith("hdiutil attach")).map((call) => call.split(" ").pop());
  const staged = mac.calls.filter((call) => call.startsWith("ditto")).map((call) => call.split(" ").pop());
  assert.equal(dmgs.length, 2);
  assert.notEqual(dmgs[0], dmgs[1], "each run has a DMG of its own");
  assert.equal(new Set(staged).size, staged.length, "each run copies into a staging folder of its own");
});

test("a copy that is not Mint as DZG Studio signed it never goes into Applications", async () => {
  const mac = fakeMac({
    installed: "1.2.6",
    // The DMG's Mint and the installed one pass; the copy made from it does not (cut off, or changed meanwhile).
    signed: (path) => !path.includes(".Mint-raycast"),
  });
  const result = await installFromDMG(mac.folder, () => undefined, {
    appPath: mac.appPath,
    trash: mac.trash,
    replace: "mint-direct",
    retryDelays: [],
    tools: mac.tools,
  });
  assert.notEqual(result.outcome, "installed");
  assert.equal(appVersion(mac.appPath), "1.2.6");
  assert.deepEqual(readdirSync(mac.applications), ["Mint.app"], "the copy is gone");
});

test("earlier runs' installers do not pile up in the support folder (10 left behind → at most 2 recent)", async () => {
  const mac = fakeMac();
  const old = (Date.now() - 2 * 60 * 60_000) / 1000;
  // Ten runs from two hours ago and ten from just now, each with its installer, and the DMG of the old fixed name.
  for (let index = 0; index < 20; index++) {
    const run = join(mac.folder, `run-${index}`);
    mkdirSync(run);
    writeFileSync(join(run, "Mint.dmg"), "x");
    if (index < 10) {
      utimesSync(join(run, "Mint.dmg"), old, old);
      utimesSync(run, old, old);
    }
  }
  writeFileSync(join(mac.folder, "Mint.dmg"), "x");
  const result = await installFromDMG(mac.folder, () => undefined, {
    appPath: mac.appPath,
    trash: mac.trash,
    retryDelays: [],
    tools: mac.tools,
  });
  assert.equal(result.outcome, "installed");
  const left = readdirSync(mac.folder);
  assert.ok(left.length <= 2, `left: ${left.join(", ")}`);
  assert.ok(!left.some((name) => /^run-[0-9]$/.test(name)), "the two-hour-old ones are gone");
  assert.equal(existsSync(join(mac.folder, "Mint.dmg")), false);
});

test("while a run goes on, ↵ starts nothing more and Check Again is not offered", () => {
  const view = read("update-view.tsx");
  const page = read("missing-mint.tsx");
  // The guard is set before the first await, so a second ↵ in the same tick finds it.
  assert.match(view, /async function update\(\) \{\s*if \(running\.current\) return;\s*running\.current = true;/);
  assert.match(page, /async function install\(\) \{\s*if \(running\.current\) return;\s*running\.current = true;/);
  assert.match(view, /\{busy \? null : \(?\s*<Action title="Check Again"/);
});
