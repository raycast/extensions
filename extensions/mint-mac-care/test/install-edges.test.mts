import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { INSTALL_WORDS, installFromDMG, installPrimary, installSteps, notarized } from "../src/install-mint.ts";
import { UPDATE_WORDS, runUpdate } from "../src/update-mint.ts";
import { appVersion, fakeMac, fsError } from "./install-fixture.mts";

// Review 12-03, C-F21: spctl's answer is read as spctl means it, a Trash on another disk has its own way out, a
// throw never leaves the spinner on, and the installer left for the person's drag stays (on purpose).

const src = new URL("../src/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, src), "utf8");

test("only spctl's first line, about this app, says accepted", () => {
  const app = "/Volumes/Mint/Mint.app";
  assert.equal(notarized(`${app}: accepted\nsource=Notarized Developer ID\n`, app), true);
  // "accepted" in a folder name, and the source on another line, is not Apple's yes.
  assert.equal(notarized("/Volumes/Mint accepted/Mint.app: rejected\nsource=Notarized Developer ID", app), false);
  assert.equal(notarized(`${app}: rejected\nsource=Notarized Developer ID\n`, app), false);
  assert.equal(notarized(`/elsewhere/Mint.app: accepted\nsource=Notarized Developer ID\n`, app), false);
  assert.equal(notarized(`${app}: accepted\nsource=Developer ID\n`, app), false);
});

test("spctl that exits with an error is a no, whatever it printed", async () => {
  const mac = fakeMac({
    spctl: (app) => ({ ok: false, out: `${app}: accepted\nsource=Notarized Developer ID\n` }),
  });
  const result = await installFromDMG(mac.folder, () => undefined, {
    appPath: mac.appPath,
    trash: mac.trash,
    retryDelays: [],
    tools: mac.tools,
  });
  assert.equal(result.outcome === "failed" && result.why, "signature");
  assert.equal(existsSync(mac.appPath), false);
});

test("a Trash on another disk leaves the old Mint in place and offers the drag, not an endless retry", async () => {
  const mac = fakeMac({
    installed: "1.2.6",
    rename: (_from, to, call) => {
      if (call === 1 && to.startsWith(mac.trash)) throw fsError("EXDEV");
    },
  });
  const result = await installFromDMG(mac.folder, () => undefined, {
    appPath: mac.appPath,
    trash: mac.trash,
    replace: "any",
    retryDelays: [],
    tools: mac.tools,
  });
  assert.equal(result.outcome === "open-dmg" && result.why, "trash-elsewhere");
  assert.equal(appVersion(mac.appPath), "1.2.6");
  assert.deepEqual(readdirSync(mac.applications), ["Mint.app"]);
  if (result.outcome !== "open-dmg") return;
  const state = { otherEdition: false, dmg: result.dmg, why: result.why };
  assert.equal(installPrimary(state), "open-dmg", "↵ opens the installer");
  assert.ok(installSteps(state).includes(INSTALL_WORDS.why["trash-elsewhere"]));
});

test("the installer left for the person's drag stays on disk for it", async () => {
  // Kept on purpose: the person drags Mint out of it. The next run removes it (install-race.test.mts).
  const mac = fakeMac({ installed: "1.2.6" });
  const result = await installFromDMG(mac.folder, () => undefined, {
    appPath: mac.appPath,
    trash: mac.trash,
    retryDelays: [],
    tools: mac.tools,
  });
  assert.equal(result.outcome === "open-dmg" && result.why, "other-edition");
  assert.equal(result.outcome === "open-dmg" && existsSync(result.dmg), true);
});

test("a throw during Install or Update never leaves the spinner on", () => {
  for (const [file, fn] of [
    ["missing-mint.tsx", "install"],
    ["update-view.tsx", "update"],
  ] as const) {
    const body = read(file).split(`async function ${fn}() {`)[1] ?? "";
    assert.match(body, /\} finally \{\s*running\.current = false;\s*setProgress\(undefined\);/, file);
  }
});

test("an update whose Trash is on another disk leaves Mint as it was and hands over to Mint's own updater", async () => {
  const mac = fakeMac({
    installed: "1.2.6",
    rename: (_from, to, call) => {
      if (call === 1 && to.startsWith(mac.trash)) throw fsError("EXDEV");
    },
  });
  const events: string[] = [];
  const result = await runUpdate(
    { wanted: "1.2.7", folder: mac.folder, confirm: async () => true, started: () => undefined, onProgress: () => {} },
    {
      appPath: mac.appPath,
      running: async () => true,
      quit: async () => {
        events.push("quit");
        return true;
      },
      openMint: () => events.push("reopen"),
      findBrew: () => undefined,
      // The DMG path these checks drive, as with `INSTALL_DMG_IN_RAYCAST` on.
      dmgInRaycast: true,
      installFromDMG: (folder, onProgress, options) =>
        installFromDMG(folder, onProgress, { ...options, trash: mac.trash, retryDelays: [], tools: mac.tools }),
    },
  );
  assert.equal(result.outcome === "stopped" && result.line, UPDATE_WORDS.trashElsewhere);
  assert.equal(result.outcome === "stopped" && result.next, "open-mint");
  assert.deepEqual(events, ["quit", "reopen"]);
  assert.equal(appVersion(mac.appPath), "1.2.6");
});
