// Show Disk Growth by bucket (DZG-965): what the command reads, in order, and what it says when a read fails. Pure but
// for the sources it is handed, so each failure has its own tested line (test/growth.test.mts).

import { growthModel } from "./growth-parts";
import type { AtlasEntry, GrowthIndex, GrowthModel, ScanRow } from "./growth-parts";
import type { HistoryRead } from "./growth-history";

export type GrowthSources = {
  /** Mint's folder history (growth-history.ts). */
  history: () => Promise<HistoryRead>;
  /** Mint's last Scan as `disk.saved` answers it (kept, else asked); undefined when Mint gives none. */
  savedRows: () => Promise<ScanRow[] | undefined>;
  /** `last-scan.json` read by its kinds; undefined when there is none or it cannot be read. */
  fileRows: () => Promise<ScanRow[] | undefined>;
  /** Mint's disk map for owners and app sizes; [] when there is none or it cannot be read. */
  atlas: () => Promise<AtlasEntry[]>;
  home: string;
};

export type GrowthLoad =
  | { status: "ok"; model: GrowthModel; index: GrowthIndex }
  /** No folder history yet, or one day of it: Mint records one at each Scan, and what grew needs two days. */
  | { status: "noHistory" }
  | { status: "historyUnreadable"; message: string }
  /** No Scan to sort what grew into buckets. */
  | { status: "noScan" };

/** `windowDays`: how far back "what grew" looks (7 for the command; Raycast AI asks for 1 to 30). */
export async function loadGrowth(sources: GrowthSources, options: { windowDays?: number } = {}): Promise<GrowthLoad> {
  const [history, saved, atlas] = await Promise.all([
    sources.history(),
    sources.savedRows().catch(() => undefined),
    sources.atlas().catch(() => [] as AtlasEntry[]),
  ]);
  if (history.status === "missing") return { status: "noHistory" };
  if (history.status === "unreadable") return { status: "historyUnreadable", message: history.message };
  // One day of records cannot say what grew in it: every bucket read "Nothing grew", even after 10 GB between two Scans
  // that day (review 12-03 C-F15).
  if (history.history.days.length < 2) return { status: "noHistory" };
  const rows = saved ?? (await sources.fileRows().catch(() => undefined));
  if (!rows) return { status: "noScan" };
  const { model, index } = growthModel({
    history: history.history,
    rows,
    atlas,
    home: sources.home,
    rowsFrom: saved ? "mint" : "file",
    windowDays: options.windowDays,
  });
  return { status: "ok", model, index };
}

/** What the first row says when the buckets cannot be drawn, over the view by app (drafts for Yukun). */
export function growthNotice(load: Exclude<GrowthLoad, { status: "ok" }>): { title: string; description: string } {
  switch (load.status) {
    case "noHistory":
      return {
        title: "See what grew in each bucket",
        description: "Scan in Free Disk today and again in a few days. Below: what grew, by app.",
      };
    case "noScan":
      return {
        title: "Sort what grew into buckets",
        description:
          "Scan once in Free Disk to see what grew in Safe to clean, Yours and Keep. Below: what grew, by app.",
      };
    case "historyUnreadable":
      return {
        title: "What grew in each bucket could not be read",
        // The reason (`load.message`) is for us, not the person (Yukun, 2026-12-03, G17).
        description: "Try again in a moment. Below: what grew, by app.",
      };
  }
}
