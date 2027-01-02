import { useCallback, useEffect, useRef, useState } from "react";
import { setTimeout as delay } from "node:timers/promises";
import type { Cli } from "../cli/client";
import type { Plan, Scan } from "../cli/documents";

// Long enough that holding an arrow key does not start a scan of every volume it passes.
const SETTLE_MS = 150;

export interface SourceDetails {
  scan?: Scan;
  plan?: Plan;
  error?: unknown;
}

/** Scans and plans the selected source, and remembers the result until it is unplugged or `reset` is called. */
export function useSourceDetails(cli: Cli, selectedPath: string | null, mountedPaths: string[]) {
  const [details, setDetails] = useState<ReadonlyMap<string, SourceDetails>>(new Map());
  const [generation, setGeneration] = useState(0);
  const latest = useRef(details);

  const update = useCallback((change: (current: Map<string, SourceDetails>) => void) => {
    const next = new Map(latest.current);
    change(next);
    latest.current = next;
    setDetails(next);
  }, []);

  const mounted = mountedPaths.join("\0");
  useEffect(() => {
    const paths = new Set(mounted.split("\0"));
    if ([...latest.current.keys()].every((path) => paths.has(path))) return;
    update((current) => {
      for (const path of current.keys()) if (!paths.has(path)) current.delete(path);
    });
  }, [mounted, update]);

  useEffect(() => {
    if (selectedPath === null || latest.current.get(selectedPath)?.plan) return;
    const path = selectedPath;
    const controller = new AbortController();
    const { signal } = controller;

    async function load() {
      try {
        await delay(SETTLE_MS, undefined, { signal });
        const scan = latest.current.get(path)?.scan ?? (await cli.scan(path, signal));
        signal.throwIfAborted();
        update((current) => current.set(path, { scan }));
        const plan = await cli.plan(path, {}, signal);
        signal.throwIfAborted();
        update((current) => current.set(path, { scan, plan }));
      } catch (error) {
        if (!signal.aborted) update((current) => current.set(path, { ...current.get(path), error }));
      }
    }

    void load();
    return () => controller.abort();
  }, [cli, selectedPath, generation, update]);

  const reset = useCallback(() => {
    update((current) => current.clear());
    setGeneration((current) => current + 1);
  }, [update]);

  return { details, reset };
}
