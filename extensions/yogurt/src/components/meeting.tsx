import {
  Action,
  ActionPanel,
  Clipboard,
  Detail,
  Icon,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback } from "react";
import { api, meetingMarkdown, type MeetingRow } from "../lib/meetings";
import { errorMessage } from "../lib/errors";
import { saveMarkdown } from "../lib/export";
import { useLoad } from "../lib/use-load";

export async function perform(action: () => Promise<unknown>) {
  try {
    await action();
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "The request failed.",
      message: errorMessage(error),
    });
  }
}

export function MeetingActions({ row }: { row: MeetingRow }) {
  return (
    <>
      <Action
        title="Copy Summary"
        icon={Icon.Clipboard}
        onAction={() =>
          perform(async () => {
            const meeting = await api.meeting(row.id);
            if (!meeting.summary?.trim()) {
              await showToast({ title: "This meeting has no summary yet." });
              return;
            }
            await Clipboard.copy(meeting.summary);
            await showToast({ title: "The summary was copied." });
          })
        }
      />
      <Action
        title="Copy Transcript"
        icon={Icon.Text}
        onAction={() =>
          perform(async () => {
            await Clipboard.copy(await api.transcript(row.id));
            await showToast({ title: "The transcript was copied." });
          })
        }
      />
      <Action
        title="Export as Markdown"
        icon={Icon.Download}
        onAction={() =>
          perform(async () => {
            await saveMarkdown(row.title, await api.markdown(row.id));
            await showToast({
              title: "The Markdown file was saved to Downloads.",
            });
          })
        }
      />
    </>
  );
}

export function MeetingPane({ id }: { id: string }) {
  const { value, error, loading } = useLoad(
    useCallback((signal) => api.meeting(id, signal), [id]),
  );
  return (
    <List.Item.Detail
      isLoading={loading}
      markdown={error ?? (value ? meetingMarkdown(value) : undefined)}
    />
  );
}

export function MeetingDetail({ row }: { row: MeetingRow }) {
  const { value, error, loading, reload } = useLoad(
    useCallback((signal) => api.meeting(row.id, signal), [row.id]),
  );
  return (
    <Detail
      isLoading={loading}
      markdown={error ?? (value ? meetingMarkdown(value) : undefined)}
      actions={
        <ActionPanel>
          {!error && <MeetingActions row={row} />}
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={reload}
          />
        </ActionPanel>
      }
    />
  );
}
