import { Color, Icon, getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { listTasks, type TaskScope } from "./client";

const statuses: Record<string, { title: string; icon: Icon; color: Color }> = {
  running: {
    title: "Downloading",
    icon: Icon.ArrowDownCircle,
    color: Color.Blue,
  },
  wait: { title: "Queued", icon: Icon.Clock, color: Color.SecondaryText },
  ready: { title: "Ready", icon: Icon.Circle, color: Color.SecondaryText },
  pause: { title: "Paused", icon: Icon.Pause, color: Color.Yellow },
  error: { title: "Failed", icon: Icon.ExclamationMark, color: Color.Red },
  done: { title: "Completed", icon: Icon.CheckCircle, color: Color.Green },
};

export function describe(status: string) {
  return (
    statuses[status] ?? {
      title: "Unknown",
      icon: Icon.QuestionMarkCircle,
      color: Color.SecondaryText,
    }
  );
}

function downloads(scope: TaskScope) {
  return listTasks(getPreferenceValues<Preferences>(), scope);
}

export function useDownloads(scope: TaskScope = "all") {
  const state = usePromise(downloads, [scope], { onError: () => undefined });
  const { data, error, isLoading, revalidate } = state;
  const busy = data?.some(
    (t) =>
      t.status === "running" || t.status === "wait" || t.status === "ready",
  );
  useEffect(() => {
    if (isLoading) return;
    const timer = setTimeout(revalidate, busy && !error ? 2500 : 15000);
    return () => clearTimeout(timer);
  }, [busy, error, isLoading, revalidate]);
  return state;
}
