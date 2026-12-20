import { LocalStorage } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { z } from "zod";
import type { UpdateWatchlists, Watchlists } from "./watchlistStore";
import { readWatchlists } from "./watchlistStore";

const storageKey = "watchlists.v1";

class InvalidWatchlists extends Error {}
async function load() {
  const value = await LocalStorage.getItem(storageKey);
  try {
    return readWatchlists(z.string().optional().parse(value));
  } catch {
    throw new InvalidWatchlists("Invalid watchlists");
  }
}

export function useWatchlists() {
  // The views render the error themselves, so skip the default toast.
  const { data, error, revalidate } = usePromise(load, [], {
    onError: () => undefined,
  });
  // A command can save a list while the widget is still in its five-second grace period.
  useEffect(() => {
    const timer = setInterval(revalidate, 2000);
    return () => clearInterval(timer);
  }, [revalidate]);
  async function write(lists: Watchlists) {
    await LocalStorage.setItem(storageKey, JSON.stringify(lists));
    await revalidate();
    return lists;
  }
  return {
    corrupt: error instanceof InvalidWatchlists,
    error,
    lists: data,
    reset: () => write(readWatchlists(undefined)),
    retry: revalidate,
    save: async (update: UpdateWatchlists) => write(update(await load())),
  };
}
