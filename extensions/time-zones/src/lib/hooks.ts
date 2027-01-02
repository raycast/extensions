import { getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";

import { loadClockSettings } from "./clock-settings";

const MINUTE_MS = 60 * 1000;

export function useCurrentMinute() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timeout = setTimeout(() => setNow(new Date()), MINUTE_MS - (now.getTime() % MINUTE_MS));
    return () => clearTimeout(timeout);
  }, [now]);
  return now;
}

export function useClockSettings() {
  const { timeFormat } = getPreferenceValues<ExtensionPreferences>();
  return usePromise(loadClockSettings, [timeFormat]);
}
