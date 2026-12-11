import { Action, ActionPanel, Clipboard, Color, Icon, List, showHUD, showToast, Toast, Keyboard } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { fetchMeetings, fetchMeetingSummary, fetchMeetingTranscript } from "@/entities/meeting/api";
import { formatActionItemsText, formatSummaryMarkdown, formatTranscriptText } from "@/entities/meeting/formatters";
import type { MeetingListItem } from "@/entities/meeting/types";
import { formatDurationMinutes, formatMeetingDate } from "@/shared/lib/format";
import { buildMeetingWebUrl } from "@/shared/lib/links";

type ScopeFilter = "all" | "mine";

export function SearchMeetingsView() {
  const [searchText, setSearchText] = useState("");
  const [scope, setScope] = useState<ScopeFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const {
    data: meetings,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    async (keyword: string, currentScope: ScopeFilter) =>
      fetchMeetings({
        keyword,
        mine: currentScope === "mine" ? true : undefined,
        limit: 30,
      }),
    [searchText, scope],
    {
      keepPreviousData: true,
      failureToastOptions: { title: "Failed to load meetings" },
    },
  );

  const { data: selectedSummary } = useCachedPromise(
    async (id: string) => fetchMeetingSummary(id),
    [selectedId ?? ""],
    {
      execute: Boolean(selectedId),
      keepPreviousData: false,
    },
  );

  async function handleCopyTranscript(meeting: MeetingListItem) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Fetching transcript..." });
    try {
      const transcript = await fetchMeetingTranscript(meeting.id);
      const formatted = transcript ? formatTranscriptText(transcript) : "";
      if (!formatted) {
        toast.style = Toast.Style.Failure;
        toast.title = "No transcript text available";
        return;
      }
      await Clipboard.copy(formatted);
      toast.hide();
      await showHUD("Copied full transcript");
    } catch (err) {
      await showFailureToast(err, { title: "Failed to copy transcript" });
    }
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail
      searchBarPlaceholder="Search Fireflies meetings..."
      onSearchTextChange={setSearchText}
      onSelectionChange={(id) => setSelectedId(id)}
      throttle
      searchBarAccessory={
        <List.Dropdown tooltip="Filter meetings" value={scope} onChange={(value) => setScope(value as ScopeFilter)}>
          <List.Dropdown.Item title="All Accessible Meetings" value="all" icon={Icon.Globe} />
          <List.Dropdown.Item title="My Meetings Only" value="mine" icon={Icon.Person} />
        </List.Dropdown>
      }
    >
      {!isLoading && error && (meetings ?? []).length === 0 ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Failed to load meetings"
          description={error.message || "An unexpected error occurred while fetching meetings."}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
            </ActionPanel>
          }
        />
      ) : !isLoading ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={searchText ? "No matching meetings" : "No meetings found"}
          description={
            searchText
              ? `Try a different keyword instead of "${searchText}".`
              : "Your Fireflies meetings will appear here."
          }
        />
      ) : null}
      {(meetings ?? []).map((meeting) => {
        const isSelected = selectedId === meeting.id;
        const fullSummary = isSelected ? selectedSummary?.summary : undefined;
        const duration = formatDurationMinutes(meeting.duration);
        const meetingUrl = buildMeetingWebUrl(meeting.id);
        const markdown = formatSummaryMarkdown({
          title: meeting.title,
          summary: meeting.summary,
          fullSummary,
        });
        const actionItems = formatActionItemsText(fullSummary ?? meeting.summary);
        const attendees = (meeting.meeting_attendees ?? [])
          .map((a) => a.displayName || a.email)
          .filter((value): value is string => Boolean(value));

        return (
          <List.Item
            key={meeting.id}
            id={meeting.id}
            title={meeting.title || "Untitled Meeting"}
            subtitle={duration || undefined}
            accessories={[{ text: formatMeetingDate(meeting.dateString) }]}
            detail={
              <List.Item.Detail
                markdown={markdown}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Date" text={formatMeetingDate(meeting.dateString)} />
                    {duration ? <List.Item.Detail.Metadata.Label title="Duration" text={duration} /> : null}
                    {meeting.organizer_email ? (
                      <List.Item.Detail.Metadata.Label title="Organizer" text={meeting.organizer_email} />
                    ) : null}
                    {attendees.length > 0 ? (
                      <List.Item.Detail.Metadata.TagList title="Attendees">
                        {attendees.slice(0, 6).map((attendee) => (
                          <List.Item.Detail.Metadata.TagList.Item key={attendee} text={attendee} color={Color.Blue} />
                        ))}
                      </List.Item.Detail.Metadata.TagList>
                    ) : null}
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.OpenInBrowser title="Open in Fireflies" url={meetingUrl} />
                  <Action.CopyToClipboard
                    title="Copy Summary"
                    content={markdown}
                    shortcut={{ modifiers: ["cmd"], key: "c" }}
                  />
                  {actionItems ? (
                    <Action.CopyToClipboard
                      title="Copy Action Items"
                      content={actionItems}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                    />
                  ) : null}
                  <Action
                    title="Copy Full Transcript"
                    icon={Icon.Document}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
                    onAction={() => void handleCopyTranscript(meeting)}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action.CopyToClipboard
                    title="Copy Meeting Link"
                    content={meetingUrl}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
                  />
                  <Action
                    title="Refresh Meetings"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={() => void revalidate()}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
