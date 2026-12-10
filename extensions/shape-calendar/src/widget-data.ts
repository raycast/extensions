import { useCallback, useEffect, useRef, useState } from "react";
import { hasAccessToken } from "./api/oauth";
import { toLocalDateString } from "./utils";
import { widgetCache } from "./widget-store";

type State<T> = {
  date: string;
  value?: T;
  signedOut: boolean;
  isLoading: boolean;
  error?: unknown;
};

export function useWidgetData<T>(
  key: string,
  load: (date: string) => Promise<T>,
  refreshMs: number,
) {
  const [date, setDate] = useState(() => toLocalDateString(new Date()));
  const [state, setState] = useState<State<T>>({
    date,
    signedOut: false,
    isLoading: true,
  });
  const loader = useRef(load);
  loader.current = load;
  const refresh = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let disposed = false;
    let running = false;
    let authenticated = false;
    let revision: string | undefined;
    const update = (patch: Partial<State<T>>) => {
      if (!disposed)
        setState((previous) => ({
          ...(previous.date === date
            ? previous
            : { date, signedOut: false, isLoading: true }),
          ...patch,
        }));
    };
    const adoptSharedValue = () => {
      if (!authenticated || disposed) return;
      const saved = widgetCache.peek<T>(key, date);
      if (saved?.value !== undefined && saved.revision !== revision) {
        revision = saved.revision;
        update({ value: saved.value, error: undefined, signedOut: false });
      }
    };
    const run = async (force = false) => {
      if (disposed || running) return;
      running = true;
      update({ isLoading: true });
      try {
        authenticated = await hasAccessToken();
        if (!authenticated) {
          update({ value: undefined, signedOut: true, error: undefined });
          return;
        }
        adoptSharedValue();
        const value = await widgetCache.get({
          key,
          date,
          ttlMs: refreshMs,
          force,
          load: () => loader.current(date),
        });
        const latest = widgetCache.peek<T>(key, date);
        revision = latest?.revision;
        update({
          value: latest?.value ?? value,
          signedOut: false,
          error: undefined,
        });
      } catch (error) {
        authenticated = await hasAccessToken();
        if (!authenticated)
          update({ value: undefined, signedOut: true, error: undefined });
        else update({ error });
      } finally {
        running = false;
        update({ isLoading: false });
      }
    };
    refresh.current = () => run(true);
    void run();
    const networkTimer = setInterval(() => void run(), refreshMs);
    // Foreground commands and sibling widgets publish through the disk store.
    // Observe those updates without making another API request.
    const sharedTimer = setInterval(() => {
      const currentDate = toLocalDateString(new Date());
      setDate(currentDate);
      if (currentDate === date) adoptSharedValue();
    }, 1_000);
    return () => {
      disposed = true;
      clearInterval(networkTimer);
      clearInterval(sharedTimer);
    };
  }, [key, date, refreshMs]);

  const revalidate = useCallback(() => refresh.current(), []);
  return {
    ...state,
    value: state.date === date ? state.value : undefined,
    isLoading: state.isLoading || state.date !== date,
    revalidate,
  };
}
