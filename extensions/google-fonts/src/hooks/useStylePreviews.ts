import { useEffect, useState } from "react";
import type { Family, StyleKey } from "../types/catalog";
import { generatePreview, type PreviewState, scanStylePreviews } from "../utils/preview";

const CONCURRENCY = 4;

/** Draws one family's name in each of its styles, for the style picker. A family has at most ~20 styles. */
export function useStylePreviews(family: Family) {
  const [states, setStates] = useState<Map<StyleKey, PreviewState>>(() => scanStylePreviews(family));

  useEffect(() => {
    const controller = new AbortController();
    const known = scanStylePreviews(family);
    setStates(known);
    const queue = family.styles.filter((s) => !known.has(s));

    const worker = async () => {
      for (let style = queue.shift(); style && !controller.signal.aborted; style = queue.shift()) {
        let state: PreviewState;
        try {
          state = await generatePreview(family, controller.signal, style);
        } catch {
          if (controller.signal.aborted) return;
          state = "failed";
        }
        setStates((prev) => new Map(prev).set(style as StyleKey, state));
      }
    };

    for (let i = 0; i < CONCURRENCY; i++) worker();
    return () => controller.abort();
  }, [family.family, family.lastModified]);

  const done = family.styles.reduce((n, s) => n + (states.has(s) ? 1 : 0), 0);
  return { states, done, total: family.styles.length };
}
