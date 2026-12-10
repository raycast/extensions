import { getPreferenceValues } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { getUsage, type Options, type Usage } from "./codex.ts";

export function useUsage(includeRecentChats = false) {
  const { codexPath, codexHome } = getPreferenceValues<Options>();
  const [data, setData] = useState<Usage>();
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((key) => key + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    getUsage({ codexPath, codexHome }, controller.signal, includeRecentChats)
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setData(undefined);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [codexPath, codexHome, includeRecentChats, revision]);

  return { data, loading, refresh };
}
