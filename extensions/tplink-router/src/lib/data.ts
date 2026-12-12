import { Cache } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { routerAddress } from "./session";

// Shared by all commands, so data one page loaded ahead of time is there when another page opens.
const cache = new Cache({ namespace: "page-data" });

interface Entry<T> {
  at: number;
  value: T;
}

// Saved pages belong to one router; changing the Router Address must not show the old router's data.
const scoped = (key: string) => `${routerAddress()}|${key}`;

function read<T>(key: string): Entry<T> | undefined {
  try {
    const raw = cache.get(scoped(key));
    return raw ? (JSON.parse(raw) as Entry<T>) : undefined;
  } catch {
    return undefined;
  }
}

// Cache is plain files, so passwords are left out of saved pages; they come back with the next fresh load.
const SECRET_KEY = /(psk_key|password|passwd|pwd|wpa_key|wep_key\d*|^key)$/i;

function write<T>(key: string, value: T) {
  cache.set(
    scoped(key),
    JSON.stringify({ at: Date.now(), value }, (field, data) => (SECRET_KEY.test(field) ? undefined : data)),
  );
}

export interface Page<T> {
  key: string;
  load: () => Promise<T>;
}

/**
 * Shows the last saved data at once and refreshes it from the router in the background.
 * `silent` turns off the failure toast, for the menu bar, which has no toasts.
 */
export function useRouterData<T>(page: Page<T>, options: { silent?: boolean; onData?: (data: T) => void } = {}) {
  const [saved] = useState(() => read<T>(page.key)?.value);
  const result = usePromise(
    async () => {
      const value = await page.load();
      write(page.key, value);
      options.onData?.(value);
      return value;
    },
    [],
    options.silent ? { onError: () => undefined } : undefined,
  );
  return {
    data: result.data ?? saved,
    isLoading: result.isLoading,
    error: result.error,
    revalidate: result.revalidate,
  };
}

const PREFETCH_MAX_AGE = 3 * 60 * 1000;
let prefetching = false;

/**
 * Loads other pages in the background, one at a time, so they open with fresh data.
 * Pages loaded in the last few minutes are skipped.
 */
export async function prefetch(pages: Page<unknown>[]) {
  if (prefetching) return;
  prefetching = true;
  try {
    for (const page of pages) {
      const entry = read(page.key);
      if (entry && Date.now() - entry.at < PREFETCH_MAX_AGE) continue;
      try {
        write(page.key, await page.load());
      } catch {
        // The page shows its own error when opened.
      }
    }
  } finally {
    prefetching = false;
  }
}
