import assert from "node:assert/strict";
import { chmodSync } from "node:fs";
import test from "node:test";
import { installFromDMG } from "../src/install-mint.ts";
import { UPDATE_WORDS, mintAppRunning, quitMint, runUpdate, type UpdateSystem } from "../src/update-mint.ts";
import { appVersion, fakeMac, fsError, serve, type FakeMac } from "./install-fixture.mts";

// Review 12-03, C-F5: Mint is quit only once the new copy is downloaded, checked and ready to go in; a failed
// update reopens a Mint it quit; an osascript that fails means "unknown", never "not running".

/** runUpdate on a fake Mac where Mint is open: what it did, in order. */
function openMintOn(mac: FakeMac, events: string[]): Partial<UpdateSystem> {
  return {
    appPath: mac.appPath,
    running: async () => {
      events.push("running?");
      return true;
    },
    quit: async () => {
      events.push("quit");
      return true;
    },
    findBrew: () => undefined,
    // The DMG path these checks drive, as with `INSTALL_DMG_IN_RAYCAST` on.
    dmgInRaycast: true,
    openMint: () => events.push("reopen"),
    installFromDMG: (folder, onProgress, options) =>
      installFromDMG(folder, onProgress, { ...options, trash: mac.trash, retryDelays: [], tools: mac.tools }),
  };
}

const update = (mac: FakeMac, wanted = "1.2.7") => ({
  wanted,
  folder: mac.folder,
  confirm: async () => true,
  started: () => undefined,
  onProgress: () => undefined,
});

test("a download that fails leaves Mint open: it is never quit", async () => {
  const mac = fakeMac({ installed: "1.2.6", fetch: serve(Buffer.alloc(0), { status: 503 }) });
  const events: string[] = [];
  const result = await runUpdate(update(mac), openMintOn(mac, events));
  assert.equal(result.outcome, "stopped");
  assert.deepEqual(events, ["running?"], "Mint was not quit");
  assert.equal(appVersion(mac.appPath), "1.2.6");
});

test("Applications Raycast cannot write to leaves Mint open: it is never quit", async (t) => {
  const mac = fakeMac({ installed: "1.2.6" });
  chmodSync(mac.applications, 0o555);
  t.after(() => chmodSync(mac.applications, 0o755));
  const events: string[] = [];
  const result = await runUpdate(update(mac), openMintOn(mac, events));
  assert.equal(result.outcome === "stopped" && result.next, "open-mint");
  assert.deepEqual(events, ["running?"], "Mint was not quit");
});

test("Mint is quit after the new copy is ready, and reopened when it cannot go in", async () => {
  const mac = fakeMac({
    installed: "1.2.6",
    rename: (_from, _to, call) => {
      if (call === 2) throw fsError("EIO");
    },
  });
  const events: string[] = [];
  const at = (name: string) => mac.calls.findIndex((call) => call.startsWith(name));
  const system = openMintOn(mac, events);
  const quit = system.quit!;
  system.quit = async () => {
    events.push(`quit after ${at("ditto") >= 0 ? "copy" : "nothing"}`);
    return quit();
  };
  const result = await runUpdate(update(mac), system);
  assert.equal(result.outcome, "stopped");
  assert.deepEqual(events, ["running?", "quit after copy", "quit", "reopen"]);
  assert.equal(appVersion(mac.appPath), "1.2.6");
});

test("a Mint that would not quit stays as it is, and the update says so", async () => {
  const mac = fakeMac({ installed: "1.2.6" });
  const events: string[] = [];
  const system = openMintOn(mac, events);
  system.quit = async () => {
    events.push("quit");
    return false;
  };
  const result = await runUpdate(update(mac), system);
  assert.equal(result.outcome === "stopped" && result.line, UPDATE_WORDS.busy);
  assert.equal(appVersion(mac.appPath), "1.2.6", "nothing was replaced");
});

test("when osascript fails, whether Mint runs is unknown: the update stops and says so", async () => {
  const failing = ((
    _file: string,
    _args: string[],
    _options: unknown,
    callback: (e: Error | null, out: string) => void,
  ) => callback(new Error("osascript: execution error"), "")) as Parameters<typeof mintAppRunning>[0];
  assert.equal(await mintAppRunning(failing), undefined);
  assert.equal(await quitMint(0, failing), undefined);
  const mac = fakeMac({ installed: "1.2.6" });
  let installs = 0;
  const result = await runUpdate(update(mac), {
    appPath: mac.appPath,
    running: () => mintAppRunning(failing),
    quit: () => quitMint(0, failing),
    findBrew: () => undefined,
    // The DMG path these checks drive, as with `INSTALL_DMG_IN_RAYCAST` on.
    dmgInRaycast: true,
    installFromDMG: async () => {
      installs += 1;
      return { outcome: "installed", app: mac.appPath };
    },
  });
  assert.equal(result.outcome === "stopped" && result.line, UPDATE_WORDS.unknown);
  assert.equal(installs, 0);
});

test("an update that throws midway still ends, and reopens the Mint it quit", async () => {
  const mac = fakeMac({ installed: "1.2.6" });
  const events: string[] = [];
  const system = openMintOn(mac, events);
  system.installFromDMG = async (_folder, _onProgress, options) => {
    await options?.beforeReplace?.();
    throw new Error("boom");
  };
  const result = await runUpdate(update(mac), system);
  assert.equal(result.outcome, "stopped");
  assert.deepEqual(events, ["running?", "quit", "reopen"]);
});

test("a quit step that throws changes nothing and leaves the installer detached", async () => {
  const mac = fakeMac({ installed: "1.2.6" });
  const result = await installFromDMG(mac.folder, () => undefined, {
    appPath: mac.appPath,
    trash: mac.trash,
    replace: "mint-direct",
    retryDelays: [],
    tools: mac.tools,
    beforeReplace: async () => {
      throw new Error("osascript vanished");
    },
  });
  assert.deepEqual(result, { outcome: "held", why: "unknown" });
  assert.equal(appVersion(mac.appPath), "1.2.6");
  assert.ok(mac.calls.some((call) => call.startsWith("hdiutil detach")));
});
