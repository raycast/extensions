import { useRef } from "react";
import { useCachedPromise } from "@raycast/utils";
import { getConfig, getConfigKey } from "./config";
import { getSystemState } from "@oscartbeaumont/airtouch";

/**
 * Fetch the latest console state, cached per configured host:port across
 * commands. The hook still refreshes from the console on every launch.
 */
export function useAirTouchState() {
  const abortable = useRef<AbortController | undefined>(undefined);
  const configKey = getConfigKey();
  return useCachedPromise(
    async (configKey: string) => {
      void configKey;
      const config = getConfig();
      return await getSystemState(() => config, abortable.current?.signal);
    },
    [configKey],
    {
      abortable,
      onError: () => {
        // Views show the error in place with retry and preferences actions.
      },
    },
  );
}
