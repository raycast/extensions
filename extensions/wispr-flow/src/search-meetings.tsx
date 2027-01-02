import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import MeetingDetail, {
  TranscriptView,
  saveTranscriptToFile,
} from "./components/meeting-detail";
import { LoadFailedEmptyView } from "./components/load-failed-view";
import { callTool } from "./mcp/client";
import {
  Meeting,
  formatDay,
  formatTime,
  normalizeMeeting,
  parseList,
} from "./mcp/normalize";

export default function Command() {
  const [query, setQuery] = useState("");

  const { data, isLoading, pagination, error, revalidate } = useCachedPromise(
    (searchText: string) =>
      async ({ cursor }: { cursor?: string }) => {
        const result = await callTool("search_meetings", {
          query: searchText.trim() || undefined,
          cursor,
          limit: 25,
        });
        const page = parseList(result.json, ["meetings", "results", "items"]);
        return {
          data: page.items.map(normalizeMeeting),
          hasMore: page.hasMore,
          cursor: page.nextCursor,
        };
      },
    [query],
    { keepPreviousData: true },
  );

  const groups = useMemo(() => {
    const byDay = new Map<string, Meeting[]>();
    for (const meeting of data ?? []) {
      const key = formatDay(meeting.start);
      byDay.set(key, [...(byDay.get(key) ?? []), meeting]);
    }
    return [...byDay.entries()];
  }, [data]);

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search meetings by title, summary, notes or speaker"
      throttle
    >
      {error && !data?.length ? (
        <LoadFailedEmptyView
          title="Could not load meetings"
          error={error}
          onRetry={revalidate}
        />
      ) : (
        <List.EmptyView
          icon={Icon.Microphone}
          title="No meetings found"
          description="Search matches titles, summaries and notes. It does not match words spoken in the transcript."
        />
      )}
      {groups.map(([day, meetings]) => (
        <List.Section key={day} title={day}>
          {meetings.map((meeting) => (
            <List.Item
              key={meeting.id}
              title={meeting.title}
              subtitle={meeting.attendees.slice(0, 3).join(", ")}
              icon={meeting.hasTranscript ? Icon.Text : Icon.Document}
              accessories={[
                ...(meeting.hasTranscript
                  ? [{ icon: Icon.Waveform, tooltip: "Transcript available" }]
                  : []),
                { text: formatTime(meeting.start) },
              ]}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Open Meeting"
                    icon={Icon.Eye}
                    target={<MeetingDetail meeting={meeting} />}
                  />
                  <Action.Push
                    title="Show Transcript"
                    icon={Icon.Text}
                    target={<TranscriptView meeting={meeting} />}
                  />
                  <Action
                    title="Save Transcript to File"
                    icon={Icon.SaveDocument}
                    shortcut={Keyboard.Shortcut.Common.Save}
                    onAction={() => saveTranscriptToFile(meeting)}
                  />
                  {meeting.summary && (
                    <Action.CopyToClipboard
                      title="Copy Summary"
                      icon={Icon.CopyClipboard}
                      content={meeting.summary}
                    />
                  )}
                  {meeting.shareLink && (
                    <Action.OpenInBrowser
                      title="Open in Wispr Flow"
                      icon={Icon.Globe}
                      url={meeting.shareLink}
                    />
                  )}
                  {meeting.shareLink && (
                    <Action.CopyToClipboard
                      title="Copy Share Link"
                      icon={Icon.CopyClipboard}
                      content={meeting.shareLink}
                    />
                  )}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
