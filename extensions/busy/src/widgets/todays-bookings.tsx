import { Action, ActionPanel, LaunchType, Widget, launchCommand, openExtensionPreferences } from "@raycast/api";
import { useEffect, useState } from "react";
import { authErrorMessage } from "../lib/api";
import { localDate, readBookings } from "../lib/bookings-store";
import { bookingsFile, markUsed } from "../lib/busy";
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
  | { kind: "ready"; day: ReturnType<typeof myDay>; fetchedAt: string; timeline?: string };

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
  const file = readBookings(bookingsFile(), localDate(now));
  const kind = widgetKind({ hasLogin: hasLogin(), authError: authErrorMessage(), hasBookings: file !== undefined });
  if (kind === "login") return { kind: "login" };
  if (kind === "loginExpired") return { kind: "loginExpired" };
  if (!file) return { kind: "empty" };
  const offices = getOffices();
  const office = getDefaultOffice(await loadDatabase(), offices);
  return {
    kind: "ready",
    day: myDay(file, offices, now),
    fetchedAt: file.fetchedAt,
    timeline: office ? timelineUrl(office.id, office.myUserId) : undefined,
  };
}

export default function TodaysBookings() {
  const [state, setState] = useState<State>({ kind: "loading" });
  useEffect(() => {
    load()
      .then(setState)
      .catch((error) => {
        console.error(error);
        setState({ kind: "empty" });
      });
  }, []);

  const refreshAction = (
    <Action
      title="Refresh Busy Data"
      onAction={async () => {
        markUsed();
        await launchCommand({ name: "refresh-busy-data", type: LaunchType.UserInitiated });
      }}
    />
  );

  if (state.kind === "loading") return <Widget.Stats isLoading />;
  if (state.kind === "login") {
    return (
      <Widget.Stats
        isLoading={false}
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
        isLoading={false}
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
      <Widget.Stats isLoading={false} actions={<ActionPanel>{refreshAction}</ActionPanel>}>
        <Widget.EmptyState title="No bookings fetched yet" subtitle="Refresh Busy Data" />
      </Widget.Stats>
    );
  }

  const { day, fetchedAt, timeline } = state;
  const stale = day.stale ? { isStale: true, tooltip: `Updated ${clockTime(fetchedAt)}` } : {};
  return (
    <Widget.Stats
      isLoading={false}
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
