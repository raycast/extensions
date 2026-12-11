import { useCallback, useEffect, useRef, useState } from "react";
import { getConnectionId } from "./api/oauth";
import { toLocalDateString } from "./utils";
import { getWidgetCache, loadForConnection } from "./widget-store";

type Connection = { id?: string; checked: boolean; error?: unknown };
type State<T> = {
  date: string;
  connection?: string;
  value?: T;
  isLoading: boolean;
  error?: unknown;
};

export function useWidgetData<T>(
  key: string,
  load: (date: string) => Promise<T>,
  refreshMs: number,
) {
  const [date, setDate] = useState(() => toLocalDateString(new Date()));
  const [connection, setConnection] = useState<Connection>({ checked: false });
  const [state, setState] = useState<State<T>>({ date, isLoading: true });
  const loader = useRef(load);
  loader.current = load;
  const refresh = useRef<() => Promise<void>>(async () => {});

  // Raycast can sign out or reconnect from another worker. Recheck the actual
  // credential while visible, including before adopting a sibling's snapshot.
  useEffect(() => {
    let disposed = false;
    let checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        const id = await getConnectionId();
        if (!disposed) {
          setConnection((previous) =>
            previous.checked && previous.id === id && !previous.error
              ? previous
              : { id, checked: true },
          );
          setDate(toLocalDateString(new Date()));
        }
      } catch (error) {
        if (!disposed) setConnection({ checked: true, error });
      } finally {
        checking = false;
      }
    };
    void check();
    const timer = setInterval(() => void check(), 1_000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const id = connection.id;
    if (!id) {
      refresh.current = async () => {
        try {
          setConnection({ id: await getConnectionId(), checked: true });
        } catch (error) {
          setConnection({ checked: true, error });
        }
      };
      return;
    }
    const cache = getWidgetCache(id);
    let disposed = false;
    let running = false;
    let observing = false;
    let revision: string | undefined;
    const update = (patch: Partial<State<T>>) => {
      if (!disposed)
        setState((previous) => ({
          ...(previous.date === date && previous.connection === id
            ? previous
            : { date, connection: id, isLoading: true }),
          ...patch,
        }));
    };
    const isCurrentConnection = async () => {
      const current = await getConnectionId();
      if (disposed) return false;
      if (current !== id) {
        setConnection({ id: current, checked: true });
        return false;
      }
      return true;
    };
    const adoptSharedValue = () => {
      const saved = cache.peek<T>(key, date);
      if (saved?.value !== undefined && saved.revision !== revision) {
        revision = saved.revision;
        update({ value: saved.value, error: undefined });
      }
    };
    const run = async (force = false) => {
      if (disposed || running) return;
      running = true;
      update({ isLoading: true });
      try {
        if (!(await isCurrentConnection())) return;
        adoptSharedValue();
        const value = await cache.get({
          key,
          date,
          ttlMs: refreshMs,
          force,
          load: () =>
            loadForConnection(id, getConnectionId, () => loader.current(date)),
        });
        if (!(await isCurrentConnection())) return;
        const latest = cache.peek<T>(key, date);
        revision = latest?.revision;
        update({ value: latest?.value ?? value, error: undefined });
      } catch (error) {
        // Clear potentially private data if the connection cannot be verified.
        try {
          if (await isCurrentConnection()) update({ error });
        } catch {
          update({ value: undefined, error });
        }
      } finally {
        running = false;
        update({ isLoading: false });
      }
    };
    refresh.current = () => run(true);
    void run();
    const networkTimer = setInterval(() => void run(), refreshMs);
    const observe = async () => {
      if (disposed || observing) return;
      observing = true;
      try {
        if (await isCurrentConnection()) adoptSharedValue();
      } catch (error) {
        update({ value: undefined, error });
      } finally {
        observing = false;
      }
    };
    const sharedTimer = setInterval(() => void observe(), 1_000);
    return () => {
      disposed = true;
      clearInterval(networkTimer);
      clearInterval(sharedTimer);
    };
  }, [key, date, refreshMs, connection.id]);

  const revalidate = useCallback(() => refresh.current(), []);
  const current = state.date === date && state.connection === connection.id;
  return {
    value: connection.id && current ? state.value : undefined,
    signedOut: connection.checked && !connection.id && !connection.error,
    error:
      connection.error ?? (connection.id && current ? state.error : undefined),
    isLoading:
      !connection.checked ||
      Boolean(connection.id && (!current || state.isLoading)),
    revalidate,
  };
}
