import { useEffect } from "react";
import { useCachedPromise } from "@raycast/utils";
import { getLocalUsage } from "../utils/local-report";
import { preferences } from "../preferences";

const loadBlocks = async () => ({ blocks: (await getLocalUsage()).blocks });

export const useCCUsageBlocksCli = () => {
  const result = useCachedPromise(loadBlocks, [], {
    keepPreviousData: true,
    failureToastOptions: { title: "Failed to read usage blocks" },
  });

  const intervalMs = parseInt(preferences.usageLimitsRefreshInterval || "60", 10) * 1000;
  useEffect(() => {
    const id = setInterval(() => result.revalidate(), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, result.revalidate]);

  return result;
};
