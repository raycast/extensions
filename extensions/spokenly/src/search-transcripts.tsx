import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  Keyboard,
  List,
  trash,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { existsSync } from "node:fs";
import { listHistory, type HistoryEntry } from "./lib/history";
import { modelLabel } from "./lib/models";
import { openSpokenlyURL } from "./lib/urls";

function formatDuration(seconds: number): string {
  if (seconds < 60) return seconds.toFixed(1) + "s";
  const rounded = Math.round(seconds);
  return Math.floor(rounded / 60) + "m " + (rounded % 60) + "s";
}

function previewText(text: string): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > 80 ? oneLine.slice(0, 80) + "…" : oneLine;
}

function plainMarkdown(text: string): string {
  return text.replace(/[\\\x60*_{}[\]()#+.!<>|-]/g, "\\$&");
}

async function loadHistory() {
  return listHistory();
}

export default function SearchTranscripts() {
  const {
    isLoading,
    data: entries = [],
    revalidate,
    error,
  } = usePromise(loadHistory, [], { onError: () => undefined });

  async function handleDelete(entry: HistoryEntry) {
    if (
      !(await confirmAlert({
        title: "Move this transcript to Trash?",
        message:
          "The transcript and its saved recording will move to the Trash.",
        primaryAction: {
          title: "Move to Trash",
          style: Alert.ActionStyle.Destructive,
        },
      }))
    )
      return;
    try {
      const paths = [entry.jsonPath, entry.audioPath].filter((path) =>
        existsSync(path),
      );
      if (paths.length) await trash(paths);
      await revalidate();
    } catch (failure) {
      await showFailureToast(failure, {
        title: "Could not move transcript to Trash",
      });
    }
  }

  const historyActions = (
    <>
      <Action
        title="Open History in Spokenly"
        icon={Icon.Clock}
        onAction={() =>
          openSpokenlyURL("spokenly://tab/history").catch((error) =>
            showFailureToast(error, { title: "Could not open Spokenly" }),
          )
        }
      />
      <Action
        title="Refresh History"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </>
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail
      searchBarPlaceholder="Search transcripts, modes, or models…"
    >
      {!entries.length && !isLoading && (
        <List.EmptyView
          title={
            error ? "Could Not Read Spokenly History" : "No Saved Transcripts"
          }
          description={
            error?.message ??
            "Record a dictation or check the history retention settings in Spokenly."
          }
          icon={Icon.Waveform}
          actions={<ActionPanel>{historyActions}</ActionPanel>}
        />
      )}
      {entries.map((entry) => {
        const title =
          entry.title ||
          previewText(entry.text) ||
          (entry.isError ? "Failed Transcript" : "Empty Transcript");
        const model = entry.modelId ? modelLabel(entry.modelId) : "";
        const hasAudio = existsSync(entry.audioPath);
        const markdown = entry.isError
          ? "_This recording failed to transcribe._"
          : plainMarkdown(entry.text) || "_Empty transcript_";

        return (
          <List.Item
            key={entry.jsonPath}
            title={title}
            keywords={[entry.text, entry.modeName ?? "", model]}
            icon={
              entry.isError
                ? { source: Icon.ExclamationMark, tintColor: Color.Red }
                : Icon.Waveform
            }
            accessories={[{ date: entry.date }]}
            detail={
              <List.Item.Detail
                markdown={markdown}
                metadata={
                  <List.Item.Detail.Metadata>
                    {entry.modeName && (
                      <List.Item.Detail.Metadata.Label
                        title="Mode"
                        text={entry.modeName}
                      />
                    )}
                    {model && (
                      <List.Item.Detail.Metadata.Label
                        title="Speech Model"
                        text={model}
                      />
                    )}
                    {entry.hadAIEdit && (
                      <List.Item.Detail.Metadata.Label
                        title="AI Editing"
                        text="Applied"
                      />
                    )}
                    {entry.duration !== null && (
                      <List.Item.Detail.Metadata.Label
                        title="Audio Length"
                        text={formatDuration(entry.duration)}
                      />
                    )}
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  {entry.text && (
                    <Action.CopyToClipboard
                      title="Copy Transcript"
                      content={entry.text}
                    />
                  )}
                  {entry.text && (
                    <Action.Paste
                      title="Paste Transcript"
                      content={entry.text}
                      shortcut={{ modifiers: ["cmd"], key: "return" }}
                    />
                  )}
                  {entry.rawText && entry.rawText !== entry.text && (
                    <Action.CopyToClipboard
                      title="Copy Raw Transcript"
                      content={entry.rawText}
                    />
                  )}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  {hasAudio && (
                    <Action.ShowInFinder
                      title="Reveal Recording in Finder"
                      path={entry.audioPath}
                    />
                  )}
                  {hasAudio && (
                    <Action.CopyToClipboard
                      title="Copy Recording File"
                      content={{ file: entry.audioPath }}
                    />
                  )}
                  {hasAudio && (
                    <Action.CopyToClipboard
                      title="Copy Recording Path"
                      content={entry.audioPath}
                    />
                  )}
                  <Action.ShowInFinder
                    title="Reveal JSON in Finder"
                    path={entry.jsonPath}
                  />
                  {historyActions}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    title="Delete Transcript"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={() => handleDelete(entry)}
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
