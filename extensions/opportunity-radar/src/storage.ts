import { LocalStorage, Cache } from "@raycast/api";
import { useEffect, useState } from "react";
import { Feed } from "./matching";

type Library = { feeds: Feed[]; pin?: string };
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
export function saveAndPin(feed: Feed) {
  return update(({ feeds }) => ({
    feeds: [feed, ...feeds.filter((f) => f.id !== feed.id)],
    pin: feed.id,
  }));
}
export function pinFeed(id?: string) {
  return update((state) => ({ ...state, pin: id }));
}
export function deleteFeed(id: string) {
  return update(({ feeds, pin }) => ({
    feeds: feeds.filter((f) => f.id !== id),
    pin: pin === id ? undefined : pin,
  }));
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
