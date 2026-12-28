import { LocalStorage, Cache } from "@raycast/api";
import { useEffect, useState } from "react";
import type { Feed } from "./matching";
import { channels } from "./stories";

// Keep older installations’ local data intact. Only the server supplies personal tracks.
export type Library = {
  feeds: Feed[];
  pin?: string;
  slots?: string[];
  width?: number;
  pending?: Record<string, string>;
};
export const defaultSlots = ["pain", "switching", "repos", "launches"];
export function positions(state: Library | undefined, ids?: string[]) {
  const slots = [...(state?.slots ?? defaultSlots)];
  if (!ids) return slots;
  if (!state?.slots && state?.pin && ids.includes(state.pin))
    slots[0] = state.pin;
  for (const [index, id] of Object.entries(state?.pending ?? {})) {
    if (ids.includes(id)) slots[Number(index)] = id;
  }
  // A successful sync can remove a track. Restore only that column and avoid duplicates.
  for (const [index, id] of slots.entries()) {
    if (Object.hasOwn(channels, id) || ids.includes(id)) continue;
    slots[index] =
      [defaultSlots[index], ...Object.keys(channels)].find(
        (key) => !slots.includes(key),
      ) ?? id;
  }
  return slots;
}
const key = "library-v1";
const changes = new Cache({ namespace: "opportunity-radar" });

export async function readLibrary(): Promise<Library> {
  const json = await LocalStorage.getItem<string>(key);
  return json ? JSON.parse(json) : { feeds: [] };
}
async function update(change: (state: Library) => Library) {
  const state = change(await readLibrary());
  await LocalStorage.setItem(key, JSON.stringify(state));
  changes.set(key, String(Date.now()));
}
export function configure(slots: string[], width: number) {
  return update((state) => ({ feeds: state.feeds, slots, width }));
}
// Only update the local layout once the server has created the track.
export function placeTrack(id: string, position: number, ids: string[]) {
  return update((state) => {
    const slots = positions(state, ids);
    slots[position] = id;
    return { feeds: state.feeds, width: state.width, slots };
  });
}
export function useLibrary(widget = false) {
  const [library, setLibrary] = useState<Library>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let current = true;
    let last: string | undefined;
    const read = async () => {
      try {
        const next = await readLibrary();
        const json = JSON.stringify(next);
        if (current) {
          setError(false);
          if (json !== last) {
            last = json;
            setLibrary(next);
          }
        }
      } catch {
        if (current) setError(true);
      }
    };
    void read();
    const unsubscribe = changes.subscribe(() => void read());
    // A command can finish while a widget is still in Raycast's warm worker.
    const timer = widget ? setInterval(read, 2000) : undefined;
    return () => {
      current = false;
      unsubscribe();
      clearInterval(timer);
    };
  }, [widget]);
  return { library, error };
}
