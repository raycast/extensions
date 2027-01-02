import { useCachedState, useFrecencySorting } from "@raycast/utils";
import { useCallback, useMemo } from "react";
import { SearchResult } from "../types";
import { uniqueKaomoji } from "../utils/search";

const byName = new Map(uniqueKaomoji.map((kaomoji) => [kaomoji.name, kaomoji]));

export function useKaomojiUsage() {
  // useFrecencySorting does not expose which items were used; the old recents list seeds the names.
  const [legacyRecents] = useCachedState<SearchResult[]>("recentKaomoji", []);
  const seed = useMemo(() => legacyRecents.map((kaomoji) => kaomoji.name), [legacyRecents]);
  const [used, setUsed] = useCachedState<string[]>("usedKaomoji", seed);

  const {
    data: sorted,
    visitItem,
    resetRanking: resetFrecency,
  } = useFrecencySorting(uniqueKaomoji, { namespace: "kaomoji", key: (kaomoji) => kaomoji.name });

  // The hook sorts in place and returns the same array, so memoize on the resulting order instead.
  const usedNames = new Set(used);
  const order = JSON.stringify(sorted.filter((kaomoji) => usedNames.has(kaomoji.name)).map((kaomoji) => kaomoji.name));
  const frequentlyUsed = useMemo(
    () => (JSON.parse(order) as string[]).flatMap((name) => byName.get(name) ?? []),
    [order],
  );
  const ranks = useMemo(
    () => new Map(frequentlyUsed.map((kaomoji, i) => [kaomoji.name, frequentlyUsed.length - i])),
    [frequentlyUsed],
  );

  const addKaomoji = useCallback(
    (kaomoji: SearchResult) => {
      visitItem(kaomoji);
      setUsed((prev) => (prev.includes(kaomoji.name) ? prev : [...prev, kaomoji.name]));
    },
    [visitItem],
  );

  const resetRanking = useCallback(
    (kaomoji: SearchResult) => {
      resetFrecency(kaomoji);
      setUsed((prev) => prev.filter((name) => name !== kaomoji.name));
    },
    [resetFrecency],
  );

  const rank = useCallback((kaomoji: SearchResult) => ranks.get(kaomoji.name) ?? 0, [ranks]);

  return {
    frequentlyUsed,
    addKaomoji,
    resetRanking,
    rank,
  };
}
