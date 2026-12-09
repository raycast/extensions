import { ActionPanel, Action, List, Detail, Icon, Color } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { useState, useMemo } from "react";
import { API, EventTimer, EventsScheduleResponse, MetaForgeUrl } from "./api";
import { formatDuration } from "./format";
import { findMap } from "./maps";
import { RefreshAction, loadFailure, useNow } from "./ui";

type EventStatus = "active" | "upcoming" | "later" | "ended";

interface EventWithStatus extends EventTimer {
  status: EventStatus;
  startDate: Date;
  endDate: Date;
  minutesUntil: number;
}

const UPCOMING_WINDOW_MINUTES = 60;

/** What new map conditions do, from Embark's patch notes. Others need no explanation in-app. */
const CONDITION_NOTES: Record<string, string> = {
  Ceasefire:
    "Raiders can't damage each other, but ARC threats are more dangerous. One map always has a Ceasefire, rotating between all maps.",
  Snowblind:
    "Pendola Pass only. Milder cold than Cold Snap and no wind shield drain, but visibility is reduced and the map shows only your immediate surroundings. Locked Storm Huts need Storm Hut Override Codes found in the snow.",
};

type Filter = { kind: "all" } | { kind: "map" | "event"; value: string };

function parseFilter(value: string): Filter {
  const [kind, ...rest] = value.split(":");
  return kind === "map" || kind === "event" ? { kind, value: rest.join(":") } : { kind: "all" };
}

function matchesFilter(event: EventTimer, filter: Filter): boolean {
  if (filter.kind === "all") return true;
  return filter.kind === "map" ? event.map === filter.value : event.name === filter.value;
}

const STATUS: Record<EventStatus, { section: string; label: string; detail: string; color: Color }> = {
  active: { section: "Active Now", label: "Active", detail: "ACTIVE NOW", color: Color.Green },
  upcoming: { section: "Starting Soon", label: "Soon", detail: "Starting soon", color: Color.Yellow },
  later: { section: "Later", label: "Later", detail: "Later", color: Color.SecondaryText },
  ended: { section: "Ended", label: "Ended", detail: "Ended", color: Color.SecondaryText },
};

function withStatus(event: EventTimer, now: number): EventWithStatus {
  const minutesUntil = Math.max(0, Math.ceil((event.startTime - now) / 60000));
  const status: EventStatus =
    now >= event.endTime
      ? "ended"
      : now >= event.startTime
        ? "active"
        : minutesUntil <= UPCOMING_WINDOW_MINUTES
          ? "upcoming"
          : "later";
  return { ...event, status, startDate: new Date(event.startTime), endDate: new Date(event.endTime), minutesUntil };
}

function timeUntil(event: EventWithStatus): string {
  if (event.status === "ended") return "Ended";
  return event.status === "active" ? "Active now!" : formatDuration(event.minutesUntil);
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}

function formatDateTime(date: Date): string {
  return date.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}

function EventActions({ event, onRefresh }: { event: EventWithStatus; onRefresh: () => void }) {
  const map = findMap(event.map);
  return (
    <>
      {map && <Action.OpenInBrowser title="Open Map" icon={Icon.Map} url={MetaForgeUrl.map(map.slug)} />}
      <Action.CopyToClipboard title="Copy Event Name" content={event.name} />
      <RefreshAction onRefresh={onRefresh} />
    </>
  );
}

function EventDetail({
  event: pushed,
  region,
  onRefresh,
}: {
  event: EventTimer;
  region?: string;
  onRefresh: () => void;
}) {
  // Recompute from the raw times so the status and countdown keep moving while the detail is open.
  const now = useNow();
  const event = withStatus(pushed, now);
  const status = STATUS[event.status];
  const markdown = `
# ${event.name}

![Icon](${event.icon})

**Map:** ${event.map}
${CONDITION_NOTES[event.name] ? `\n> ${CONDITION_NOTES[event.name]}\n` : ""}
---

## Event Time

| Start | End |
|-------|-----|
| ${formatDateTime(event.startDate)} | ${formatDateTime(event.endDate)} |

---

**Status:** ${status.detail}

${event.status === "upcoming" || event.status === "later" ? `**Starts in:** ${timeUntil(event)}` : ""}
`;

  return (
    <Detail
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Map" text={event.map} />
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item text={status.label} color={status.color} />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="Starts In" text={timeUntil(event)} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Start" text={formatDateTime(event.startDate)} />
          <Detail.Metadata.Label title="End" text={formatDateTime(event.endDate)} />
          {region && <Detail.Metadata.Label title="Schedule Region" text={region} />}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <EventActions event={event} onRefresh={onRefresh} />
        </ActionPanel>
      }
    />
  );
}

function accessoriesFor(event: EventWithStatus): List.Item.Accessory[] {
  switch (event.status) {
    case "active":
      return [{ tag: { value: "ACTIVE", color: Color.Green } }];
    case "upcoming":
      return [{ text: formatTime(event.startDate) }, { tag: { value: timeUntil(event), color: Color.Yellow } }];
    default:
      return [{ text: formatTime(event.startDate) }, { text: timeUntil(event) }];
  }
}

export default function EventTimers() {
  const [filterValue, setFilterValue] = useState<string>("all");
  const now = useNow();

  const { isLoading, data, revalidate } = useFetch<EventsScheduleResponse>(API.eventsSchedule, {
    keepPreviousData: true,
    failureToastOptions: loadFailure("events"),
  });

  const events = data?.data ?? [];
  const region = data?.region ? data.region.charAt(0).toUpperCase() + data.region.slice(1) : undefined;
  const maps = [...new Set(events.map((event) => event.map))].sort();
  const eventNames = [...new Set(events.map((event) => event.name))].sort();

  const groups = useMemo(() => {
    const filter = parseFilter(filterValue);
    const visible = events
      .filter((event) => event.endTime > now && matchesFilter(event, filter))
      .map((event) => withStatus(event, now))
      .sort((a, b) => a.startTime - b.startTime);
    return (Object.keys(STATUS) as EventStatus[]).map((status) => ({
      status,
      events: visible.filter((event) => event.status === status),
    }));
  }, [events, filterValue, now]);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search events..."
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by Map or Event" value={filterValue} onChange={setFilterValue}>
          <List.Dropdown.Item title="All Events" value="all" />
          <List.Dropdown.Section title="Maps">
            {maps.map((map) => (
              <List.Dropdown.Item key={map} title={map} value={`map:${map}`} />
            ))}
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Events">
            {eventNames.map((name) => (
              <List.Dropdown.Item key={name} title={name} value={`event:${name}`} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
      actions={
        <ActionPanel>
          <RefreshAction onRefresh={revalidate} />
        </ActionPanel>
      }
    >
      {groups.map(
        (group) =>
          group.events.length > 0 && (
            <List.Section key={group.status} title={STATUS[group.status].section}>
              {group.events.map((event) => (
                <List.Item
                  key={`${event.name}-${event.map}-${event.startTime}`}
                  icon={{ source: event.icon, fallback: Icon.Clock }}
                  title={event.name}
                  subtitle={event.map}
                  keywords={[event.map]}
                  accessories={accessoriesFor(event)}
                  actions={
                    <ActionPanel>
                      <Action.Push
                        title="View Details"
                        icon={Icon.Eye}
                        target={<EventDetail event={event} region={region} onRefresh={revalidate} />}
                      />
                      <EventActions event={event} onRefresh={revalidate} />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          ),
      )}
    </List>
  );
}
