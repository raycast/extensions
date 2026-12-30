import { useCachedPromise } from "@raycast/utils";
import { loadModelRows } from "../lib/loaders";
import type { ModelRow } from "../lib/models";

// `fabric -L` asks every configured vendor and takes about a second (0.95 s measured, fabric 1.4.585),
// longer when a vendor is slow; every other list fabric gives takes 10-20 ms, so this is the one load
// worth caching. The cache is keyed by this function's source and its arguments, so the Fabric Path
// is an argument, never a closure: a changed path starts its own cache instead of showing the old one.
// A failed load rejects instead of resolving [], so a good cached list is never replaced by an empty one.

/**
 * fabric's model rows: the last list at once, then fabric's fresh answer. Undefined until there is
 * a list or a failure; a failure with nothing cached is [] (the pickers fall back to fabric's default).
 * `execute: false` defers asking fabric but still hands over a cached list.
 */
export function useModelRows(fabricPath: string, execute = true): { rows?: ModelRow[] } {
  const { data, error } = useCachedPromise(loadModelRows, [fabricPath], { execute, onError: () => undefined });
  return { rows: data ?? (error ? [] : undefined) };
}
