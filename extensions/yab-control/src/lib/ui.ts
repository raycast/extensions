import { Color, Icon, LaunchType, launchCommand, open, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { getStatus, isExternalSession, listSessions, YabSession } from "./agent";
import { errorMessage, YabError } from "./yab";

/** Brings Yab's window in front of other apps. */
export async function bringYabForward(): Promise<void> {
  let app = "/Applications/yab.app";
  try {
    app = (await getStatus()).app;
  } catch {
    // The usual location is tried when the status can't be read.
  }
  try {
    await open(app);
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't Open Yab" });
  }
}

/** Opens another command of this extension. */
export async function openCommand(name: string, context?: Record<string, string>): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't Open the Command" });
  }
}

/** Calls `callback` every `delayMs` milliseconds while mounted; `null` pauses it. */
export function useInterval(callback: () => void, delayMs: number | null): void {
  const latest = useRef(callback);
  useEffect(() => {
    latest.current = callback;
  }, [callback]);
  useEffect(() => {
    if (delayMs === null) return;
    const timer = setInterval(() => latest.current(), delayMs);
    return () => clearInterval(timer);
  }, [delayMs]);
}

export interface SessionList {
  sessions: YabSession[] | undefined;
  isLoading: boolean;
  error: Error | undefined;
  revalidate: () => void;
  /** Yab has answered in this view. Until then `sessions` is what an earlier launch saw. */
  isFresh: boolean;
}

/** How long to wait before asking again while Yab can't be reached. */
const RETRY_MS = 10_000;

/**
 * Yab's sessions, read again on an interval.
 *
 * @param delay Gets what is known so far and returns the wait in milliseconds, or `null` to stop.
 */
export function useSessionList(
  delay: (sessions: YabSession[] | undefined, isFresh: boolean) => number | null,
): SessionList {
  const [isFresh, setIsFresh] = useState(false);
  const failing = useRef(false);
  const { data, isLoading, error, revalidate } = useCachedPromise(listSessions, [], {
    keepPreviousData: true,
    onData: () => {
      failing.current = false;
      setIsFresh(true);
    },
    onError: (failure) => {
      // The list is read again and again while a view is open; one toast per outage is enough.
      if (failing.current) return;
      failing.current = true;
      void showFailureToast(failure, { title: "Couldn't Read Yab's Sessions" });
    },
  });

  const loading = useRef(isLoading);
  useEffect(() => {
    loading.current = isLoading;
  }, [isLoading]);
  useInterval(
    () => {
      // A read still under way is left to finish: starting another would throw its answer away.
      if (!loading.current) revalidate();
    },
    error ? RETRY_MS : delay(data, isFresh),
  );

  return { sessions: data, isLoading, error, revalidate, isFresh };
}

export interface ToastTitles<T> {
  working: string;
  done: string | ((result: T) => string);
  failed: string;
}

/**
 * Runs an action behind a toast that ends in success or failure. Returns whether it succeeded.
 * When Yab is waiting for the person's yes, the toast says so instead of reporting a failure.
 */
export async function withToast<T>(titles: ToastTitles<T>, action: () => Promise<T>): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title: titles.working });
  try {
    const result = await action();
    toast.style = Toast.Style.Success;
    toast.title = typeof titles.done === "function" ? titles.done(result) : titles.done;
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    if (error instanceof YabError && error.needsUser) {
      toast.title = "Yab Is Waiting for You";
      toast.message = "Answer in Yab, then refresh here.";
    } else {
      toast.title = titles.failed;
      toast.message = errorMessage(error);
    }
    return false;
  }
}

export interface SessionAppearance {
  label: string;
  icon: Icon;
  color: Color;
}

export function sessionAppearance(session: YabSession): SessionAppearance {
  if (session.waiting) return { label: "Needs You", icon: Icon.Person, color: Color.Orange };
  switch (session.state) {
    case "starting":
      return { label: "Starting", icon: Icon.CircleProgress, color: Color.Blue };
    case "running":
      return { label: "Running", icon: Icon.CircleProgress50, color: Color.Blue };
    case "done":
      return { label: "Done", icon: Icon.CheckCircle, color: Color.Green };
    case "stopped":
      return { label: "Stopped", icon: Icon.StopFilled, color: Color.SecondaryText };
    case "attached":
      return { label: "Attached", icon: Icon.Link, color: Color.Purple };
  }
  if (/fail|error/i.test(session.state)) return { label: "Failed", icon: Icon.XMarkCircle, color: Color.Red };
  const label = session.state ? session.state.charAt(0).toUpperCase() + session.state.slice(1) : "Unknown";
  return { label, icon: Icon.Circle, color: Color.SecondaryText };
}

export function sessionTitle(session: YabSession): string {
  const title = session.title.trim();
  if (title) return title;
  if (isExternalSession(session)) return session.agent ? `${session.agent} session` : "Outside session";
  return "Untitled task";
}

/** "42s", "3m 05s" or "1h 12m" between two moments; up to now when there is no end. */
export function formatDuration(started: string, finished: string | null): string {
  const start = Date.parse(started);
  const end = finished ? Date.parse(finished) : Date.now();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return "";
  const seconds = Math.round((end - start) / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${String(seconds % 60).padStart(2, "0")}s`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

export function formatMoment(iso: string | null | undefined): string {
  if (!iso) return "";
  const time = Date.parse(iso);
  return Number.isNaN(time) ? "" : new Date(time).toLocaleString();
}
