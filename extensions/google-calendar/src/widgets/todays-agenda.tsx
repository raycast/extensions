import { Action, ActionPanel, Color, Icon, LaunchType, Widget, getPreferenceValues, launchCommand } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect } from "react";

import {
  AgendaEvent,
  MAX_AGENDA_ITEMS,
  dedupeAgendaEvents,
  formatAgendaTime,
  getAgendaItemId,
  getMeetingUrl,
  isHappeningNow,
  selectTodaysAgenda,
  startOfDay,
  startOfNextDay,
} from "../lib/agenda";
import { isContactsBirthdaysCalendar, SCHEDULE_EVENT_TYPES } from "../lib/event-types";
import { createGoogleClients } from "../lib/google-clients";
import { getWidgetAccessToken, signInFromWidget } from "../lib/widget-auth";

type CalendarInfo = { name: string; color?: string | null };

type Agenda = {
  events: AgendaEvent[];
  calendars: Map<string, CalendarInfo>;
  showCalendarColors: boolean;
};

async function openCommand(name: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Open Command" });
  }
}

async function loadAgenda(): Promise<Agenda | null> {
  const token = await getWidgetAccessToken();
  if (!token) return null;

  const { calendar } = createGoogleClients(token);
  const { calendars: calendarScope, showDeclined } = getPreferenceValues<Preferences.Widgets.TodaysAgenda>();

  const calendarList = (await calendar.calendarList.list()).data.items ?? [];
  const visible = calendarList.filter(
    (entry) => entry.id && (calendarScope === "primary" ? entry.primary : entry.selected),
  );
  const selected = visible.filter((entry) => !isContactsBirthdaysCalendar(entry.id));
  // Fall back to the primary calendar when the calendar list has nothing usable.
  const targets = selected.length > 0 ? selected : [{ id: "primary" }];

  const now = new Date();
  // Start at midnight so events that began earlier today but are still running are included.
  const timeMin = startOfDay(now).toISOString();
  const timeMax = startOfNextDay(now).toISOString();

  const results = await Promise.allSettled(
    targets.map(async (entry) => {
      const response = await calendar.events.list({
        calendarId: entry.id ?? "primary",
        timeMin,
        timeMax,
        singleEvents: true,
        orderBy: "startTime",
        maxResults: 250,
        eventTypes: [...SCHEDULE_EVENT_TYPES],
      });
      return (response.data.items ?? []).map((event) => ({ ...event, calendarId: entry.id ?? "primary" }));
    }),
  );

  const loaded = results.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
  const failure = results.find((result) => result.status === "rejected");
  // Show an error only when no calendar could be read.
  if (loaded.length === 0 && failure?.status === "rejected") throw failure.reason;

  const events = selectTodaysAgenda(dedupeAgendaEvents(loaded), now, { showDeclined }).slice(0, MAX_AGENDA_ITEMS);

  return {
    events,
    calendars: new Map(
      calendarList
        .filter((entry) => entry.id)
        .map((entry) => [
          entry.id as string,
          { name: entry.summaryOverride ?? entry.summary ?? "(Untitled Calendar)", color: entry.backgroundColor },
        ]),
    ),
    showCalendarColors: targets.length > 1,
  };
}

function accessories(event: AgendaEvent, agenda: Agenda, now: Date): Widget.Accessory[] {
  const result: Widget.Accessory[] = [];
  const calendar = agenda.calendars.get(event.calendarId);

  if (agenda.showCalendarColors && calendar) {
    result.push({
      icon: { source: Icon.CircleFilled, tintColor: calendar.color ?? Color.SecondaryText },
      tooltip: `Calendar: ${calendar.name}`,
    });
  }
  if (isHappeningNow(event, now)) {
    result.push({ text: { value: "Now", color: Color.Green }, tooltip: "Happening now" });
  }
  if (event.recurringEventId) {
    result.push({ icon: Icon.Repeat, tooltip: "Repeating event" });
  }
  if (getMeetingUrl(event)) {
    const solution = event.conferenceData?.conferenceSolution;
    const isMeet = solution?.key?.type === "hangoutsMeet" || solution?.name === "Google Meet" || !!event.hangoutLink;
    result.push({ icon: isMeet ? "meet.png" : Icon.Video, tooltip: `Video call: ${solution?.name ?? "Google Meet"}` });
  }
  return result;
}

export default function TodaysAgenda() {
  const { data, isLoading, error, revalidate } = usePromise(loadAgenda, [], {
    // Widgets can't show a toast on their own, so the card shows the error instead.
    onError: () => {},
  });

  const signedOut = !error && data === null;
  const status = (error as { status?: number; code?: number; response?: { status?: number } } | undefined) ?? {};
  const unauthorized = [status.status, status.code, status.response?.status].includes(401);
  const needsSignIn = signedOut || unauthorized;

  // Raycast keeps the widget running while its card is visible, so keep the agenda current and drop finished events.
  useEffect(() => {
    const timer = setInterval(revalidate, 60 * 1000);
    return () => clearInterval(timer);
  }, [revalidate]);

  async function signIn() {
    try {
      await signInFromWidget();
      await revalidate();
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Sign In" });
    }
  }

  const refresh = <Action title="Refresh Agenda" icon={Icon.ArrowClockwise} onAction={revalidate} />;
  const openList = <Action title="Open List Events" icon={Icon.Calendar} onAction={() => openCommand("list-events")} />;

  let cardActions = (
    <ActionPanel>
      {openList}
      <Action title="Create Event" icon={Icon.Plus} onAction={() => openCommand("create-event")} />
      {refresh}
    </ActionPanel>
  );
  let emptyState = <Widget.EmptyState title="No more events today" subtitle="Enjoy the rest of your day" />;

  if (needsSignIn) {
    cardActions = (
      <ActionPanel>
        <Action title="Sign in to Google" icon={Icon.Person} onAction={signIn} />
      </ActionPanel>
    );
    emptyState = <Widget.EmptyState title="Signed out" subtitle="Press Enter to sign in to Google" />;
  } else if (error) {
    cardActions = (
      <ActionPanel>
        <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
        {openList}
      </ActionPanel>
    );
    emptyState = <Widget.EmptyState title="Couldn't load events" subtitle="Press Enter to retry" />;
  }

  const now = new Date();
  const events = needsSignIn || error ? [] : (data?.events ?? []);

  return (
    <Widget.List layout={Widget.List.Layout.Rows} isLoading={isLoading} actions={cardActions}>
      {emptyState}
      {data &&
        events.map((event) => {
          const meetingUrl = getMeetingUrl(event);
          const openEvent = event.htmlLink ? (
            <Action.OpenInBrowser title="Open in Google Calendar" icon={Icon.Calendar} url={event.htmlLink} />
          ) : null;
          const joinMeeting = meetingUrl ? (
            <Action.OpenInBrowser title="Join Meeting" icon={Icon.Video} url={meetingUrl} />
          ) : null;

          return (
            <Widget.List.Item
              key={getAgendaItemId(event)}
              id={getAgendaItemId(event)}
              title={event.summary ?? "Untitled Event"}
              subtitle={formatAgendaTime(event)}
              accessories={accessories(event, data, now)}
              actions={
                <ActionPanel>
                  {joinMeeting ?? openEvent}
                  {joinMeeting && openEvent}
                  {meetingUrl && <Action.CopyToClipboard title="Copy Meeting Link" content={meetingUrl} />}
                  {openList}
                  {refresh}
                </ActionPanel>
              }
            />
          );
        })}
    </Widget.List>
  );
}
