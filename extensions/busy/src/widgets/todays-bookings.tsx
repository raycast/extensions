import {
  Action,
  ActionPanel,
  LaunchType,
  Toast,
  Widget,
  launchCommand,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { authErrorMessage } from "../lib/api";
import { localDate } from "../lib/bookings-store";
import { markUsed, readSavedBookings } from "../lib/busy";
import { getLogin, timelineUrl } from "../lib/config";
import { LoginError } from "../lib/login";
import { myDay } from "../lib/my-day";
import { getOffices } from "../lib/offices";
import { clockTime } from "../lib/person-bookings";
import { getDefaultOffice, loadDatabase } from "../lib/store";
import { widgetKind } from "../lib/widget-state";

type State =
  | { kind: "loading" }
  | { kind: "login" }
  | { kind: "loginExpired" }
  | { kind: "empty" }
  | { kind: "failed" }
  | { kind: "ready"; day: ReturnType<typeof myDay>; timeline?: string };

const hours = (h: number) => `${h.toFixed(1)} h`;

function hasLogin(): boolean {
  try {
    getLogin();
    return true;
  } catch (error) {
    if (error instanceof LoginError) return false;
    throw error;
  }
}

async function load(): Promise<State> {
  const now = new Date();
  const file = await readSavedBookings(localDate(now));
  const kind = widgetKind({ hasLogin: hasLogin(), authError: authErrorMessage(), hasBookings: file !== undefined });
  if (kind === "login") return { kind: "login" };
  if (kind === "loginExpired") return { kind: "loginExpired" };
  if (!file) return { kind: "empty" };
  const offices = getOffices();
  const day = myDay(file, offices, now);
  if (day.noData) return { kind: "failed" };
  const office = getDefaultOffice(await loadDatabase(), offices);
  return {
    kind: "ready",
    day,
    timeline: office ? timelineUrl(office.id, office.myUserId) : undefined,
  };
}

export default function TodaysBookings() {
  const { data, error, isLoading, revalidate } = usePromise(load, [], { onError: (e) => console.error(e) });
  // "Now" and "Next" move with the clock, also while the card stays visible.
  useEffect(() => {
    const timer = setInterval(revalidate, 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);
  const state: State = error ? { kind: "failed" } : (data ?? { kind: "loading" });

  const refreshAction = (
    <Action
      title="Refresh Busy Data"
      onAction={async () => {
        markUsed();
        // A widget runs as a background worker and cannot open a command in the main window,
        // so the refresh runs as a background launch that is marked as started by you.
        try {
          await launchCommand({ name: "refresh-busy-data", type: LaunchType.Background, context: { manual: true } });
          await showToast({ style: Toast.Style.Success, title: "Refreshing Busy data…" });
        } catch (e) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Could not start refresh",
            message: e instanceof Error ? e.message : String(e),
          });
        }
      }}
    />
  );

  if (state.kind === "loading") return <Widget.Stats isLoading={isLoading || !data} />;
  if (state.kind === "login") {
    return (
      <Widget.Stats
        isLoading={isLoading}
        actions={
          <ActionPanel>
            <Action title="Open Extension Preferences" onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Add your Busy login" subtitle="Open the extension preferences" />
      </Widget.Stats>
    );
  }
  if (state.kind === "loginExpired") {
    return (
      <Widget.Stats
        isLoading={isLoading}
        actions={
          <ActionPanel>
            <Action title="Open Extension Preferences" onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Log in to Busy again" subtitle="Copy your login from app.busy.no again" />
      </Widget.Stats>
    );
  }
  if (state.kind === "empty") {
    return (
      <Widget.Stats isLoading={isLoading} actions={<ActionPanel>{refreshAction}</ActionPanel>}>
        <Widget.EmptyState title="No bookings fetched yet" subtitle="Refresh Busy Data" />
      </Widget.Stats>
    );
  }

  if (state.kind === "failed") {
    return (
      <Widget.Stats isLoading={isLoading} actions={<ActionPanel>{refreshAction}</ActionPanel>}>
        <Widget.EmptyState title="Could not fetch your bookings" subtitle="Refresh Busy Data" />
      </Widget.Stats>
    );
  }

  const { day, timeline } = state;
  const updated = day.fetchedAt ? `Updated ${clockTime(day.fetchedAt)}` : "Not updated";
  const tooltip = day.failed.length ? `${updated}. The last fetch failed for some offices.` : updated;
  const stale = day.stale ? { isStale: true, tooltip } : {};
  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {timeline && <Action.OpenInBrowser title="Open My Timeline" url={timeline} onOpen={() => markUsed()} />}
          {refreshAction}
        </ActionPanel>
      }
    >
      <Widget.Stats.Item
        id="now"
        value={day.now ? day.now.label : "Nothing booked now"}
        title={day.now ? `Now · until ${day.now.until}` : "Not booked"}
        {...stale}
      />
      <Widget.Stats.Item
        id="next"
        value={day.next ? day.next.label : "Nothing more today"}
        title={day.next ? `Next · ${day.next.at}` : "Next"}
        {...stale}
      />
      <Widget.Stats.Item
        id="booked"
        value={hours(day.bookedHours)}
        title={`of ${hours(day.capacityHours)} booked`}
        {...(day.capacityHours > 0 ? { fraction: Math.min(1, day.bookedHours / day.capacityHours) } : {})}
        {...stale}
      />
    </Widget.Stats>
  );
}
