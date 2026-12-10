import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { tool } from "./droppy";
import { showDroppyFailure } from "./feedback";

type Args = Record<string, unknown>;

/**
 * Calls a Droppy tool and keeps its last answer, so a command opens with what
 * it showed last time and refreshes underneath. Failures become a toast that
 * names the fix (turn a permission on, allow Raycast, and so on).
 */
export function useDroppyTool<T>(
  name: string,
  args: Args = {},
  options: { execute?: boolean; refreshMs?: number; keepPreviousData?: boolean; quiet?: boolean } = {},
) {
  const result = useCachedPromise((toolName: string, toolArgs: Args) => tool<T>(toolName, toolArgs), [name, args], {
    execute: options.execute ?? true,
    keepPreviousData: options.keepPreviousData ?? true,
    onError: (error) => {
      if (!options.quiet) showDroppyFailure(error);
    },
  });
  useLiveRefresh(result.revalidate, options.refreshMs, options.execute ?? true);
  return result;
}

/** Re-runs `revalidate` every `intervalMs` while the view is open. */
export function useLiveRefresh(revalidate: () => void, intervalMs?: number, enabled = true) {
  useEffect(() => {
    if (!intervalMs || !enabled) return;
    const timer = setInterval(revalidate, intervalMs);
    return () => clearInterval(timer);
  }, [revalidate, intervalMs, enabled]);
}
