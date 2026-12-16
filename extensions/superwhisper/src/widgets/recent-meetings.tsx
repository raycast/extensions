import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  LaunchType,
  Widget,
  launchCommand,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { isToday, isYesterday } from "date-fns";
import {
  CLI_DOCS_URL,
  CLI_INSTALL_COMMAND,
  CliNotFoundError,
  CliPathError,
  formatDuration,
  listMeetings,
  meetingDate,
  MeetingSummary,
  openSuperwhisper,
  readMeeting,
} from "../meetings";

const NEW_MEETING_ID = "new-meeting";

function openMeetings(meetingId?: string) {
  return launchCommand({
    name: "search-meetings",
    type: LaunchType.UserInitiated,
    context: meetingId ? { meetingId } : undefined,
  });
}

function when(meeting: MeetingSummary): string {
  const date = meetingDate(meeting);
  const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (isToday(date)) return time;
  if (isYesterday(date)) return `Yesterday ${time}`;
  return date.toLocaleDateString([], { day: "numeric", month: "short" });
}

async function copySummary(id: string) {
  const summary = (await readMeeting(id)).summary?.trim();
  if (!summary) throw new Error("This meeting has no summary yet.");
  await Clipboard.copy(summary);
  await showHUD("Copied Summary");
}

export default function RecentMeetings() {
  const { data, isLoading, error, revalidate } = useCachedPromise(() => listMeetings({ limit: 11 }), []);
  const retry = <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />;

  if (error instanceof CliNotFoundError) {
    return (
      <Widget.List
        isLoading={false}
        actions={
          <ActionPanel>
            <Action.CopyToClipboard title="Copy Install Command" content={CLI_INSTALL_COMMAND} />
            <Action.OpenInBrowser title="Open Install Guide" url={CLI_DOCS_URL} />
            {retry}
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Install the Superwhisper CLI" subtitle="It's needed to read your meetings." />
      </Widget.List>
    );
  }

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        error ? (
          <ActionPanel>
            {retry}
            {error instanceof CliPathError ? (
              <Action title="Choose Tool Location" icon={Icon.Gear} onAction={openExtensionPreferences} />
            ) : null}
          </ActionPanel>
        ) : (
          <ActionPanel>
            <Action title="Search Meetings" icon={Icon.MagnifyingGlass} onAction={() => openMeetings()} />
            <Action title="Open Superwhisper" icon={Icon.AppWindow} onAction={openSuperwhisper} />
          </ActionPanel>
        )
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn't Read Meetings" : "No Meetings Yet"}
        subtitle={error ? error.message : "Record one in Superwhisper"}
      />
      {data && data.length > 0 ? (
        <Widget.List.Item
          id={NEW_MEETING_ID}
          title="New Meeting"
          subtitle="Opens Superwhisper"
          icon={Icon.Plus}
          actions={
            <ActionPanel>
              <Action title="Open Superwhisper" icon={Icon.AppWindow} onAction={openSuperwhisper} />
            </ActionPanel>
          }
        />
      ) : null}
      {data?.map((meeting) => (
        <Widget.List.Item
          key={meeting.id}
          id={meeting.id}
          title={meeting.title || "Untitled Meeting"}
          icon={Icon.TwoPeople}
          accessories={[{ text: when(meeting), tooltip: formatDuration(meeting.durationMs) }]}
          actions={
            <ActionPanel>
              <Action title="Show Meeting" icon={Icon.Eye} onAction={() => openMeetings(meeting.id)} />
              <Action title="Copy Summary" icon={Icon.Clipboard} onAction={() => copySummary(meeting.id)} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
