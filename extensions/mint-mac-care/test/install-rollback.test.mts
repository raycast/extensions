import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test from "node:test";
import { installFromDMG } from "../src/install-mint.ts";
import { appVersion, fakeMac, fsError } from "./install-fixture.mts";

// Review 12-03, X-F1 + C-F21: the old Mint leaves Applications only once the new one is in its place.

test("when the new Mint cannot be put in place, the old one is back in Applications", async () => {
  const mac = fakeMac({
    installed: "1.2.6",
    dmgVersion: "1.2.7",
    // The first rename (the old copy to the Trash) works; the second (the new copy into place) fails.
    rename: (_from, _to, call) => {
      if (call === 2) throw fsError("EIO");
    },
  });
  const result = await installFromDMG(mac.folder, () => undefined, {
    appPath: mac.appPath,
    trash: mac.trash,
    replace: "mint-direct",
    retryDelays: [],
    tools: mac.tools,
  });
  assert.notEqual(result.outcome, "installed");
  assert.equal(appVersion(mac.appPath), "1.2.6", "the old Mint is in Applications again");
  assert.deepEqual(readdirSync(mac.trash), [], "and not left in the Trash");
  assert.deepEqual(
    readdirSync(mac.applications).filter((name) => name !== "Mint.app"),
    [],
    "no staging copy is left beside it",
  );
});

test("a replaced Mint goes to the Trash under its own name once the new one is in place", async () => {
  const mac = fakeMac({ installed: "1.2.6", dmgVersion: "1.2.7" });
  const result = await installFromDMG(mac.folder, () => undefined, {
    appPath: mac.appPath,
    trash: mac.trash,
    replace: "mint-direct",
    retryDelays: [],
    tools: mac.tools,
  });
  assert.equal(result.outcome, "installed");
  assert.equal(appVersion(mac.appPath), "1.2.7");
  assert.deepEqual(readdirSync(mac.trash), ["Mint 1.2.6.app"]);
  assert.deepEqual(readdirSync(mac.applications), ["Mint.app"]);
});
