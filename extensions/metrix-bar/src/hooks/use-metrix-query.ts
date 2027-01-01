import { usePromise } from "@raycast/utils";
import { useRef } from "react";

import type { ConnectionPreferences } from "../lib/metrix";

export function useMetrixQuery<T, Args extends unknown[]>(
  fetcher: (preferences: ConnectionPreferences, ...args: [...Args, AbortSignal | undefined]) => Promise<T>,
  preferences: ConnectionPreferences,
  args: Args,
  options?: { execute?: boolean },
) {
  const abortable = useRef<AbortController | null>(null);
  return usePromise(
    (apiUrl: string, apiToken: string, rest: Args) => fetcher({ apiUrl, apiToken }, ...rest, abortable.current?.signal),
    [preferences.apiUrl, preferences.apiToken, args],
    {
      abortable,
      execute: options?.execute,
      onError: () => undefined,
    },
  );
}
