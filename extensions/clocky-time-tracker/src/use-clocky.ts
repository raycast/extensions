import { useCallback, useEffect, useRef, useState } from "react";
import { getAccount, getSessions, getTrackingSettings, getTrackingState, getWorkCalendar } from "./storage";

async function load() {
  const [sessions, calendar, account, settings, tracking] = await Promise.all([
    getSessions(),
    getWorkCalendar(),
    getAccount(),
    getTrackingSettings(),
    getTrackingState(),
  ]);
  return { sessions, calendar, account, settings, tracking, now: new Date() };
}

export function useClocky() {
  const [data, setData] = useState<Awaited<ReturnType<typeof load>>>();
  const [error, setError] = useState<string>();
  const revision = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++revision.current;
    try {
      const updated = await load();
      if (revision.current !== current) return;
      setData(updated);
      setError(undefined);
    } catch {
      if (revision.current === current) setError("Could not load Clocky data");
    }
  }, []);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => {
      revision.current++;
      clearInterval(timer);
    };
  }, [refresh]);
  return { data, refresh, error };
}

export function useNow() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
