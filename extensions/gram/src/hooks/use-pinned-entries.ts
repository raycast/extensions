import {
  entriesToPinnedMap,
  PINNED_ENTRIES_CACHE_KEY,
  PinnedEntries,
  PinnedEntry,
  pinnedMapToOrderedEntries,
  sanitizePinnedEntries,
} from "../lib/pinned-entries";
import { useCachedState } from "@raycast/utils";
import { Entry } from "../lib/entry";

export function usePinnedEntries() {
  const [entries, setEntries] = useCachedState<PinnedEntries>(PINNED_ENTRIES_CACHE_KEY, {});

  return {
    pinnedEntries: sanitizePinnedEntries(entries),
    pinEntry: (entry: Entry) => setEntries((s) => entriesToPinnedMap([entry, ...pinnedMapToOrderedEntries(s)])),
    unpinEntry: (entry: Pick<PinnedEntry, "uri">) =>
      setEntries((s) => entriesToPinnedMap(pinnedMapToOrderedEntries(s).filter((e) => e.uri !== entry.uri))),
    unpinAllEntries: () => setEntries({}),
    moveUp: (entry: PinnedEntry) =>
      setEntries((s) => {
        const arr = pinnedMapToOrderedEntries(s);
        arr.splice(entry.order - 1, 2, arr[entry.order], arr[entry.order - 1]);
        return entriesToPinnedMap(arr);
      }),
    moveDown: (entry: PinnedEntry) =>
      setEntries((s) => {
        const arr = pinnedMapToOrderedEntries(s);
        arr.splice(entry.order, 2, arr[entry.order + 1], arr[entry.order]);
        return entriesToPinnedMap(arr);
      }),
  };
}
