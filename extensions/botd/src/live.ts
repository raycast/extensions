import { getPreferenceValues } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { connect } from "./botd.ts";
import { defaultSocketPath } from "./protocol/socket.ts";
import type { Connection, SubscriptionFrame } from "./protocol/connection.ts";
import type { ShellSnapshot } from "./protocol/types.ts";
import { applyShellChanges } from "./shell.ts";
import { applyDelta, applyRecord, fromSnapshot, type Transcript } from "./transcript.ts";

type Prefs = { socketPath?: string; replyTimeout?: string };

export function socketPath(): string {
  return getPreferenceValues<Prefs>().socketPath?.trim() || defaultSocketPath();
}

export function replyTimeoutMs(): number {
  const seconds = Number(getPreferenceValues<Prefs>().replyTimeout);
  return (Number.isFinite(seconds) && seconds > 0 ? seconds : 120) * 1000;
}

type Live<T> = { data?: T; error?: Error; conn?: Connection };

/**
 * Keeps one subscription open while a view is on screen, and folds every
 * frame into state. A resync, a missed event, a dropped connection or a
 * failed connect starts it again, waiting longer each time up to 30 seconds.
 */
function useSubscription<T>(
  open: (conn: Connection, push: (frame: SubscriptionFrame) => void) => Promise<unknown>,
  fold: (state: T | undefined, frame: SubscriptionFrame) => T | undefined,
  key: string,
): Live<T> {
  const [live, setLive] = useState<Live<T>>({});
  const foldRef = useRef(fold);
  foldRef.current = fold;
  useEffect(() => {
    let conn: Connection | undefined;
    let stopped = false;
    let retry: NodeJS.Timeout | undefined;
    let delay = 1000;
    const again = () => {
      if (stopped) return;
      retry = setTimeout(start, delay);
      delay = Math.min(delay * 2, 30_000);
    };
    const start = async () => {
      conn?.close();
      conn = undefined;
      try {
        const c = await connect(socketPath());
        conn = c;
        if (stopped) return c.close();
        void c.closed.then((error) => {
          if (stopped) return;
          setLive((s) => ({ ...s, error }));
          again();
        });
        let last: number | null | undefined;
        await open(c, (frame) => {
          if (frame.type === "snapshot") last = frame.sequence;
          if (frame.type === "event") {
            if ((frame.previous ?? null) !== (last ?? null)) return c.close();
            last = frame.sequence;
          }
          if (frame.type === "resync") return c.close();
          setLive((s) => ({ ...s, data: foldRef.current(s.data, frame) }));
        });
        delay = 1000;
        setLive((s) => ({ ...s, conn: c, error: undefined }));
      } catch (error) {
        setLive((s) => ({ ...s, error: error as Error }));
        if (conn) conn.close();
        else again();
      }
    };
    void start();
    return () => {
      stopped = true;
      clearTimeout(retry);
      conn?.close();
    };
  }, [key]);
  return live;
}

/** Projects, sessions and the decision queue, kept live. */
export function useShell(): Live<ShellSnapshot> {
  return useSubscription<ShellSnapshot>(
    (conn, push) => conn.subscribe({ kind: "shell" }, push),
    (shell, frame) => {
      if (frame.type === "snapshot" && frame.body.kind === "shell") return frame.body;
      if (frame.type === "event" && frame.body.kind === "shell" && shell)
        return applyShellChanges(shell, frame.body.changes);
      return shell;
    },
    "shell",
  );
}

const CREDIT = 256;

/** One session's transcript, kept live, with streaming text. */
export function useTranscript(thread: string): Live<Transcript> {
  return useSubscription<Transcript>(
    async (conn, push) => {
      let left = 0;
      const id = await conn.subscribe({ kind: "thread", thread }, (frame) => {
        if (frame.type === "delta" && --left < CREDIT / 2) {
          conn.credit(id, CREDIT - left);
          left = CREDIT;
        }
        push(frame);
      });
      conn.credit(id, CREDIT);
      left = CREDIT;
    },
    (t, frame) => {
      if (frame.type === "snapshot" && frame.body.kind === "thread") return fromSnapshot(frame.body.stream);
      if (!t) return t;
      if (frame.type === "event" && frame.body.kind === "thread") return applyRecord(t, frame.body);
      if (frame.type === "delta") return applyDelta(t, frame.delta);
      return t;
    },
    `thread:${thread}`,
  );
}
