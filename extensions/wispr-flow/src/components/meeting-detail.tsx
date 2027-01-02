import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Detail,
  Icon,
  Keyboard,
  Toast,
  confirmAlert,
  getPreferenceValues,
  openExtensionPreferences,
  showInFinder,
  showToast,
} from "@raycast/api";
import { usePromise, showFailureToast } from "@raycast/utils";
import { mkdir, writeFile } from "fs/promises";
import { join } from "path";
import { callTool } from "../mcp/client";
import {
  Meeting,
  formatDateTime,
  normalizeMeetingDetails,
} from "../mcp/normalize";
import { fetchFullTranscript } from "../mcp/transcript";

type LoadedTranscript = { text: string; complete: boolean; note?: string };

function slugify(text: string): string {
  return (
    text
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "meeting"
  );
}

function utcStamp(date: Date | undefined): string {
  return date ? date.toISOString() : "unknown";
}

/** Loads the whole transcript and reports progress in a toast. Returns undefined on failure. */
async function loadTranscriptWithToast(
  meetingId: string,
): Promise<LoadedTranscript | undefined> {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Loading transcript",
  });
  try {
    const result = await fetchFullTranscript(meetingId, (characters) => {
      toast.message = `${characters.toLocaleString()} characters`;
    });
    if (!result.text) {
      toast.style = Toast.Style.Failure;
      toast.title = "No transcript available";
      toast.message = result.note;
      return undefined;
    }
    toast.style = result.complete ? Toast.Style.Success : Toast.Style.Failure;
    toast.title = result.complete
      ? "Transcript loaded"
      : "Transcript only partly loaded";
    toast.message = result.complete ? undefined : result.note;
    return {
      text: result.text,
      complete: result.complete,
      note: result.note,
    };
  } catch (error) {
    await toast.hide();
    await showFailureToast(error, { title: "Could not load transcript" });
    return undefined;
  }
}

export function TranscriptView({ meeting }: { meeting: Meeting }) {
  const { data, isLoading, error } = usePromise(
    (meetingId: string) => fetchFullTranscript(meetingId),
    [meeting.id],
  );

  const body = error
    ? `**Could not load the transcript.** ${error.message}`
    : data?.text
      ? data.text
      : data
        ? (data.note ?? "No transcript is available for this meeting.")
        : "";
  const warning =
    data && data.text && !data.complete && data.note
      ? `\n\n> ${data.note}`
      : "";

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`${meeting.title} - transcript`}
      markdown={`# ${meeting.title}\n\n${body}${warning}`}
      actions={
        <ActionPanel>
          {data?.text && (
            <Action.CopyToClipboard
              title="Copy Transcript"
              icon={Icon.CopyClipboard}
              content={data.text}
            />
          )}
          {data?.text && (
            <Action.Paste
              title="Paste Transcript"
              icon={Icon.Clipboard}
              content={data.text}
            />
          )}
        </ActionPanel>
      }
    />
  );
}

async function saveTranscriptToFile(meeting: Meeting): Promise<void> {
  const { transcriptExportFolder } = getPreferenceValues<Preferences>();
  if (!transcriptExportFolder) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Choose a transcript folder first",
      message: "Set Transcript Export Folder in the extension preferences.",
      primaryAction: {
        title: "Open Preferences",
        onAction: () => openExtensionPreferences(),
      },
    });
    return;
  }
  const date = (meeting.start ?? new Date()).toISOString().slice(0, 10);
  const filename = `${date}_Wispr_${slugify(meeting.title)}_${meeting.id.slice(0, 8)}.md`;
  const path = join(transcriptExportFolder, filename);
  const loaded = await loadTranscriptWithToast(meeting.id);
  if (!loaded) return;

  let details: ReturnType<typeof normalizeMeetingDetails>;
  try {
    const detailsResult = await callTool("get_meeting", {
      meeting_id: meeting.id,
    });
    details = normalizeMeetingDetails(detailsResult.json, detailsResult.text);
  } catch (error) {
    await showFailureToast(error, { title: "Could not load meeting details" });
    return;
  }
  const lines = [
    `# ${meeting.title}`,
    "",
    `Start (UTC): ${utcStamp(meeting.start ?? details.start)}  End (UTC): ${utcStamp(meeting.end ?? details.end)}`,
  ];
  const link = meeting.shareLink ?? details.shareLink;
  if (link) lines.push(`Wispr share link: ${link}`);
  if (details.summary) lines.push("", "## Wispr summary", "", details.summary);
  lines.push("", "## Transcript", "");
  if (!loaded.complete) {
    lines.push(
      `> This is a partial transcript. ${loaded.note ?? "Wispr Flow did not return all of it."}`,
      "",
    );
  }
  lines.push(loaded.text, "");

  try {
    await mkdir(transcriptExportFolder, { recursive: true });
    const content = lines.join("\n");
    try {
      // "wx" fails when the file exists, so nothing is replaced unasked.
      await writeFile(path, content, { encoding: "utf8", flag: "wx" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const replace = await confirmAlert({
        title: "Replace the existing file?",
        message: `${filename} already exists in the transcript folder. Saving replaces it, including any edits you made.`,
        primaryAction: {
          title: "Replace",
          style: Alert.ActionStyle.Destructive,
        },
      });
      if (!replace) return;
      await writeFile(path, content, "utf8");
    }
    await showToast({
      style: Toast.Style.Success,
      title: loaded.complete ? "Transcript saved" : "Partial transcript saved",
      message: filename,
      primaryAction: {
        title: "Show in File Manager",
        onAction: () => showInFinder(path),
      },
    });
  } catch (error) {
    await showFailureToast(error, { title: "Could not save the transcript" });
  }
}

export default function MeetingDetail({ meeting }: { meeting: Meeting }) {
  const { data, isLoading } = usePromise(
    async (meetingId: string) => {
      const result = await callTool("get_meeting", { meeting_id: meetingId });
      return normalizeMeetingDetails(result.json, result.text);
    },
    [meeting.id],
  );

  const start = meeting.start ?? data?.start;
  const attendees = data?.attendees.length ? data.attendees : meeting.attendees;
  const link = data?.shareLink ?? meeting.shareLink;

  const sections: string[] = [`# ${meeting.title}`];
  if (start) sections.push(`_${formatDateTime(start)}_`);
  if (data?.summary ?? meeting.summary) {
    sections.push("## Summary", (data?.summary ?? meeting.summary) as string);
  }
  if (data?.notes) sections.push("## Notes", data.notes);
  if (!isLoading && !data?.summary && !data?.notes && !meeting.summary) {
    sections.push("_No summary or notes were returned for this meeting._");
  }

  const copyTranscript = async () => {
    const loaded = await loadTranscriptWithToast(meeting.id);
    if (loaded) await Clipboard.copy(loaded.text);
  };

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={meeting.title}
      markdown={sections.join("\n\n")}
      metadata={
        <Detail.Metadata>
          {start && (
            <Detail.Metadata.Label title="Date" text={formatDateTime(start)} />
          )}
          {attendees.length > 0 && (
            <Detail.Metadata.TagList title="Attendees">
              {attendees.map((name) => (
                <Detail.Metadata.TagList.Item key={name} text={name} />
              ))}
            </Detail.Metadata.TagList>
          )}
          {meeting.hasTranscript !== undefined && (
            <Detail.Metadata.Label
              title="Transcript"
              text={meeting.hasTranscript ? "Available" : "Not available"}
            />
          )}
          {link && (
            <Detail.Metadata.Link
              title="Wispr Flow"
              target={link}
              text="Open notes"
            />
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.Push
              title="Show Transcript"
              icon={Icon.Text}
              target={<TranscriptView meeting={meeting} />}
            />
            <Action
              title="Copy Full Transcript"
              icon={Icon.CopyClipboard}
              shortcut={Keyboard.Shortcut.Common.Copy}
              onAction={copyTranscript}
            />
            <Action
              title="Save Transcript to File"
              icon={Icon.SaveDocument}
              shortcut={Keyboard.Shortcut.Common.Save}
              onAction={() => saveTranscriptToFile(meeting)}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            {(data?.summary ?? meeting.summary) && (
              <Action.CopyToClipboard
                title="Copy Summary"
                icon={Icon.CopyClipboard}
                content={(data?.summary ?? meeting.summary) as string}
              />
            )}
            {data?.notes && (
              <Action.CopyToClipboard
                title="Copy Notes"
                icon={Icon.CopyClipboard}
                content={data.notes}
              />
            )}
            {link && (
              <Action.OpenInBrowser
                title="Open in Wispr Flow"
                icon={Icon.Globe}
                url={link}
              />
            )}
            {link && (
              <Action.CopyToClipboard
                title="Copy Share Link"
                icon={Icon.CopyClipboard}
                content={link}
              />
            )}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

export { saveTranscriptToFile };
