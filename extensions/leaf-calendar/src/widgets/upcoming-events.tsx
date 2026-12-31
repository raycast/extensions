import {
  Action,
  ActionPanel,
  closeMainWindow,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  PopToRootType,
  showHUD,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { RESPONSES } from "../components/event-panel";
import { describeError, leaf, showLeafError } from "../lib/leaf";
import { LeafError } from "../lib/rpc";
import { addDays, formatWhen, parseLeafTime, startOfDay, toDateString, toIsoLocal, upcoming } from "../lib/time";
import type { LeafEvent } from "../lib/types";

// A Widget List Shows At Most 12 Items
const MAX_ITEMS = 12;

// While The Card Is On Screen: Drop Ended Events Each Minute, Fetch Again Every Five
const TICK_MS = 60_000;
const REFETCH_MS = 5 * 60_000;

/** The agenda in Root Search: what's on now and next, with Join Meeting one click away. */
export default function UpcomingEvents() {
  const days = Number(getPreferenceValues<Preferences.Widgets.UpcomingEvents>().daysAhead);
  const [now, setNow] = useState(() => new Date());

  // No Toasts From A Widget Run: The Empty State Shows The Error Instead
  const { data, error, isLoading, revalidate } = useCachedPromise(
    (count: number) => {
      const from = startOfDay(new Date());
      return leaf().call("events.list", { start: toIsoLocal(from), end: toIsoLocal(addDays(from, count)) });
    },
    [days],
    { keepPreviousData: true, onError: () => undefined },
  );

  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), TICK_MS);
    const refetch = setInterval(revalidate, REFETCH_MS);
    return () => {
      clearInterval(tick);
      clearInterval(refetch);
    };
  }, [revalidate]);

  // The Card Is Hidden: Let Go Of Leaf Calendar's Pipe
  useEffect(() => () => leaf().close(), []);

  const shown = upcoming(data ?? [], now).slice(0, MAX_ITEMS);
  const problem = error && describeError(error);

  // A Widget Can't Show Raycast's Sign-In Screen, So My Agenda Does The Allow Step
  const needsAllow = error instanceof LeafError && error.code === "needs_allow";

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action
            title={needsAllow ? "Connect to Leaf Calendar" : "Open My Agenda"}
            icon={needsAllow ? Icon.Plug : Icon.Calendar}
            onAction={() => launch("agenda")}
          />
          <Action title="Join Next Meeting" icon={Icon.Video} onAction={() => launch("join-next-meeting")} />
          <Action title="Create Event" icon={Icon.Plus} onAction={() => launch("create-event")} />
          <Action
            title="Open Today in Leaf Calendar"
            icon={Icon.AppWindow}
            onAction={() => openInLeaf(() => leaf().call("app.showDay", { date: toDateString(new Date()) }))}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {problem ? (
        <Widget.EmptyState title={problem.title} subtitle={problem.message} />
      ) : (
        <Widget.EmptyState
          title={days === 1 ? "Nothing else today" : `Nothing in the next ${days} days`}
          subtitle="You're all clear"
        />
      )}
      {shown.map((event) => (
        <EventItem key={event.id} event={event} now={now} />
      ))}
    </Widget.List>
  );
}

function EventItem({ event, now }: { event: LeafEvent; now: Date }) {
  const accessories: Widget.Accessory[] = [];
  if (event.meetingLink) {
    accessories.push({ icon: Icon.Video, tooltip: "Has a meeting link" });
  }

  if (event.response !== "accepted") {
    accessories.push({ icon: RESPONSES[event.response].icon, tooltip: RESPONSES[event.response].label });
  }

  const title = event.title || "(No title)";
  const openAction = (
    <Action
      title="Open in Leaf Calendar"
      icon={Icon.AppWindow}
      onAction={() => openInLeaf(() => leaf().call("app.showEvent", { id: event.id }))}
    />
  );

  return (
    <Widget.List.Item
      id={event.id}
      title={title}
      subtitle={formatWhen(event, now)}
      icon={{ value: { source: Icon.CircleFilled, tintColor: event.color }, tooltip: event.location || title }}
      accessories={accessories}
      actions={
        <ActionPanel title={title}>
          {event.meetingLink ? (
            <>
              <Action title="Join Meeting" icon={Icon.Video} onAction={() => join(event)} />
              {openAction}
              <Action.CopyToClipboard title="Copy Meeting Link" content={event.meetingLink} />
            </>
          ) : (
            openAction
          )}
          <Action
            title="Open Day in Leaf Calendar"
            icon={Icon.Calendar}
            onAction={() =>
              openInLeaf(() => leaf().call("app.showDay", { date: toDateString(parseLeafTime(event.start)) }))
            }
          />
        </ActionPanel>
      }
    />
  );
}

// Forms And Pushed Views Can't Open In A Widget, So These Run The Extension's Commands
async function launch(name: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showLeafError(error);
  }
}

// The HUD can't be styled, so its first character says how it went. It also closes Raycast, after the call
// finishes, so a hidden card stopping can't cut the call off
async function join(event: LeafEvent) {
  const options = { popToRootType: PopToRootType.Immediate };
  try {
    const { opened } = await leaf().call("meetings.join", { id: event.id });
    await showHUD(
      opened ? `✅ Joining ${event.title || "your meeting"}` : "❌ Windows couldn't open the meeting link",
      options,
    );
  } catch (error) {
    await showHUD(`❌ ${describeError(error).title}`, options);
  }
}

// Leaf Calendar Comes Forward, So Raycast Steps Aside
async function openInLeaf(show: () => Promise<unknown>) {
  try {
    await show();
    await closeMainWindow();
  } catch (error) {
    await showLeafError(error);
  }
}
