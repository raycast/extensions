import { useCachedState } from "@raycast/utils";
import { useCallback, useMemo } from "react";
import { KaomojiUsage, SearchResult } from "../types";

const WEEK = 7 * 24 * 60 * 60 * 1000;

// Use count, halved for every week since last use, so old favorites fade out.
const frecency = (usage: KaomojiUsage) => usage.count * 0.5 ** ((Date.now() - usage.lastUsed) / WEEK);

export function useKaomojiUsage() {
  // The recents list from before use counts existed seeds the ranking.
  const [legacyRecents] = useCachedState<SearchResult[]>("recentKaomoji", []);
  const seed = useMemo(() => {
    const now = Date.now();
    return Object.fromEntries(
      legacyRecents.map((kaomoji, i) => [kaomoji.name, { ...kaomoji, count: 1, lastUsed: now - i * 1000 }]),
    );
  }, [legacyRecents]);
  const [usage, setUsage] = useCachedState<Record<string, KaomojiUsage>>("kaomojiUsage", seed);

  const addKaomoji = useCallback(({ id, name, description, category }: SearchResult) => {
    setUsage((prev) => ({
      ...prev,
      [name]: { id, name, description, category, count: (prev[name]?.count ?? 0) + 1, lastUsed: Date.now() },
    }));
  }, []);

  const resetRanking = useCallback((kaomoji: SearchResult) => {
    setUsage((prev) => Object.fromEntries(Object.entries(prev).filter(([name]) => name !== kaomoji.name)));
  }, []);

  const rank = useCallback(
    (kaomoji: SearchResult) => (usage[kaomoji.name] ? frecency(usage[kaomoji.name]) : 0),
    [usage],
  );

  const frequentlyUsed = useMemo(() => Object.values(usage).sort((a, b) => frecency(b) - frecency(a)), [usage]);

  return {
    frequentlyUsed,
    addKaomoji,
    resetRanking,
    rank,
  };
}
