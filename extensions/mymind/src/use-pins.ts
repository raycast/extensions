import { useCachedPromise } from "@raycast/utils";
import { useMemo, useSyncExternalStore } from "react";
import { getCurrentAccessKeyScope, listPins, loadPinnedObjects, pinRevisionCache } from "./api";

function subscribe(listener: () => void) {
  return pinRevisionCache.subscribe(listener);
}

// Ordinary results only need membership. Fetch the cards once for the command and menu.
async function readPins(scope: string, revision: string | undefined, includeObjects: boolean) {
  const pins = await listPins();
  const objects = includeObjects ? await loadPinnedObjects(pins) : [];
  return { scope, revision, ids: pins.map((pin) => pin.objectId), objects };
}

export function usePinnedObjects(includeObjects = true) {
  const scope = getCurrentAccessKeyScope();
  const revision = useSyncExternalStore(subscribe, () => pinRevisionCache.get(scope));
  const { data, isLoading, error, revalidate } = useCachedPromise(readPins, [scope, revision, includeObjects], {
    // Surface errors in Top of Mind without interrupting unrelated searches.
    onError: () => undefined,
  });
  const current = data?.scope === scope && data.revision === revision ? data : undefined;
  const ids = useMemo(
    () => (current && !error && !isLoading ? new Set(current.ids) : undefined),
    [current, error, isLoading],
  );
  return {
    scope,
    ids,
    objects: error ? [] : (current?.objects ?? []),
    isLoading,
    error,
    refresh: async () => {
      await revalidate();
    },
  };
}
