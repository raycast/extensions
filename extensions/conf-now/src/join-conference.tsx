import { Action, ActionPanel, closeMainWindow, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useMemo } from "react";
import { CalendarEvent, isGoogleMeetUrl } from "./lib/event";
import { formatEventTime, getEventListing } from "./lib/events";
import { openConferenceUrl } from "./lib/open";
import { getPrefs, Prefs } from "./lib/prefs";

function getHostname(url: string | null): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).hostname;
  } catch {
    return undefined;
  }
}

function EventItem({ event, prefs, onReload }: { event: CalendarEvent; prefs: Prefs; onReload: () => void }) {
  const conferenceUrl = event.conferenceUrl ?? "";
  return (
    <List.Item
      title={event.title}
      subtitle={getHostname(event.webUrl)}
      icon={Icon.Video}
      accessories={[
        { text: formatEventTime(event, prefs.timeSystem), icon: event.isAllDay ? Icon.Calendar : Icon.Clock },
      ]}
      actions={
        <ActionPanel>
          <Action
            title="Join Conference"
            icon={Icon.Video}
            onAction={async () => {
              try {
                await openConferenceUrl(conferenceUrl, prefs);
                await closeMainWindow({ clearRootSearch: true });
              } catch (error) {
                await showFailureToast(error, { title: "Failed to open conference URL" });
              }
            }}
          />
          {event.webUrl &&
          (event.webUrl !== conferenceUrl || (prefs.useDirectGmeet && isGoogleMeetUrl(event.webUrl))) ? (
            <Action.OpenInBrowser title="Open in Browser" url={event.webUrl} />
          ) : null}
          <Action.CopyToClipboard
            title="Copy Conference URL"
            content={event.webUrl ?? conferenceUrl}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action
            title="Reload Events"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onReload}
          />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}

// A non-actionable item shown first, so that an event isn't hurriedly actioned
function NoticeItem({ title, subtitle }: { title: string; subtitle: string }) {
  return <List.Item title={title} subtitle={subtitle} icon={Icon.Info} />;
}

export default function Command() {
  const prefs = useMemo(() => getPrefs(), []);
  const { data, isLoading, error, revalidate } = usePromise(getEventListing, [prefs], {
    failureToastOptions: { title: "Failed to load calendar events" },
  });

  if (error && !data) {
    return (
      <List isLoading={isLoading}>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could not load calendar events"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Reload Events" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const events = data?.events ?? [];
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter today's meetings">
      {data?.kind === "none" ? (
        <List.EmptyView
          icon={Icon.Calendar}
          title="No Results"
          description="No meetings for today"
          actions={
            <ActionPanel>
              <Action title="Reload Events" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : null}
      {data?.kind === "earlier-today" ? (
        <NoticeItem title="No Upcoming Meetings" subtitle="Showing events from earlier today" />
      ) : null}
      {data?.kind === "all-today" ? (
        <NoticeItem title="No Upcoming Meetings" subtitle="Showing all events for today" />
      ) : null}
      {events.map((event) => (
        <EventItem key={event.id} event={event} prefs={prefs} onReload={revalidate} />
      ))}
    </List>
  );
}
