// The last Scan there was, once nothing newer can be listed (Yukun, 2026-12-22: "如果用户在 APP 上已经扫描过了,
// 一进 Raycast 就不要再重新扫描").
//
// Mint answers `disk.saved` for one day (`LastScanStore.ttl`), and Raycast lists its own Scan for one hour. Past that,
// Free Disk opened on "Scan to see what can come back" and Mac Status on "—", though the Scan was still on the disk: on
// Yukun's Mac on 12-22, with Mint closed since its Scan of 12-18. Free Disk even listed the rows it had kept and
// emptied the list when Mint answered. Now the last Scan stays listed with its age, and is only shown: Mint holds no
// review for it, so ↵ scans and nothing is offered to clean. Free Disk and Mac Status read it here, so they agree.
import { lstatSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { keptSince } from "./free-disk-list";
import type { FreeDiskAnswer, KeptAnswer } from "./free-disk-list";
import type { DiskScan } from "./mint-panes";
import { lastMintScan, lastScanStamp } from "./mint-saved";
import { scanTimeOf } from "./recent-answer";
import { lastRunEnded, readKeptSaved, readLastSaved, readRecent, writtenAt } from "./recent-store";

/** How long Mint answers `disk.saved` for a Scan (`LastScanStore.ttl`). */
export const SAVED_DAY_MS = 24 * 60 * 60_000;
/** Past this a Scan says too little about the disk to be listed. */
export const OLDER_MOST_MS = 30 * 24 * 60 * 60_000;

/** A Scan that is listed and never acted on. `safeOnly`: only Safe to clean is known, no other group was read. */
export type OlderScan = { at: number; disk: DiskScan; safeOnly: boolean };

/** Mint's last Scan as `disk.saved` listed it, kept by Free Disk or Mac Status. */
type SavedAnswer = { available?: boolean; savedAt?: string; sections?: DiskScan["sections"]; keep?: DiskScan["keep"] };

/**
 * Safe to clean out of `last-scan.json`: the rows Mint itself would clean (`maxRecommendedAction` "trash"), which add
 * up to the figure its menu bar shows (2026-12-22: 6 rows, 2,595,082,240 bytes, both). Which group any other row
 * belongs to is the Disk page's verdict and is not in the file, so no other row is listed.
 */
export function safeRowsFromFile(json: unknown): { at: number; disk: DiskScan } | undefined {
  const file = json as { savedAt?: unknown; result?: { items?: unknown } } | null;
  const at = typeof file?.savedAt === "string" ? Date.parse(file.savedAt) : Number.NaN;
  if (!Number.isFinite(at) || !Array.isArray(file?.result?.items)) return undefined;
  const items = (file.result.items as Array<Record<string, unknown> | null>).flatMap((row) =>
    row?.maxRecommendedAction === "trash" &&
    typeof row.id === "string" &&
    typeof row.path === "string" &&
    row.path.startsWith("/")
      ? [
          {
            id: row.id,
            label: typeof row.label === "string" && row.label ? row.label : row.path.split("/").pop()!,
            path: row.path,
            sizeBytes: typeof row.sizeBytes === "number" ? Math.max(0, row.sizeBytes) : 0,
            chip: typeof row.sourceDisplayName === "string" ? row.sourceDisplayName : undefined,
            defaultSelected: true,
            tier: "recommended",
            group: "rebuildable",
          },
        ]
      : [],
  );
  return { at, disk: { sessionID: "", sections: [{ id: "recommended", title: "Safe to clean", items }] } as DiskScan };
}

/** Whether a kept entry holds a Scan to list: a broken or older entry is let go, never read into a throw. */
function listable(disk: Partial<DiskScan> | undefined): boolean {
  return Array.isArray(disk?.sections) && disk.sections.every((section) => Array.isArray(section?.items));
}

/** The Scan without its review (nothing may be sent with it) and without the rows whose file has gone since. */
function shownOnly(disk: DiskScan, stillThere: (path: string) => boolean): DiskScan {
  const there = (item: { path: string }) => stillThere(item.path);
  return {
    sessionID: "",
    sections: disk.sections.map((section) => ({ ...section, items: section.items.filter(there) })),
    ...(disk.keep ? { keep: disk.keep } : {}),
  };
}

/**
 * The newest Scan there is to show: Raycast's own past its hour (`kept`), or Mint's, as Raycast last listed it from the
 * same `last-scan.json` (`saved`), else that file's own Safe to clean (`file`, read only when `saved` is not there).
 * None from after `now`, or older than `OLDER_MOST_MS`, or with no row left.
 */
export function pickOlder(input: {
  now: number;
  kept?: { at: number; data: { disk: DiskScan } };
  saved?: { at: number; disk: DiskScan };
  file: () => { at: number; disk: DiskScan } | undefined;
  stillThere: (path: string) => boolean;
}): OlderScan | undefined {
  const { now, kept, saved } = input;
  const mint = saved ? { ...saved, safeOnly: false } : undefined;
  const read = mint ? undefined : input.file();
  const known: OlderScan[] = [
    ...(kept ? [{ at: kept.at, disk: kept.data.disk, safeOnly: false }] : []),
    ...(mint ? [mint] : []),
    ...(read ? [{ ...read, safeOnly: true }] : []),
  ].filter((scan) => scan.at <= now && now - scan.at < OLDER_MOST_MS && listable(scan.disk));
  known.sort((a, b) => b.at - a.at);
  for (const scan of known) {
    const disk = shownOnly(scan.disk, input.stillThere);
    if (disk.sections.some((section) => section.items.length)) return { ...scan, disk };
  }
  return undefined;
}

const lastScanFile = () => join(homedir(), "Library", "Application Support", "Mint", "last-scan.json");

/** Whether Mint's last Scan is past the day `disk.saved` answers for: there is nothing to wait for. */
export function savedPastItsDay(now = Date.now(), at = writtenAt(lastScanFile())): boolean {
  return at !== undefined && now - at > SAVED_DAY_MS;
}

/** Gone only when macOS says there is no such file: a path it will not let Raycast look at stays listed. */
export function stillThere(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    return code !== "ENOENT" && code !== "ENOTDIR";
  }
}

/**
 * The rows of a listed Scan whose file has gone since (cleaned in Mint, removed in Finder), as Mint leaves them out of
 * its own last Scan (`LastScanStore.loadCurrent`). Keep's rows are not looked at: Mint does not either.
 */
export function vanishedRows(disk: DiskScan, there: (path: string) => boolean = stillThere): string[] {
  return disk.sections.flatMap((section) => section.items.filter((item) => !there(item.path)).map((item) => item.id));
}

/**
 * What Free Disk or Mac Status listed before Mint's newer Scan, shown with its own time for the 1 to 3 s Mint takes to
 * read that Scan out (VM walk 9: a Scan in Mint, then Raycast opened on "Reading Mint's last Scan…"). Never from before
 * a clean. Mint's file is not read for it: that names a part of Safe to clean only, the menu bar's 10.9 GB, and Free
 * Disk would jump to its 22.6 GB.
 */
export function readListedBefore(keptKey: string, now = Date.now()): OlderScan | undefined {
  const saved = readLastSaved<SavedAnswer>();
  const at = saved?.savedAt ? Date.parse(saved.savedAt) : Number.NaN;
  const ended = lastRunEnded();
  return pickOlder({
    now,
    kept: keptSince(readRecent<FreeDiskAnswer>(keptKey) as KeptAnswer | undefined, ended),
    saved:
      saved?.available && saved.sections && Number.isFinite(at) && (ended === undefined || at > ended)
        ? { at, disk: { sessionID: "", sections: saved.sections, keep: saved.keep } }
        : undefined,
    file: () => undefined,
    stillThere,
  });
}

/** The last Scan, for Free Disk and Mac Status to show when neither has a newer one to list (`keptKey`: Free Disk's). */
export function readOlderScan(keptKey: string, now = Date.now()): OlderScan | undefined {
  const saved = readKeptSaved<SavedAnswer>(lastScanStamp());
  const savedAt = saved?.savedAt ? Date.parse(saved.savedAt) : Number.NaN;
  return pickOlder({
    now,
    kept: keptSince(readRecent<FreeDiskAnswer>(keptKey) as KeptAnswer | undefined, lastRunEnded()),
    saved:
      saved?.available && saved.sections && Number.isFinite(savedAt)
        ? {
            at: scanTimeOf(savedAt, lastMintScan()?.at),
            disk: { sessionID: "", sections: saved.sections, keep: saved.keep },
          }
        : undefined,
    file: () => {
      try {
        return safeRowsFromFile(JSON.parse(readFileSync(lastScanFile(), "utf8")));
      } catch {
        return undefined;
      }
    },
    stillThere,
  });
}
