import { useEffect, useRef, useState } from "react";
import { lastScanStamp, pageStamp } from "./mint-saved";

/** How often an open command looks at Mint's two files (a `stat` each, no process). */
export const WATCH_MS = 3_000;
/** Mint writes the file a moment after it answers a Scan or a clean Raycast asked for: that write is Raycast's own. */
export const SETTLE_MS = 8_000;

/** After a Scan Mint draws its Disk page (3 s, more on a slow Mac): both are told together, or the Scan alone after this. */
export const PAGE_WAIT_MS = 9_000;

/** What Mint has written: its last Scan (`last-scan.json`), and the Disk page's figures drawn from it. */
export type Marks = { scan: string | undefined; page: string | undefined };
export type Watch = { seen: Marks; ownUntil: number; since?: number };
export type Change = { own: boolean; scan: boolean };

/**
 * One look at the two files: whether Mint wrote them since the last one, and whether that was Raycast's own doing
 * (`own`: a run or a Scan of this command is under way, or ended within `SETTLE_MS`). Told once per write; a write seen
 * while the command is busy is told when it no longer is. `scan` is false when only the Disk page's figures changed.
 */
export function watchStep(
  watch: Watch,
  look: Marks & { busy: boolean; now: number },
): { watch: Watch; changed?: Change } {
  if (look.busy) return { watch: { ...watch, since: undefined, ownUntil: look.now + SETTLE_MS } };
  if (look.now < watch.ownUntil) return { watch };
  const own = watch.ownUntil > 0;
  const seen = { scan: look.scan ?? watch.seen.scan, page: look.page ?? watch.seen.page };
  const scan = seen.scan !== watch.seen.scan;
  const page = seen.page !== watch.seen.page;
  const since = watch.since ?? look.now;
  if (scan && !page && !own && look.now - since < PAGE_WAIT_MS) return { watch: { ...watch, since } };
  return { watch: { seen, ownUntil: 0 }, ...(scan || page ? { changed: { own, scan } } : {}) };
}

const marks = (): Marks => ({ scan: lastScanStamp(), page: pageStamp() });

/**
 * Follows what Mint does while a command stays open (Yukun, 2026-12-22: "各种状态的更新"): a Scan or a clean in the app,
 * its hourly look, Auto Care. Before, an open Free Disk or Mac Status showed what it read when it opened until it was
 * closed. `changed` runs with the render's own values, never while `busy`.
 */
export function useMintChanges(busy: boolean, changed: (change: Change) => void): void {
  const [first] = useState<Watch>(() => ({ seen: marks(), ownUntil: 0 }));
  const watch = useRef(first);
  const latest = useRef({ busy, changed });
  latest.current = { busy, changed };
  useEffect(() => {
    const timer = setInterval(() => {
      const step = watchStep(watch.current, { ...marks(), busy: latest.current.busy, now: Date.now() });
      watch.current = step.watch;
      if (step.changed) latest.current.changed(step.changed);
    }, WATCH_MS);
    return () => clearInterval(timer);
  }, []);
}
