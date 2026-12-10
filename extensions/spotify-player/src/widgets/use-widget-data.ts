import { Cache } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";

export class WidgetSetupRequired extends Error {}
const cache = new Cache({ namespace: "live-widgets" });

/** Keep the last complete result on screen while background requests refresh it. */
export function useWidgetData<T>(
  key: string,
  load: (signal: AbortSignal, onUpdate?: (value: T) => void) => Promise<T>,
  interval: number,
) {
  const [data, setData] = useState<T | undefined>(() => {
    try {
      const value = cache.get(key);
      return value ? (JSON.parse(value) as T) : undefined;
    } catch {
      return undefined;
    }
  });
  const [error, setError] = useState<Error>();
  // A disposable preview must wait for its first fresh request, even when cached data exists.
  const [pending, setPending] = useState(true);
  const loadRef = useRef(load);
  loadRef.current = load;
  const request = useRef<Promise<void> | null>(null);
  const controller = useRef<AbortController | undefined>(undefined);
  const refresh = useCallback(() => {
    if (request.current) return request.current;
    const next = new AbortController();
    controller.current = next;
    const task = (async () => {
      try {
        // Metadata can precede artwork. Keep the first preview loading until the request finishes.
        const publish = (result: T) => {
          if (next.signal.aborted) return;
          cache.set(key, JSON.stringify(result));
          setData(result);
          setError(undefined);
        };
        const result = await loadRef.current(next.signal, publish);
        publish(result);
      } catch (cause) {
        if (next.signal.aborted) return;
        const failure = cause instanceof Error ? cause : new Error(String(cause));
        setError(failure);
        if (failure instanceof WidgetSetupRequired) {
          cache.remove(key);
          setData(undefined);
        }
      } finally {
        if (!next.signal.aborted) setPending(false);
      }
    })();
    request.current = task;
    void task.finally(() => {
      if (request.current === task) request.current = null;
    });
    return task;
  }, [key]);
  // Playback actions must replace any poll started before the command was sent.
  const refreshFresh = useCallback(() => {
    controller.current?.abort();
    request.current = null;
    return refresh();
  }, [refresh]);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), interval);
    return () => {
      clearInterval(timer);
      controller.current?.abort();
      request.current = null;
    };
  }, [refresh, interval]);
  return { data, error, refresh: refreshFresh, isLoading: pending };
}
