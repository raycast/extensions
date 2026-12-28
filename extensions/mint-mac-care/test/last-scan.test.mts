// Round 15, VM walk 6 (12-04, `/Volumes/MintVMs/runs/raycast-store-1204f/REPORT.md`, "Other things seen"): one Scan,
// three values. Free Disk's Optimizable pane read "Last Scan 10 min ago" at 13:11:29Z, its footer "32 min ago" at about
// 13:05Z and Mac Status "41 min ago" at 13:13:33Z, for the Raycast Scan of 12:53:50Z (finished about 16 s later).
// The pane read its copies look's time (Get Back Space's look at 13:00:4x); the footer and Mac Status read Mint's menu
// bar time, about 12:32, which still named the Scan before Raycast's.
//
// These tests evaluate the views' own expressions (`free-disk-view.mts`): Free Disk's `listedAt` and `listedTime`, the
// `listedAt` its `facts` gives each pane, and Mac Status's `groupsAt` and `newestScan`; then the real `paneFacts`,
// `freeDiskStatus` and `scannedAgo` draw each "Last Scan" at one moment.
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

register("./raycast-api-hook.mjs", import.meta.url);
const list = await import("../src/free-disk-list.ts");
const recent = await import("../src/recent-answer.ts");
const store = await import("../src/recent-store.ts");
const steps = await import("../src/free-disk-steps.ts");
const { SCAN_ROW, paneFacts } = await import("../src/free-disk-panes.ts");

import { FREE_DISK_BODY, MAC_STATUS_BODY, js, render, scanView, statusView } from "./free-disk-view.mts";
import { evaluate } from "./source-expression.mts";

const PANE_KEYS = [SCAN_ROW, "optimizable", "safeToClean", "yours", "look", "keep"] as const;
const at = (time: string) => Date.parse(`2026-12-04T${time}Z`);
/** The walk's times. Mint's menu bar time is the Inference the report names: about 12:32, from Mac Status's "41 min". */
const MENU_BAR = { at: at("12:32:17"), reclaimableBytes: 22.7e9 };
const RAYCAST_SCAN = at("12:54:06");
const CLEAN_SAVED = "2026-12-04T12:57:29Z";
const COPIES_LOOK = at("13:00:44");

/** Free Disk 's `listedAt` and `listedTime` as the view computes them, with Mint's saved rows listed. */
function freeDiskTime(ranAt: number | undefined) {
  const savedDisk = { sessionID: "saved" };
  return render(scanView, FREE_DISK_BODY, ["listedAt", "listedTime"], {
    disk: savedDisk,
    savedDisk,
    scanAnswer: undefined,
    scanDoneAt: { current: 0 },
    savedAnswer: { savedAt: CLEAN_SAVED },
    scanTimeOf: recent.scanTimeOf,
    menuBar: MENU_BAR,
    liveKept: undefined,
    copiesAnswer: { items: [] },
    copiesKept: { at: COPIES_LOOK },
    hourKept: undefined,
    shownScanAt: list.shownScanAt,
    saved: { isLoading: false },
    raycastScanAt: () => ranAt,
  }).listedTime as number | undefined;
}

/** What Free Disk's `facts` passes a pane as `listedAt` and (before round 15) `lookedAt`, from the view's own source. */
function paneInput(key: string, listedTime: number | undefined) {
  const start = scanView.indexOf("function facts(", FREE_DISK_BODY);
  const body = scanView.slice(start, scanView.indexOf("\n  }\n", start));
  const field = (name: string) => new RegExp(`\\n\\s*${name}: ([^\\n]+),\\n`).exec(body)?.[1];
  const scope = {
    key,
    listedTime,
    copiesDoneAt: { current: 0 },
    copiesAnswer: { items: [] },
    copiesKept: { at: COPIES_LOOK },
    hourKept: undefined,
    copiesAt: COPIES_LOOK,
  };
  const value = (name: string) => {
    const expression = field(name);
    return expression === undefined ? undefined : evaluate<number | undefined>(js(`(${expression})`), scope);
  };
  return { listedAt: value("listedAt"), lookedAt: value("lookedAt") };
}

/** Mac Status's "Last Scan" time as the view computes it, its groups from Mint's saved rows. */
function macStatusTime(ranAt: number | undefined) {
  return render(statusView, MAC_STATUS_BODY, ["groupsAt", "newestScan"], {
    safe: { from: "saved" },
    shownLook: { at: MENU_BAR.at },
    heldLook: undefined,
    freeDisk: undefined,
    pageAt: undefined,
    menuBar: MENU_BAR,
    status: { data: { disk: {} } },
    parsedTime: (value: string | undefined) => (value === undefined ? undefined : Date.parse(value)),
    lastScanAt: (recent as Record<string, unknown>).lastScanAt,
    raycastScanAt: () => ranAt,
  }).newestScan as number | undefined;
}

/** Every "Last Scan" each surface draws at `now`. */
function lastScans(now: number) {
  const listedTime = freeDiskTime(RAYCAST_SCAN);
  const panes = PANE_KEYS.map((key) => {
    const facts = paneFacts(key, { now, scanning: false, itemsFound: 1985, ...paneInput(key, listedTime) } as never);
    return [key, facts.find((fact) => fact.title === "Last Scan")?.text];
  });
  const footer = list.freeDiskStatus({
    now,
    reading: false,
    receipts: [],
    listedAt: listedTime,
    listed: true,
  } as never);
  const status = macStatusTime(RAYCAST_SCAN);
  return {
    panes: Object.fromEntries(panes) as Record<string, string | undefined>,
    footer: /last Scan ([^"·]+?)(?:"|$| ·)/.exec(JSON.stringify(footer))?.[1],
    macStatus: status === undefined ? undefined : recent.scannedAgo(status, now),
  };
}

test("walk 6: Free Disk's panes, its footer and Mac Status name one Scan, Raycast's of 12:53, at every moment", () => {
  for (const now of [at("13:05:00"), at("13:11:29"), at("13:13:33")]) {
    const expected = recent.scannedAgo(RAYCAST_SCAN, now);
    const seen = lastScans(now);
    for (const key of [SCAN_ROW, "optimizable", "safeToClean", "yours"]) assert.ok(seen.panes[key], key);
    for (const [key, text] of Object.entries(seen.panes)) {
      if (text !== undefined) assert.equal(text, expected, `${key} pane: ${JSON.stringify(seen)}`);
    }
    assert.equal(seen.footer, expected, JSON.stringify(seen));
    assert.equal(seen.macStatus, expected, JSON.stringify(seen));
  }
  // 13:11:29: "17 min ago" everywhere (the walk read 10, 32 and 41 min for one Scan).
  assert.equal(lastScans(at("13:11:29")).footer, "17 min ago");
});

test("Last Scan is the newest Scan Mint or Raycast ran; with nothing listed, Free Disk names none (W3-DA)", () => {
  const lastScanAt = (recent as Record<string, unknown>).lastScanAt as typeof recent.lastScanAt | undefined;
  assert.ok(lastScanAt, "recent-answer.ts exports lastScanAt");
  assert.equal(lastScanAt({ shown: MENU_BAR.at, mint: MENU_BAR.at, raycast: RAYCAST_SCAN }), RAYCAST_SCAN);
  assert.equal(lastScanAt({ shown: RAYCAST_SCAN, mint: MENU_BAR.at }), RAYCAST_SCAN);
  assert.equal(lastScanAt({ mint: MENU_BAR.at }), MENU_BAR.at);
  assert.equal(lastScanAt({ shown: Number.NaN, mint: undefined }), undefined);
  assert.equal(list.shownScanAt(false, MENU_BAR.at, MENU_BAR.at, RAYCAST_SCAN), undefined);
  // Without a Raycast Scan, Mint's own time stands as before (Free Disk and Mac Status agree on it too).
  assert.equal(freeDiskTime(undefined), MENU_BAR.at);
  assert.equal(macStatusTime(undefined), MENU_BAR.at);
});

test("walk 9: while Mint's newer Scan is read, the rows still listed keep their own time", () => {
  const listed = MENU_BAR.at - 12 * 60_000;
  assert.equal(list.shownScanAt(true, listed, MENU_BAR.at, undefined, true), listed);
  assert.equal(list.shownScanAt(true, listed, MENU_BAR.at, undefined, false), MENU_BAR.at);
  // Read again after a clean: no newer Scan, so nothing is catching up and the bar stays still.
  assert.equal(list.catchingUp(true, MENU_BAR.at, MENU_BAR.at), false);
  assert.equal(list.catchingUp(true, listed, MENU_BAR.at), true);
  assert.equal(list.catchingUp(true, undefined, MENU_BAR.at), false);
});

/** A stand-in mint-cli whose `disk.scan` answers as Mint 1.2.7 does: finished, or stopped (`cancelled`). */
function standIn(answer: object) {
  const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "mint-last-scan-cli-"));
  const path = join(dir, "mint-cli");
  writeFileSync(
    path,
    `#!${process.execPath}\nprocess.stdout.write(${JSON.stringify(JSON.stringify({ schemaVersion: 2, capability: "surface.v1", action: "disk.scan", ok: true, ...answer }))});\n`,
  );
  chmodSync(path, 0o755);
  return { path, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test("a Scan Raycast asked for is noted when it finishes, through the one call every Raycast Scan makes", async () => {
  const raycastScanAt = (store as Record<string, unknown>).raycastScanAt as (() => number | undefined) | undefined;
  assert.ok(raycastScanAt, "recent-store.ts exports raycastScanAt");
  const before = raycastScanAt();
  const stopped = standIn({ cancelled: true, complete: false });
  try {
    await steps.lookRequest(
      "disk",
      stopped.path,
      "stopped-1",
      { action: "disk.scan" } as never,
      "disk.scan",
      async () => true,
    );
  } finally {
    stopped.done();
  }
  assert.equal(raycastScanAt(), before, "a stopped Scan is no Scan");
  const finished = standIn({ sessionID: "s-1", items: [], totalBytes: 0 });
  const asked = Date.now();
  try {
    await steps.lookRequest(
      "disk",
      finished.path,
      "finished-1",
      { action: "disk.scan" } as never,
      "disk.scan",
      async () => true,
    );
  } finally {
    finished.done();
  }
  const noted = raycastScanAt();
  assert.ok(noted !== undefined && noted >= asked - 1000 && noted <= Date.now(), `noted ${noted}`);
});
