import { usePromise } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { resolvePlace } from "./location";
import { getPrefs } from "./preferences";
import { moment } from "./prayers";

/**
 * The place, preferences and current prayer moment, re-rendered while the card is visible:
 * every 30 seconds, and right when the next prayer arrives.
 */
export function usePrayers() {
  const prefs = useMemo(getPrefs, []);
  const { data: place, isLoading, error } = usePromise(resolvePlace, [prefs.city]);
  const [now, setNow] = useState(() => new Date());

  const current = useMemo(() => (place ? moment(place, now, prefs) : undefined), [place, now, prefs]);

  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    if (!current) return;
    const wait = current.next.time.getTime() - Date.now() + 500;
    const atNext = setTimeout(() => setNow(new Date()), Math.max(wait, 0));
    return () => clearTimeout(atNext);
  }, [current?.next.id]);

  return {
    prefs,
    place,
    now,
    current,
    isLoading: isLoading && !place,
    error: place ? undefined : error,
  };
}
