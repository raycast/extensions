import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import type { Standards } from "@standards/client";
import { useState } from "react";
import { glyph, tile } from "./icons";
import { loadFailed } from "./errors";
import { appUrl, standards } from "./lib";
import { LoadError } from "./load-error";
import { ask } from "./record-item";

type Meeting = Awaited<ReturnType<Standards["meetings"]["search"]>>["meetings"][number];
type Tab = "upcoming" | "past";

/** The meetings of one tab: next ones soonest first, past ones latest first. */
async function loadMeetings(tab: Tab) {
  const now = new Date().toISOString();
  const page = await standards().meetings.search(
    tab === "upcoming" ? { since: now, order: "asc", limit: 50 } : { before: now, order: "desc", limit: 50 },
  );
  return page.meetings;
}

const dayOf = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
const rangeOf = (m: Meeting) =>
  m.isAllDay ? "All day" : [m.startsAt, m.endsAt].flatMap((d) => (d ? [timeOf(d)] : [])).join(" - ");

const guestsOf = (m: Meeting) => m.participants.map((p) => p.name || p.address);

const hasTranscript = (m: Meeting) => m.transcriptSource !== null && m.recording.status === "completed";

/** Groups meetings under their day, keeping the order they come in. */
function byDay(meetings: Meeting[]) {
  const days = new Map<string, Meeting[]>();
  for (const m of meetings) {
    const day = m.startsAt ? dayOf(m.startsAt) : "No date";
    days.set(day, [...(days.get(day) ?? []), m]);
  }
  return [...days];
}

export default function Command() {
  const [tab, setTab] = useState<Tab>("upcoming");
  const [details, setDetails] = useState(false);
  const { data, isLoading, error, revalidate } = useCachedPromise(loadMeetings, [tab], {
    keepPreviousData: true,
    onError: loadFailed,
  });
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={details}
      searchBarPlaceholder="Filter meetings…"
      searchBarAccessory={
        <List.Dropdown tooltip="Meetings" value={tab} onChange={(v) => setTab(v as Tab)}>
          <List.Dropdown.Item title="Upcoming" value="upcoming" icon={glyph("calendar")} />
          <List.Dropdown.Item title="Past" value="past" icon={glyph("clock")} />
        </List.Dropdown>
      }
    >
      {error ? (
        <LoadError error={error} retry={revalidate} />
      ) : (
        <List.EmptyView
          icon={tile("calendar", "lagoon")}
          title={tab === "upcoming" ? "Nothing planned" : "No past meetings"}
        />
      )}
      {byDay(data ?? []).map(([day, meetings]) => (
        <List.Section key={day} title={day}>
          {meetings.map((m) => (
            <List.Item
              key={m.id}
              icon={tile("calendar", "lagoon")}
              title={m.title || "Untitled"}
              accessories={[
                ...(hasTranscript(m)
                  ? [
                      {
                        icon: { source: "icons/file-text.svg", tintColor: Color.Green },
                        tooltip: "Transcript available",
                      },
                    ]
                  : []),
                ...(guestsOf(m).length > 0
                  ? [
                      {
                        icon: { source: "icons/users.svg", tintColor: Color.SecondaryText },
                        text: String(guestsOf(m).length),
                        tooltip: guestsOf(m).join("\n"),
                      },
                    ]
                  : []),
                ...(m.conferenceJoinUrl ? [{ icon: { source: Icon.Video, tintColor: Color.SecondaryText } }] : []),
                { text: rangeOf(m) },
              ]}
              detail={
                <List.Item.Detail
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label title="Time" text={rangeOf(m)} />
                      <List.Item.Detail.Metadata.Label
                        title="Transcript"
                        text={hasTranscript(m) ? "Available" : "None"}
                        icon={hasTranscript(m) ? { source: "icons/file-text.svg", tintColor: Color.Green } : undefined}
                      />
                      <List.Item.Detail.Metadata.Separator />
                      <List.Item.Detail.Metadata.TagList title={`Invited (${guestsOf(m).length})`}>
                        {m.participants.map((p) => (
                          <List.Item.Detail.Metadata.TagList.Item
                            key={p.address}
                            text={p.name || p.address}
                            color={p.address === m.organizer?.address ? Color.Orange : undefined}
                          />
                        ))}
                      </List.Item.Detail.Metadata.TagList>
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <Action.OpenInBrowser
                    title="Open in Standards"
                    icon={glyph("arrow-up-right")}
                    url={appUrl(`/~/meeting/${m.id}`)}
                  />
                  <Action
                    title={details ? "Hide Details" : "Show Invitees and Transcript"}
                    icon={glyph("users")}
                    shortcut={{ modifiers: ["cmd"], key: "d" }}
                    onAction={() => setDetails(!details)}
                  />
                  {m.conferenceJoinUrl ? (
                    <Action.OpenInBrowser
                      title="Join Call"
                      icon={glyph("video")}
                      url={m.conferenceJoinUrl}
                      shortcut={{ modifiers: ["cmd"], key: "j" }}
                    />
                  ) : null}
                  <Action
                    title="Ask AI About This Meeting"
                    icon={glyph("sparkles")}
                    shortcut={{ modifiers: ["cmd"], key: "i" }}
                    onAction={() => ask(`Summarize the meeting “${m.title}” (id ${m.id}) and list the follow-ups.`)}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
