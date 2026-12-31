// VM walk 8 (2026-12-19, /Volumes/MintVMs/runs/raycast-store-1219a/REPORT.md): the extension's failures, each fixed
// here and checked again in walk 8b. L2: Free Memory's ending was lost after Esc. L3: Mac Status kept "Desktop · 14 to
// sort" after Organize. P3: the plan page was blank for 13–20 s with "Buy One-Time" already on ↵. I1: Homebrew stopped
// part-way and the browser opened with no word why. I2: after the browser download nothing came back. Store picture 1:
// the Scan row read "Last Scan 1 …".
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PENDING_QUIT_MS, receiptSinceQuit } from "../src/memory-receipt.ts";
import { countsAfterOrganize } from "../src/mint-saved.ts";
import { freeDiskStatus } from "../src/free-disk-list.ts";
import { INSTALL_WORDS, installPrimary, installSteps } from "../src/install-mint.ts";

const read = (name: string) => readFileSync(join(import.meta.dirname, "..", "src", name), "utf8");
const MB = 1_000_000;
const NOW = Date.parse("2026-12-19T11:42:00Z");

test("L2: a quit sent before Esc is told at the next opening, from Mint's fresh look", () => {
  const pending = {
    at: NOW - 30_000,
    apps: [
      { name: "ImageOptim", size: 28.2 * MB },
      { name: "VLC", size: 64 * MB },
    ],
  };
  // ImageOptim quit, VLC is still running.
  const receipt = receiptSinceQuit(pending, [{ name: "VLC" }, { name: "Safari" }], NOW);
  assert.equal(receipt?.quit, 1);
  assert.equal(receipt?.bytes, 28.2 * MB);
  // Nothing quit: nothing to tell. Too old: nothing either. No quit kept: nothing.
  assert.equal(receiptSinceQuit(pending, [{ name: "VLC" }, { name: "ImageOptim" }], NOW), undefined);
  assert.equal(receiptSinceQuit({ ...pending, at: NOW - PENDING_QUIT_MS - 1 }, [], NOW), undefined);
  assert.equal(receiptSinceQuit(undefined, [], NOW), undefined);
  // Two apps of one name, one still running: one quit.
  const twins = {
    at: NOW,
    apps: [
      { name: "Code", size: 5 * MB },
      { name: "Code", size: 7 * MB },
    ],
  };
  assert.equal(receiptSinceQuit(twins, [{ name: "Code" }], NOW)?.quit, 1);

  const page = read("mint-memory.tsx");
  // Kept before the request, forgotten once its answer is in (or failed), read once at the next opening.
  assert.match(page, /keepMemoryQuit\([\s\S]*?runMintSurface<MemoryRelease>[\s\S]*?forgetMemoryQuit\(\)/);
  assert.match(page, /useState\(\(\) => readMemoryQuit\(\)\)/);
  // The ending is said also when the window closed while it ran (a toast is a HUD then).
  assert.match(
    page,
    /Toast\.Style\.Success,\s*title: `\$\{formatCompact\(answer\.bytes\)\} freed · \$\{plural\(answer\.quit, "app"\)\} quit`/,
  );
});

test("L3: a folder organized from Raycast after Mint's count was written is counted afresh", () => {
  const counts = { "/Users/a/Desktop": 14, "/Users/a/Downloads": 46 };
  const written = NOW - 60_000;
  assert.deepEqual(countsAfterOrganize(counts, written, { "/Users/a/Desktop": NOW }), { "/Users/a/Downloads": 46 });
  // Organized before Mint wrote the file again: Mint's count stands.
  assert.deepEqual(countsAfterOrganize(counts, written, { "/Users/a/Desktop": written - 1 }), counts);
  assert.deepEqual(countsAfterOrganize(counts, written, {}), counts);
  assert.match(read("mint-status.tsx"), /savedFolderProgress\(organizedFolders\(\)\)/);
  assert.match(read("mint-organize.tsx"), /savedFolderProgress\(organizedFolders\(\)\)/);
  assert.match(
    read("mint-organize.tsx"),
    /const moved = response\.result\.filesMoved;[\s\S]{0,200}noteOrganized\(folder\.path\)/,
  );
});

test("P3: the plan page says what it waits for, and ↵ buys nothing until the plans are on it", () => {
  const page = read("plan-wall.tsx");
  assert.match(page, /markdown=\{loading \? PLAN_WAIT : markdown\}/);
  assert.match(page, /\{loading \? null : \(\s*<ActionPanel\.Section>\s*\{tiles\.map/);
});

test("I1 and I2: the page says why the browser opened, and opens a saved installer at once", () => {
  const browser = installSteps({ otherEdition: false, browser: true, brewStopped: true });
  assert.ok(browser.startsWith(`${INSTALL_WORDS.brewStopped} ${INSTALL_WORDS.browser}`), browser);
  assert.ok(!installSteps({ otherEdition: false, browser: true }).includes(INSTALL_WORDS.brewStopped));
  // A Mint.dmg already in Downloads: ↵ opens it.
  assert.equal(installPrimary({ otherEdition: false, dmg: "/Users/a/Downloads/Mint.dmg" }), "open-dmg");
  const page = read("missing-mint.tsx");
  assert.match(page, /reinstall \|\| edition \? undefined : downloadedMintDMG\(\)/);
  // Mint arrived while the person was in the browser or the installer: the page turns into the command in place and
  // says "Mint is ready" once (a HUD while Raycast's window is hidden). Not launchCommand, which with the window hidden
  // brought nothing forward and closed the command (walk 8b R-I2 b).
  assert.match(
    page,
    /if \(\(browser \|\| left\) && !told\.current\) \{\s*told\.current = true;\s*void showToast\(\{ style: Toast\.Style\.Success, title: INSTALL_WORDS\.installed \}\);\s*\}\s*onRetry\(\);/,
  );
  const landing = page.slice(page.indexOf("if (mintCLIPresent())"), page.indexOf("RECHECK_MS);"));
  assert.doesNotMatch(landing, /launchCommand/);
});

test("Store picture 1: beside its tag the Scan row says when, and with no Scan yet it has no tag", () => {
  const listed = freeDiskStatus({
    now: NOW,
    reading: false,
    receipts: [],
    listed: true,
    listedAt: NOW - 15 * 60_000,
    freeable: 22.3e9,
  });
  assert.equal(listed.when, "15 min ago");
  assert.equal(listed.action, "Scan Again");
  const finished = freeDiskStatus({
    now: NOW,
    reading: false,
    receipts: [],
    listed: true,
    listedAt: NOW,
    finishedAt: NOW - 1_000,
    freeable: 1e9,
  });
  assert.equal(finished.when, "Just now");
  const none = freeDiskStatus({ now: NOW, reading: false, receipts: [], listed: false });
  assert.equal(none.when, undefined);
  const scan = read("mint-scan.tsx");
  assert.match(scan, /title=\{!runLine && canScan && status\.action && status\.when \? status\.when : status\.title\}/);
  assert.match(scan, /canScan && status\.action && status\.kind !== "none"/);
});

test("R-Un (walk 8b): the refusal fits beside the action, with the app's name in the title", () => {
  const page = read("mint-uninstall.tsx");
  assert.match(page, /title: `\$\{app\.name\} is still running`,[\s\S]{0,240}message: "Quit it, then try again\.",/);
  // Walk 8b's 750 pt window cut "Draft Notes is still running  Quit it, then uninstall again. Nothi…" at 67 characters.
  assert.ok("Draft Notes is still running".length + 2 + "Quit it, then try again.".length < 60);
});
