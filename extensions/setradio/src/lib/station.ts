// Shared data hook for the widgets: status + queue, polled while the card is on screen.
import { createConnection } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { useCallback, useEffect, useRef, useState } from "react";
import { NotRunningError } from "./cli";
import { cliPath, sr } from "./setradio";
import type { QueueItem, Status } from "./types";

const SOCKET = join(homedir(), "Library/Application Support/SetRadio/control.sock");

/**
 * True if the app answers on its control socket. Checked before calling the CLI, because the CLI
 * launches the app when it's down, and a widget refresh must never start the music player.
 */
export function appIsRunning(timeoutMs = 1000): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = createConnection({ path: SOCKET });
    const done = (ok: boolean) => {
      sock.destroy();
      resolve(ok);
    };
    sock.setTimeout(timeoutMs, () => done(false));
    sock.once("connect", () => done(true));
    sock.once("error", () => done(false));
  });
}

export interface Station {
  status?: Status;
  queue: QueueItem[];
  /** When `status` was sampled (ms since epoch). */
  observedAt: number;
  error?: unknown;
  isLoading: boolean;
  /** Replace the status with one a transport command returned, then refetch. */
  apply: (s: Status) => void;
  reload: () => void;
  /** Runs an action; failures show on the card instead of throwing. */
  act: (work: () => Promise<unknown>) => Promise<void>;
}

export function useStation(opts: { pollMs: number; queueLimit: number }): Station {
  const [status, setStatus] = useState<Status>();
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [observedAt, setObservedAt] = useState(Date.now());
  const [error, setError] = useState<unknown>();
  const [isLoading, setIsLoading] = useState(true);
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      cliPath(); // Check installation without triggering the CLI's app auto-start.
      if (!(await appIsRunning())) throw new NotRunningError();
      const [s, q] = await Promise.all([sr("status"), sr("queue", [opts.queueLimit])]);
      setStatus(s);
      setQueue(q);
      setObservedAt(Date.now());
      setError(undefined);
    } catch (e) {
      setError(e);
    } finally {
      busy.current = false;
      setIsLoading(false);
    }
  }, [opts.queueLimit]);

  useEffect(() => {
    load();
    const t = setInterval(load, opts.pollMs);
    return () => clearInterval(t);
  }, [load, opts.pollMs]);

  const apply = useCallback(
    (s: Status) => {
      setStatus(s);
      setObservedAt(Date.now());
      setError(undefined);
      setTimeout(load, 800);
    },
    [load],
  );

  const act = useCallback(async (work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (e) {
      setError(e);
    }
  }, []);

  return { status, queue, observedAt, error, isLoading, apply, reload: load, act };
}
