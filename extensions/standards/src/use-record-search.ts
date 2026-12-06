import { useCachedPromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { api } from "./lib";
import { RecordHit } from "./record-item";

/** Waits for a pause in typing: the search route allows 30 calls a minute. */
function useDebounced(value: string, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function useRecordSearch(text: string, objectName?: string) {
  const query = useDebounced(text.trim());
  return useCachedPromise(
    async (q: string, name: string): Promise<RecordHit[]> => {
      if (q) {
        const filter = name ? `&objects=${encodeURIComponent(name)}` : "";
        return (await api<{ results: RecordHit[] }>(`/search?q=${encodeURIComponent(q)}&limit=20${filter}`)).results;
      }
      if (!name) return [];
      const page = await api<{ data: { id: string; label: string }[] }>(
        `/records/${encodeURIComponent(name)}?limit=30`,
      );
      return page.data.map((r) => ({ recordId: r.id, label: r.label, objectName: name, objectLabel: "" }));
    },
    [query, objectName ?? ""],
    { keepPreviousData: true },
  );
}
