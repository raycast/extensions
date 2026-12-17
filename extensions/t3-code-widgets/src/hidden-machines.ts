import { LocalStorage } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";

// IDs of machines hidden from a widget, shared by every card of it and the overview.
// "environments" hides machine rows; "threads" hides a machine's threads from Thread Updates.
export type HiddenList = "environments" | "threads";

const keys: Record<HiddenList, string> = { environments: "hidden-machines", threads: "hidden-thread-machines" };

async function load(key: string) {
  try {
    const stored = JSON.parse((await LocalStorage.getItem<string>(key)) ?? "[]");
    return new Set<string>(Array.isArray(stored) ? stored.filter((id) => typeof id === "string") : []);
  } catch {
    return new Set<string>();
  }
}

export async function saveHidden(list: HiddenList, ids: Iterable<string>) {
  await LocalStorage.setItem(keys[list], JSON.stringify([...new Set(ids)]));
}

// Undefined until the first read. Reads again whenever `refresh` changes, so a widget
// picks up changes made in the overview on its next data update.
export function useHiddenMachines(list: HiddenList, refresh?: unknown) {
  const key = keys[list];
  const [hidden, setHidden] = useState<Set<string>>();
  useEffect(() => {
    let stopped = false;
    void load(key).then((next) => {
      if (stopped) return;
      setHidden((current) =>
        current && current.size === next.size && [...next].every((id) => current.has(id)) ? current : next,
      );
    });
    return () => {
      stopped = true;
    };
  }, [key, refresh]);
  const toggle = useCallback(
    async (id: string) => {
      const next = await load(key);
      if (!next.delete(id)) next.add(id);
      await LocalStorage.setItem(key, JSON.stringify([...next]));
      setHidden(next);
      return next.has(id);
    },
    [key],
  );
  return { hidden, toggle };
}
