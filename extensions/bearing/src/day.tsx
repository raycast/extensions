import { Action, ActionPanel, Icon, launchCommand, LaunchType, open } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { allDay, at, quietToday, signIn, Slot } from "./bearing";

/** Runs a click's work and shows a toast if it fails, instead of an unhandled rejection. */
export const safely = (work: () => Promise<unknown>, title: string) => () => {
  work().catch((e) => showFailureToast(e, { title }));
};

/** Today from Bearing for a widget, refreshed on the widget's own interval. `null` when signed out. */
export function useDay() {
  const { data, error, isLoading, revalidate } = useCachedPromise(quietToday, [], {
    keepPreviousData: true,
    onError: () => undefined, // the widget shows its own error state
  });
  // A widget's own interval only runs while it's hidden, so refresh while it's on screen too.
  useEffect(() => {
    const id = setInterval(revalidate, 60_000);
    return () => clearInterval(id);
  }, [revalidate]);

  const now = Date.now();
  const timed = (data?.schedule ?? []).filter((s) => !allDay(s));
  const left = timed.filter((s) => +at(s.end) > now);
  const empty =
    data === null
      ? { title: "Sign In to Bearing", subtitle: "Click to connect Raycast" }
      : error
        ? { title: "Couldn't Reach Bearing", subtitle: "Check your connection, or open Bearing" }
        : undefined;
  const actions = (
    <ActionPanel>
      {data === null && (
        <Action
          title="Sign in to Bearing"
          icon={Icon.Key}
          onAction={safely(() => signIn().then(revalidate), "Couldn't sign in")}
        />
      )}
      <Action
        title="Open Today"
        icon={Icon.Sun}
        onAction={safely(() => launchCommand({ name: "today", type: LaunchType.UserInitiated }), "Couldn't open Today")}
      />
      <Action
        title="Open Bearing"
        icon={Icon.AppWindow}
        onAction={safely(() => open("bearing://today"), "Couldn't open Bearing")}
      />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
    </ActionPanel>
  );
  return {
    data,
    isLoading,
    revalidate,
    empty,
    actions,
    now,
    left,
    current: left.find((s) => +at(s.start) <= now),
    next: left.find((s) => +at(s.start) > now),
    timed,
  };
}

/** Minutes from now to 10 PM that no block or event covers. */
export function freeMinutes(timed: Slot[], now: number) {
  const end = new Date(now).setHours(22, 0, 0, 0);
  let free = 0;
  let t = now;
  for (const s of timed) {
    const a = +at(s.start),
      b = +at(s.end);
    if (b <= t) continue;
    if (a > t) free += Math.max(0, Math.min(a, end) - t);
    t = Math.max(t, b);
  }
  return Math.round((free + Math.max(0, end - t)) / 60_000);
}
