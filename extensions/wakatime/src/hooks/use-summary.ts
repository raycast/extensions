import { useCallback } from "react";

import { ranges } from "../utils/insights";
import { useBase } from "./base";
import { getSummary, KNOWN_RANGES } from "../utils";

export function useSummary(isPro: boolean) {
  const result = useBase({
    handler: useCallback(async () => {
      const summaries = ranges
        .filter((key) => isPro || KNOWN_RANGES[key])
        .map(async (key) => [key, await getSummary(key)] as const);

      const data = await Promise.all(summaries);
      return { result: data, ok: true };
    }, [isPro]),
    toasts: {
      error: (err) => ({
        title: "Failed fetching summary",
        message: err.message,
      }),
    },
  });

  return result;
}
