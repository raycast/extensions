import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import * as install from "../src/install-mint.ts";
import { INSTALL_WORDS, installFromDMG, installMintWithBrew } from "../src/install-mint.ts";
import { mintSetupFinished } from "../src/mint-saved.ts";
import { appVersion, fakeMac } from "./install-fixture.mts";

// VM walk 3 12-03 W3-O2 (`runs/raycast-store-1203c/evidence/walk/T3/`, REPORT.md "O-2"): Mint removed, Mac Status said
// "Press ↵ to install Mint. This command opens as soon as Mint is ready." ↵. Homebrew installed Mint (exit 0, 22.4 s);
// at 21 s macOS asked "“Mint” is an app downloaded from the Internet. Are you sure you want to open it?" (Homebrew keeps
// the quarantine flag), and Raycast's window was gone for the 420 s watched (`t018.png`, `t021.png`). In the second
// walk Mac Status came back at ~21 s with "Mint is ready" while the same question waited (`raycast-store-1203b/
// evidence/walk/R7/t021.png`): the outcome was a race. In the first walk's DMG install (no quarantine) Mint's own
// window opened at 32.2 s and Raycast's was gone too (`raycast-store-1203/evidence/runs/W10/dmg-dmg-after-screen.png`).
// The page opened Mint (`openMint(MINT_APP_PATH)`) right after the install: whatever came up took focus, and Raycast
// closes its window when it loses focus.
//
// Mint does not need its window for these commands: mint-cli runs Mint's executable headless (`--raycast-surface`,
// `MintCLI/SurfaceCommand.swift` `runRequest`; `Mint/App/AppDelegate.swift` `shouldSkipInteractiveBootstrap`, no
// LaunchServices, so no Gatekeeper question), the extension finds the CLI inside the bundle
// (`/Applications/Mint.app/Contents/Resources/mint-cli`, `mint-cli.ts`), and Mac Status leads with "Finish Setting Up
// Mint" until Mint's first run is done (`mint-saved.ts` `mintSetupFinished`). So after the install the command the
// person opened comes back, and Mint's window opens when they ask for it.
//
// The steps here are the real ones: Homebrew is a script standing in for `brew` run by `installMintWithBrew`, and the
// DMG is `installFromDMG` on a Mac in a temp folder (`install-fixture.mts`).

const api = install as Record<string, any>;
const read = (name: string) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");

/** A `brew` that prints `lines` and exits with `code`, and the extension's support folder beside it. */
function brewThat(t: { after: (fn: () => void) => void }, { lines = "", code = 0 }) {
  const root = mkdtempSync(join(tmpdir(), "mint-install-after-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "bin"));
  const brew = join(root, "bin", "brew");
  writeFileSync(join(root, "out.txt"), lines);
  writeFileSync(brew, `#!/bin/sh\ncat '${root}/out.txt'\nexit ${code}\n`);
  chmodSync(brew, 0o755);
  return { brew, support: join(root, "support") };
}

const INSTALLED =
  "==> Installing Cask mint\n==> Moving App 'Mint.app' to '/Applications/Mint.app'\n🍺  mint was successfully installed!\n";

/** Install Mint's run with every step recorded in `events`; `over` replaces any part. */
function recorded(events: string[], over: Record<string, unknown> = {}) {
  return {
    // The DMG path, as with `INSTALL_DMG_IN_RAYCAST` on; the browser case passes false.
    inRaycast: true,
    onProgress: () => undefined,
    ready: () => {
      events.push("ready");
    },
    reopen: async () => {
      events.push("reopen");
    },
    recheck: () => {
      events.push("recheck");
    },
    ...over,
  };
}

test("W3-O2: after Homebrew installs Mint, the command the person opened comes back, and Raycast opens no Mint window", async (t) => {
  assert.equal(typeof api.runInstall, "function", "runInstall is missing");
  const { brew, support } = brewThat(t, { lines: INSTALLED });
  const events: string[] = [];
  const result = await api.runInstall(
    recorded(events, {
      brew,
      withBrew: async (found: string) => {
        events.push("homebrew");
        return installMintWithBrew(
          found,
          support,
          () => undefined,
          () => true,
        );
      },
      fromDMG: async () => {
        events.push("dmg");
        return { outcome: "failed", why: "download" };
      },
    }),
  );
  assert.deepEqual(result, { outcome: "installed", reopened: true });
  // "Mint is ready" first, then the command; nothing else in between can take Raycast's focus.
  assert.deepEqual(events, ["homebrew", "ready", "reopen"]);
});

test("W3-O2: after the DMG installs Mint, the same: the command comes back, and Raycast opens no Mint window", async () => {
  assert.equal(typeof api.runInstall, "function", "runInstall is missing");
  const mac = fakeMac();
  const events: string[] = [];
  const result = await api.runInstall(
    recorded(events, {
      fromDMG: async () => {
        events.push("dmg");
        return installFromDMG(mac.folder, () => undefined, { appPath: mac.appPath, retryDelays: [], tools: mac.tools });
      },
    }),
  );
  assert.equal(appVersion(mac.appPath), "1.2.7", "Mint is in Applications");
  assert.deepEqual(result, { outcome: "installed", reopened: true });
  assert.deepEqual(events, ["dmg", "ready", "reopen"]);
});

test("W3-O2: when Homebrew did not install Mint, the DMG does, and then the command comes back", async (t) => {
  assert.equal(typeof api.runInstall, "function", "runInstall is missing");
  const { brew, support } = brewThat(t, { lines: "Error: Download failed on Cask 'mint'\n", code: 1 });
  const mac = fakeMac();
  const events: string[] = [];
  const result = await api.runInstall(
    recorded(events, {
      brew,
      withBrew: async (found: string) => {
        events.push("homebrew");
        return installMintWithBrew(
          found,
          support,
          () => undefined,
          () => false,
        );
      },
      fromDMG: async () => {
        events.push("dmg");
        return installFromDMG(mac.folder, () => undefined, { appPath: mac.appPath, retryDelays: [], tools: mac.tools });
      },
    }),
  );
  assert.deepEqual(result, { outcome: "installed", reopened: true });
  // Homebrew stopped part-way on its own, so it runs once more, then the DMG (VM walk 8 12-19 I1).
  assert.deepEqual(events, ["homebrew", "homebrew", "dmg", "ready", "reopen"]);
});

test("I1 (VM walk 8 12-19): Homebrew that stopped part-way runs once more; with the switch off, the browser says why", async (t) => {
  const { brew, support } = brewThat(t, { lines: "Error: Download failed on Cask 'mint'\n", code: 1 });
  const events: string[] = [];
  const result = await api.runInstall(
    recorded(events, {
      brew,
      inRaycast: false,
      withBrew: async (found: string) => {
        events.push("homebrew");
        return installMintWithBrew(
          found,
          support,
          () => undefined,
          () => false,
        );
      },
      fromDMG: async () => {
        events.push("dmg");
        throw new Error("no DMG with the switch off");
      },
    }),
  );
  assert.deepEqual(result, { outcome: "browser", brewStopped: true });
  assert.deepEqual(events, ["homebrew", "homebrew"]);
  // A second run that installs Mint ends there, with the command back.
  let runs = 0;
  const second: string[] = [];
  const installed = await api.runInstall(
    recorded(second, {
      brew,
      inRaycast: false,
      withBrew: async () => {
        runs += 1;
        second.push("homebrew");
        return runs === 1 ? { installed: false, logged: true, again: true } : { installed: true, logged: true };
      },
      fromDMG: async () => {
        throw new Error("never");
      },
    }),
  );
  assert.deepEqual(installed, { outcome: "installed", reopened: true });
  assert.deepEqual(second, ["homebrew", "homebrew", "ready", "reopen"]);
  // No second run after the ten-minute cap or when Homebrew finished without Mint: nothing new would come of it.
  const once: string[] = [];
  await api.runInstall(
    recorded(once, {
      brew,
      inRaycast: false,
      withBrew: async () => {
        once.push("homebrew");
        return { installed: false, logged: true };
      },
      fromDMG: async () => {
        throw new Error("never");
      },
    }),
  );
  assert.deepEqual(once, ["homebrew"]);
});

test("W3-O2: when Raycast cannot reopen the command, the page checks again in place and gives way to it", async () => {
  assert.equal(typeof api.runInstall, "function", "runInstall is missing");
  const mac = fakeMac();
  const events: string[] = [];
  const result = await api.runInstall(
    recorded(events, {
      fromDMG: () =>
        installFromDMG(mac.folder, () => undefined, { appPath: mac.appPath, retryDelays: [], tools: mac.tools }),
      reopen: async () => {
        events.push("reopen");
        throw new Error("Command not found");
      },
    }),
  );
  assert.deepEqual(result, { outcome: "installed", reopened: false });
  assert.deepEqual(events, ["ready", "reopen", "recheck"]);
});

test("W3-O2: an install that did not finish says nothing is ready and reopens nothing", async () => {
  assert.equal(typeof api.runInstall, "function", "runInstall is missing");
  // Another app named Mint is there: the installer is left for the person's drag.
  const other = fakeMac({ installed: "1.0.0" });
  const events: string[] = [];
  const left = await api.runInstall(
    recorded(events, {
      fromDMG: () =>
        installFromDMG(other.folder, () => undefined, { appPath: other.appPath, retryDelays: [], tools: other.tools }),
    }),
  );
  assert.equal(left.outcome, "open-dmg");
  // The download did not match: nothing installed.
  const bad = fakeMac({ signed: () => false });
  const failed = await api.runInstall(
    recorded(events, {
      fromDMG: () =>
        installFromDMG(bad.folder, () => undefined, { appPath: bad.appPath, retryDelays: [], tools: bad.tools }),
    }),
  );
  assert.deepEqual(failed, { outcome: "failed", why: "signature", detail: "not signed by DZG Studio" });
  // The Store's other way: the browser download, and no DMG in Raycast.
  const browser = await api.runInstall(
    recorded(events, {
      inRaycast: false,
      fromDMG: async () => {
        events.push("dmg");
        return { outcome: "failed", why: "download" };
      },
    }),
  );
  assert.deepEqual(browser, { outcome: "browser" });
  assert.deepEqual(events, [], "no ready, no reopen, no DMG");
});

test("W3-O2: the page reopens its own command through Raycast, and never opens Mint's window itself", () => {
  const page = read("missing-mint.tsx");
  const body = page.slice(page.indexOf("async function install()"));
  assert.match(body, /await runInstall\(\{/);
  assert.match(
    body,
    /reopen: \(\) => launchCommand\(\{ name: environment\.entryPointName, type: LaunchType\.UserInitiated \}\)/,
  );
  assert.match(body, /recheck: onRetry/);
  assert.doesNotMatch(page, /openMint\(/, "Mint's window opens when the person asks for it");
  // The page's promise stays true: the command opens as soon as Mint is ready.
  assert.equal(INSTALL_WORDS.ready, "This command opens as soon as Mint is ready.");
  assert.match(page, /\$\{INSTALL_WORDS\.install\} \$\{INSTALL_WORDS\.ready\}|installSteps\(state\)/);
});

test("W3-O2: the next step after the install is on screen: Mac Status asks to finish setting up Mint", (t) => {
  // Installed from Raycast and never opened: Mint has written no config yet.
  const root = mkdtempSync(join(tmpdir(), "mint-install-after-config-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(mintSetupFinished(join(root, "config.json")), false);
  const status = read("mint-status.tsx");
  assert.match(status, /\{setupDone \? null : \(/);
  assert.match(status, /title="Finish Setting Up Mint"/);
  assert.match(status, /<Action title="Open Mint" icon=\{Icon\.AppWindow\} onAction=\{\(\) => openMint\(\)\} \/>/);
});
