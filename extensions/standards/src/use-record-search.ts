import { useCachedPromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { loadFailed } from "./errors";
import { standards } from "./lib";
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
        const found = await standards().search.global({ q, limit: 20, ...(name ? { objects: name } : {}) });
        return (found as unknown as { results: RecordHit[] }).results;
      }
      if (!name) return [];
      const page = await standards().records.listGet({ objectName: name, limit: "30" });
      return page.data.map((r) => ({ recordId: r.id, label: r.label, objectName: name, objectLabel: "" }));
    },
    [query, objectName ?? ""],
    { keepPreviousData: true, onError: loadFailed },
  );
}
