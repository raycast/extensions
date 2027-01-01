// What Mint Insights reads: Mint's own records, and one question to Mint where a figure must be the one ↵ acts on.
// Nothing here changes anything in Mint. A record that is not there leaves its part of the page unsaid.

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  copiesLookKey,
  freeDiskFigures,
  keptCopies,
  keptOnOpen,
  keptOptimizable,
  keptUse,
  statusSafeToClean,
  statusSavedLook,
} from "./free-disk-list";
import type { CopiesLook, FreeDiskAnswer } from "./free-disk-list";
import { guardWatches, memoryDays, parseCareRuns } from "./insights-model";
import type { CareRun, MemoryDay } from "./insights-model";
import { runMintSurface } from "./mint-cli";
import type { MintCLIVersion } from "./mint-cli";
import { bucketsOf } from "./mint-panes";
import type { DiskScan } from "./mint-panes";
import { diskTotal, lastCopiesLook, lastMintScan, lastScanStamp, savedGroupsAt } from "./mint-saved";
import { readOlderScan } from "./older-scan";
import { mintScannedSince, optimizableFigure, scanTimeOf } from "./recent-answer";
import type { Verify } from "./free-disk-steps";
import { FREE_DISK_ANSWER, keepSaved, lastRunEnded, optimizableLeft, readKeptSaved, readRecent } from "./recent-store";

const support = () => join(homedir(), "Library", "Application Support", "Mint");

async function readJSON(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    // Not there, or being written: the next opening reads it again.
    return undefined;
  }
}

export async function readCareRuns(folder = support()): Promise<CareRun[]> {
  return parseCareRuns(await readJSON(join(folder, "disk-clean-history.json")));
}

export async function readMemoryRecord(
  now = Date.now(),
  folder = support(),
): Promise<{ days: MemoryDay[]; watches: boolean }> {
  const care = join(folder, "memory-care");
  const [days, mode, alive] = await Promise.all([
    readJSON(join(folder, "care-days.json")),
    readJSON(join(care, "guard-mode.json")),
    readJSON(join(care, "outcome", "alive.json")),
  ]);
  return { days: memoryDays(days, now), watches: guardWatches(mode, alive, now) };
}

type SavedRows = Partial<DiskScan> & { available: boolean; savedAt?: string };
/**
 * What can come back, never as one sum (Yukun, 2026-12-30: "只拿不删的"): what files give back made smaller, nothing
 * deleted, and what apps make again, each with when it was looked at. A part Mint did not say is left out.
 */
export type Ready = { smaller?: number; again?: number; at?: number; againAt?: number };

/**
 * What can come back now, as Free Disk and Mac Status count each group (`diskTotal`), and when that Scan ran. Mint's hourly Scan is enough: Auto Care need not be on. Mint is asked for its last Scan only when
 * Raycast keeps none of it or a clean ended since, by Mac Status's own rule.
 */
export async function readReady(
  cli: string,
  version: MintCLIVersion,
  signal?: AbortSignal,
  /** The signature check before the request (the tests' stand-in CLIs are unsigned scripts). */
  verify?: Verify,
): Promise<Ready> {
  const has = (capability: string) => version.capabilities?.includes(capability) ?? false;
  const grouped = has("surface.groups.v1");
  const savedRows = has("surface.saved.v1");
  const now = Date.now();
  const keptKey = `${FREE_DISK_ANSWER}:${has("surface.optimizable.v1") ? 2 : 1}`;
  const ended = lastRunEnded();
  const kept = keptOnOpen(readRecent<FreeDiskAnswer>(keptKey), ended, undefined, now);
  const copies = keptCopies({ kept, alone: readRecent<CopiesLook>(copiesLookKey(keptKey)), now });
  const menuBar = lastMintScan();
  const page = savedGroupsAt();
  const freeDisk = freeDiskFigures(kept, grouped, savedRows && !!kept && mintScannedSince(kept.at, menuBar?.at));
  const lookOf = (answer: SavedRows | undefined) => {
    if (!answer?.available || !answer.sections || !answer.savedAt) return undefined;
    const listed = bucketsOf({ sessionID: "", sections: answer.sections }, undefined, grouped);
    return {
      at: scanTimeOf(Date.parse(answer.savedAt), menuBar?.at),
      safeToCleanBytes: listed.find((bucket) => bucket.key === "safeToClean")?.bytes ?? 0,
    };
  };
  const stamp = lastScanStamp();
  const cached = lookOf(readKeptSaved<SavedRows>(stamp));
  const keptActs = keptUse({ now, at: freeDisk?.at, session: freeDisk?.session, saved: "asking" }) === "act";
  const from = freeDisk?.at ?? page?.at;
  const afterRun = ended !== undefined && (from === undefined || ended > from);
  let asked: ReturnType<typeof lookOf>;
  let failed = false;
  if (savedRows && (afterRun || freeDisk?.otherScan || (!cached && !keptActs))) {
    try {
      const answer = await runMintSurface<SavedRows>(cli, { action: "disk.saved" }, 60_000, signal, verify);
      keepSaved(stamp, { ...answer, stamp });
      asked = lookOf(answer);
    } catch (error) {
      if (signal?.aborted) throw error;
      // Safe to clean is then not known, and neither is a total: never one that leaves it out.
      failed = true;
    }
  }
  const fresh = statusSavedLook({ now, kept: freeDisk, asked, cached: failed && afterRun ? undefined : cached });
  // Nothing newer to count: the last Scan there was, with its age, as Free Disk and Mac Status list it (the walk of
  // 12-31: "—" here beside their 8.4 GB from the same Scan).
  const older = savedRows && !fresh && !freeDisk ? readOlderScan(keptKey, now) : undefined;
  const look =
    fresh ??
    (older && lookOf({ available: true, sections: older.disk.sections, savedAt: new Date(older.at).toISOString() }));
  const safe = statusSafeToClean({
    savedRows,
    look,
    kept: freeDisk,
    keptActs,
    asking: false,
    page: page?.groups.safeToCleanBytes,
  });
  const counted = optimizableFigure({ bytes: page?.groups.optimizableBytes, at: page?.at }, optimizableLeft(now));
  const { optimizable } = diskTotal({
    looked: keptOptimizable(copies, grouped),
    page: counted.bytes,
    pageAt: counted.at,
    copiesAt: lastCopiesLook(),
    safeToClean: safe.bytes,
    failed: failed && !look,
  });
  return {
    smaller: optimizable,
    again: safe.bytes,
    at: copies ? copies.at : counted.at,
    againAt: safe.from === "saved" ? (older?.at ?? look?.at) : safe.from === "kept" ? freeDisk?.at : page?.at,
  };
}
