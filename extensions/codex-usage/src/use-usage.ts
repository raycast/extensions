import { getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { getUsage } from "./codex.ts";

export function useUsage(includeRecentChats = false) {
  const { codexPath, codexHome } = getPreferenceValues<Preferences>();
  const abortable = useRef<AbortController>(null);
  const { data, error, isLoading, revalidate } = usePromise(
    (options: Preferences, withRecentChats: boolean) => getUsage(options, abortable.current?.signal, withRecentChats),
    [{ codexPath, codexHome }, includeRecentChats],
    {
      abortable,
      // The widget and dashboard show unavailable data inline.
      onError: () => undefined,
    },
  );
  return { data: error ? undefined : data, loading: isLoading, refresh: revalidate };
}
