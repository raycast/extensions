import { Action, ActionPanel, Icon, List, showHUD } from "@raycast/api";
import { useCallback } from "react";
import { api, dateLabel, markdownText } from "./lib/meetings";
import { useLoad } from "./lib/use-load";
import { MeetingDetail, perform } from "./components/meeting";

export default function UpcomingMeetings() {
  const { value, error, loading, reload } = useLoad(
    useCallback((signal) => api.upcoming(signal), []),
  );
  return (
    <List
      isLoading={loading}
      isShowingDetail={!!value?.length}
      navigationTitle="Upcoming Meetings"
      searchBarPlaceholder="Filter upcoming meetings"
      actions={
        <ActionPanel>
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={reload}
          />
        </ActionPanel>
      }
    >
      <List.EmptyView
        icon="icon.png"
        title={
          loading
            ? "Yogurt is reading your calendar."
            : error
              ? "Your calendar is unavailable."
              : "No meetings are coming up today or tomorrow."
        }
        description={error}
      />
      {value?.map((event) => (
        <List.Item
          key={event.event_id}
          title={event.title || "Untitled meeting"}
          icon={Icon.Calendar}
          accessories={[{ text: dateLabel(event.start) }]}
          detail={
            <List.Item.Detail
              markdown={`# ${markdownText(event.title)}\n\n${dateLabel(event.start)} – ${dateLabel(event.end)}\n\n${markdownText(event.calendar ?? "")}\n\n${event.attendees.map((person) => markdownText(person.name || person.email || "")).join(", ") || "No attendees were listed."}${event.meeting_id ? "\n\nThis event already has meeting notes." : ""}`}
            />
          }
          actions={
            <ActionPanel>
              {event.meeting_id ? (
                <Action.Push
                  title="View Notes"
                  icon={Icon.Document}
                  target={
                    <MeetingDetail
                      row={{
                        id: event.meeting_id,
                        title: event.title,
                        start: event.start,
                      }}
                    />
                  }
                />
              ) : (
                <Action
                  title="Start Recording"
                  icon={Icon.Microphone}
                  onAction={() =>
                    perform(async () => {
                      await showHUD(
                        await api.recording("start", event.event_id),
                      );
                      reload();
                    })
                  }
                />
              )}
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                onAction={reload}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
