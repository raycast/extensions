import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Icon,
  LaunchProps,
  List,
  openExtensionPreferences,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { format, formatDistanceToNowStrict } from "date-fns";
import { useState } from "react";
import {
  CLI_DOCS_URL,
  CLI_INSTALL_COMMAND,
  CliNotFoundError,
  CliPathError,
  formatDuration,
  formatTranscript,
  meetingDate,
  MeetingSummary,
  openSuperwhisper,
  readMeeting,
  searchMeetings,
  speakerNames,
} from "./meetings";

type LaunchContext = { meetingId?: string };

export default function Command(props: LaunchProps<{ launchContext?: LaunchContext }>) {
  const [searchText, setSearchText] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(props.launchContext?.meetingId ?? null);

  const { data, isLoading, error, revalidate } = useCachedPromise(
    (text: string) => searchMeetings(text, { limit: 100 }),
    [searchText],
    {
      keepPreviousData: true,
      // The empty views below explain every failure, so a toast would say it twice.
      onError: () => undefined,
    },
  );

  if (error instanceof CliNotFoundError) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Terminal}
          title="Install the Superwhisper CLI"
          description="Meetings are read with the Superwhisper command-line tool. Install it, then try again."
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Install Command" content={CLI_INSTALL_COMMAND} />
              <Action.OpenInBrowser title="Open Install Guide" url={CLI_DOCS_URL} />
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Choose Tool Location" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={(data?.length ?? 0) > 0}
      filtering={false}
      throttle
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search titles, summaries, notes and speakers"
      selectedItemId={searchText ? undefined : props.launchContext?.meetingId}
      onSelectionChange={setSelectedId}
    >
      {error ? (
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="Couldn't Read Meetings"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              {error instanceof CliPathError ? (
                <Action title="Choose Tool Location" icon={Icon.Gear} onAction={openExtensionPreferences} />
              ) : null}
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Calendar}
          title={searchText ? "No Matching Meetings" : "No Meetings Yet"}
          description={searchText ? undefined : "Record a meeting in Superwhisper and it appears here."}
          actions={
            <ActionPanel>
              <Action title="Open Superwhisper" icon={Icon.AppWindow} onAction={openSuperwhisper} />
            </ActionPanel>
          }
        />
      )}
      {data?.map((meeting) => (
        <MeetingItem key={meeting.id} meeting={meeting} isSelected={meeting.id === selectedId} />
      ))}
    </List>
  );
}

function MeetingItem({ meeting, isSelected }: { meeting: MeetingSummary; isSelected: boolean }) {
  const date = meetingDate(meeting);
  const { data: detail, isLoading } = useCachedPromise(readMeeting, [meeting.id], { execute: isSelected });
  const people = speakerNames(meeting);
  const summary = detail?.summary?.trim();
  const notes = detail?.privateNotes?.trim();

  const markdown = [
    `# ${meeting.title || "Untitled Meeting"}`,
    summary || (isLoading ? "" : "_No summary yet._"),
    notes ? `## Private Notes\n\n${notes}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <List.Item
      id={meeting.id}
      icon={Icon.TwoPeople}
      title={meeting.title || "Untitled Meeting"}
      accessories={[{ text: formatDistanceToNowStrict(date, { addSuffix: true }), tooltip: format(date, "PPpp") }]}
      detail={
        <List.Item.Detail
          isLoading={isLoading}
          markdown={markdown}
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.Label title="Date" text={format(date, "PPp")} />
              <List.Item.Detail.Metadata.Label title="Duration" text={formatDuration(meeting.durationMs)} />
              {people.length > 0 ? (
                <List.Item.Detail.Metadata.TagList title="People">
                  {people.map((name) => (
                    <List.Item.Detail.Metadata.TagList.Item key={name} text={name} />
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
            {summary ? (
              <>
                <Action.CopyToClipboard title="Copy Summary" content={summary} />
                <Action.Paste title="Paste Summary" content={summary} />
              </>
            ) : null}
            <Action
              title="Copy Transcript"
              icon={Icon.Text}
              shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
              onAction={() => copyTranscript(meeting.id)}
            />
            {notes ? (
              <Action.CopyToClipboard
                title="Copy Private Notes"
                content={notes}
                shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
              />
            ) : null}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Open Superwhisper"
              icon={Icon.AppWindow}
              shortcut={{ modifiers: ["cmd"], key: "o" }}
              onAction={openSuperwhisper}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

async function copyTranscript(id: string) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Reading transcript" });
  try {
    const transcript = formatTranscript(await readMeeting(id, { transcript: true }));
    if (!transcript) {
      toast.style = Toast.Style.Failure;
      toast.title = "This meeting has no transcript";
      return;
    }
    await Clipboard.copy(transcript);
    await toast.hide();
    await showHUD("Copied Transcript");
  } catch (error) {
    await toast.hide();
    await showFailureToast(error, { title: "Couldn't read transcript" });
  }
}
