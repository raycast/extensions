import { useEffect, useRef, useState } from "react";
import type { Family } from "../types/catalog";
import { generatePreview, type PreviewState, scanPreviews } from "../utils/preview";

const CONCURRENCY = 6;
/** Tiles near the top of what the user is looking at appear quickly. */
const VISIBLE_FLUSH_MS = 250;
/** The rest of the catalog fills in rarely: each flush re-renders every tile and its actions. */
const BACKGROUND_FLUSH_MS = 2000;
const VISIBLE_TILES = 48;

/**
 * Draws missing previews in the background, in the order the user is looking at them: `order` first,
 * then the rest of the catalog. Results are flushed in batches so ~2,000 completions don't mean ~2,000 renders.
 */
export function usePreviews(families: Family[], order: Family[]) {
  const [states, setStates] = useState<Map<string, PreviewState>>(() => scanPreviews(families));
  const orderRef = useRef(order);
  orderRef.current = order;

  useEffect(() => {
    if (families.length === 0) return;
    const controller = new AbortController();
    const known = scanPreviews(families);
    setStates(new Map(known));

    const claimed = new Set(known.keys());
    const pending = new Map<string, PreviewState>();
    let flushTimer: NodeJS.Timeout | undefined;
    let flushDue = Infinity;
    const flush = () => {
      flushTimer = undefined;
      flushDue = Infinity;
      if (controller.signal.aborted || pending.size === 0) return;
      const batch = new Map(pending);
      pending.clear();
      setStates((prev) => new Map([...prev, ...batch]));
    };

    /** Brings the next flush forward when it is due later than `ms` from now; never pushes it back. */
    const scheduleFlush = (ms: number) => {
      const due = performance.now() + ms;
      if (due >= flushDue) return;
      if (flushTimer) clearTimeout(flushTimer);
      flushDue = due;
      flushTimer = setTimeout(flush, ms);
    };

    const next = (): { family: Family; visible: boolean } | undefined => {
      const order = orderRef.current;
      const i = order.findIndex((f) => !claimed.has(f.family));
      if (i >= 0) return { family: order[i], visible: i < VISIBLE_TILES };
      const rest = families.find((f) => !claimed.has(f.family));
      return rest && { family: rest, visible: false };
    };

    const worker = async () => {
      for (let item = next(); item && !controller.signal.aborted; item = next()) {
        const { family, visible } = item;
        claimed.add(family.family);
        try {
          pending.set(family.family, await generatePreview(family, controller.signal));
        } catch {
          if (controller.signal.aborted) return;
          pending.set(family.family, "failed");
        }
        scheduleFlush(visible ? VISIBLE_FLUSH_MS : BACKGROUND_FLUSH_MS);
      }
      flush();
    };

    for (let i = 0; i < CONCURRENCY; i++) worker();
    return () => {
      controller.abort();
      if (flushTimer) clearTimeout(flushTimer);
    };
  }, [families]);

  const done = families.reduce((n, f) => n + (states.has(f.family) ? 1 : 0), 0);
  return { states, done, total: families.length };
}
