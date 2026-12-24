import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { LoadFailedEmptyView } from "./components/load-failed-view";
import { callTool } from "./mcp/client";
import {
  CalendarEvent,
  formatDateTime,
  formatTime,
  normalizeEvent,
  parseList,
} from "./mcp/normalize";

function EventDetail({ event }: { event: CalendarEvent }) {
  const lines = [`# ${event.title}`];
  if (event.start) lines.push(`_${formatDateTime(event.start)}_`);
  if (event.attendees.length > 0) {
    lines.push(
      `**Attendees:** ${event.attendees.join(", ")}${
        event.attendeeCount && event.attendeeCount > event.attendees.length
          ? ` and ${event.attendeeCount - event.attendees.length} more`
          : ""
      }`,
    );
  }
  lines.push(
    "## Pre-read",
    event.preread ??
      "_Wispr Flow has not made a pre-read for this event yet. The desktop app makes pre-reads when it needs them._",
  );
  return (
    <Detail
      navigationTitle={event.title}
      markdown={lines.join("\n\n")}
      actions={
        <ActionPanel>
          {event.preread && (
            <Action.CopyToClipboard
              title="Copy Pre-Read"
              icon={Icon.CopyClipboard}
              content={event.preread}
            />
          )}
          {event.conferenceUrl && (
            <Action.OpenInBrowser
              title="Join Meeting"
              icon={Icon.Globe}
              url={event.conferenceUrl}
            />
          )}
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const [windowHours, setWindowHours] = useState("24");

  const { data, isLoading, pagination, error, revalidate } = useCachedPromise(
    (hours: string) =>
      async ({ cursor }: { cursor?: string }) => {
        const result = await callTool("list_upcoming_meetings", {
          window_hours: Number(hours),
          cursor,
          limit: 25,
        });
        const page = parseList(result.json, ["meetings", "events", "items"]);
        return {
          data: page.items.map(normalizeEvent),
          hasMore: page.hasMore,
          cursor: page.nextCursor,
        };
      },
    [windowHours],
    { keepPreviousData: true },
  );

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      searchBarPlaceholder="Filter upcoming meetings by title"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Time Window"
          value={windowHours}
          onChange={setWindowHours}
        >
          <List.Dropdown.Item title="Next 24 Hours" value="24" />
          <List.Dropdown.Item title="Next 48 Hours" value="48" />
          <List.Dropdown.Item title="Next 7 Days" value="168" />
        </List.Dropdown>
      }
    >
      {error && !data?.length ? (
        <LoadFailedEmptyView
          title="Could not load upcoming meetings"
          error={error}
          onRetry={revalidate}
        />
      ) : (
        <List.EmptyView
          icon={Icon.Calendar}
          title="No upcoming meetings"
          description="Wispr Flow found no calendar events in this time window."
        />
      )}
      {(data ?? []).map((event) => (
        <List.Item
          key={event.id || event.title + String(event.start)}
          title={event.title}
          subtitle={formatDateTime(event.start)}
          accessories={[
            ...(event.preread
              ? [{ icon: Icon.Document, tooltip: "Pre-read available" }]
              : []),
            { text: formatTime(event.start) },
          ]}
          actions={
            <ActionPanel>
              <Action.Push
                title="Show Pre-Read"
                icon={Icon.Eye}
                target={<EventDetail event={event} />}
              />
              {event.conferenceUrl && (
                <Action.OpenInBrowser
                  title="Join Meeting"
                  icon={Icon.Globe}
                  url={event.conferenceUrl}
                />
              )}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
