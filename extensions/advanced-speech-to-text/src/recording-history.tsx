import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Color,
  Icon,
  Keyboard,
  LaunchType,
  List,
  Toast,
  confirmAlert,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
  showToast,
  trash,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useState } from "react";
import { TEMP_DIRECTORY } from "./constants";
import { PolishMode, polishTranscriptWithGemini } from "./lib/gemini-polish";
import { resetOverlayPosition } from "./lib/helper-client";
import { clearHistory, deleteHistoryItem, loadHistory, updateHistoryItemCleanText } from "./lib/history";
import { DictationHistoryItem } from "./lib/types";
import { TranscriptionFile } from "./types";
import { cleanupTempFiles, listAudioFiles } from "./utils/audio";
import { transcribeAudio } from "./utils/openai";
import { formatDuration, formatFileSize } from "./utils/time";

type UnifiedHistoryEntry =
  | { kind: "gemini"; sortTimeMs: number; item: DictationHistoryItem }
  | { kind: "openai"; sortTimeMs: number; file: TranscriptionFile };

function formatMsDuration(durationMs: number): string {
  const totalSec = Math.max(1, Math.round(durationMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

function formatStyleLabel(style: string): { label: string; color: Color } {
  switch (style) {
    case "agent_prompt":
      return { label: "Agent Prompt", color: Color.Purple };
    case "bullets":
      return { label: "Bullet List", color: Color.Blue };
    case "verbatim":
      return { label: "Verbatim", color: Color.SecondaryText };
    case "smart":
    default:
      return { label: "Smart Clean", color: Color.Green };
  }
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function buildGeminiDetailMarkdown(item: DictationHistoryItem): string {
  const clean = item.cleanText.trim();
  const raw = item.rawText.trim();
  const differed = raw.length > 0 && raw !== clean;

  if (!differed) {
    return `### ✨ Clean Version\n\n${clean}`;
  }

  return `### ✨ Clean Version\n\n${clean}\n\n---\n\n### 🎙️ Raw Spoken Transcript\n\n> ${raw.replace(/\n/g, "\n> ")}`;
}

async function fetchCombinedHistory(): Promise<{
  geminiItems: DictationHistoryItem[];
  audioFiles: TranscriptionFile[];
}> {
  const [geminiItems, audioFiles] = await Promise.all([loadHistory(), listAudioFiles(TEMP_DIRECTORY)]);
  return { geminiItems, audioFiles };
}

export default function RecordingHistory() {
  const prefs = getPreferenceValues<Preferences>();
  const { data, isLoading, error, revalidate } = usePromise(fetchCombinedHistory, []);
  const [filterMode, setFilterMode] = useState<string>("all");
  const [transcribingFiles, setTranscribingFiles] = useState<Set<string>>(new Set());
  const [transcribedOverrides, setTranscribedOverrides] = useState<
    Record<string, { transcription: string; wordCount: number }>
  >({});

  useEffect(() => {
    cleanupTempFiles().catch(() => {
      // Best-effort temp cleanup
    });
  }, []);

  const entries = useMemo<UnifiedHistoryEntry[]>(() => {
    const geminiEntries: UnifiedHistoryEntry[] = (data?.geminiItems ?? []).map((item) => {
      const parsed = Date.parse(item.createdAt);
      return {
        kind: "gemini",
        sortTimeMs: Number.isNaN(parsed) ? 0 : parsed,
        item,
      };
    });

    const openaiEntries: UnifiedHistoryEntry[] = (data?.audioFiles ?? []).map((rawFile) => {
      const override = transcribedOverrides[rawFile.id];
      const file = override
        ? { ...rawFile, transcription: override.transcription, wordCount: override.wordCount }
        : rawFile;
      return {
        kind: "openai",
        sortTimeMs: file.recordedAt.getTime(),
        file,
      };
    });

    let combined = [...geminiEntries, ...openaiEntries];
    if (filterMode === "gemini") {
      combined = geminiEntries;
    } else if (filterMode === "cleaned_diff") {
      combined = geminiEntries.filter(
        (entry) => entry.kind === "gemini" && entry.item.rawText.trim() !== entry.item.cleanText.trim(),
      );
    } else if (filterMode === "openai") {
      combined = openaiEntries;
    }

    return combined.sort((a, b) => b.sortTimeMs - a.sortTimeMs);
  }, [data, filterMode, transcribedOverrides]);

  const handleStartLiveDictation = useCallback(async () => {
    try {
      await launchCommand({
        name: "toggle-dictate",
        type: LaunchType.UserInitiated,
      });
    } catch (err) {
      await showFailureToast(err, { title: "Could not start Toggle Live Glass Dictate" });
    }
  }, []);

  const handleStartOpenAIDictation = useCallback(async () => {
    try {
      await launchCommand({
        name: "dictate",
        type: LaunchType.UserInitiated,
      });
    } catch (err) {
      await showFailureToast(err, { title: "Could not open Dictate" });
    }
  }, []);

  const handlePolish = useCallback(
    async (item: DictationHistoryItem, mode: PolishMode) => {
      if (!prefs.geminiApiKey?.trim()) {
        await showFailureToast("Paste your Google Gemini API key in extension preferences.", {
          title: "Google Gemini API Key Required",
          primaryAction: {
            title: "Open Extension Preferences",
            onAction: () => openExtensionPreferences(),
          },
        });
        return;
      }

      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Polishing transcript with Gemini…",
      });

      try {
        const source = item.rawText.trim() || item.cleanText.trim();
        const polished = await polishTranscriptWithGemini({
          apiKey: prefs.geminiApiKey,
          sourceText: source,
          mode,
          customVocabulary: prefs.customVocabulary,
        });

        const nextStyle = mode === "agent_prompt" ? "agent_prompt" : mode === "bullets" ? "bullets" : "smart";
        await updateHistoryItemCleanText(item.id, polished, nextStyle);
        await revalidate();

        toast.style = Toast.Style.Success;
        toast.title = "Updated Clean Version";
      } catch (err) {
        await toast.hide();
        await showFailureToast(err, { title: "Could not polish dictation" });
      }
    },
    [prefs.customVocabulary, prefs.geminiApiKey, revalidate],
  );

  const handleDeleteGeminiItem = useCallback(
    async (id: string) => {
      if (
        !(await confirmAlert({
          title: "Delete Dictation?",
          message: "This permanently deletes this dictation from local history.",
          primaryAction: {
            title: "Delete",
            style: Alert.ActionStyle.Destructive,
          },
        }))
      ) {
        return;
      }

      try {
        await deleteHistoryItem(id);
        await revalidate();
        await showToast({ style: Toast.Style.Success, title: "Deleted dictation" });
      } catch (err) {
        await showFailureToast(err, { title: "Could not delete dictation" });
      }
    },
    [revalidate],
  );

  const handleClearGeminiHistory = useCallback(async () => {
    if (
      !(await confirmAlert({
        title: "Clear Live Dictation History?",
        message: "This permanently deletes all saved live clean and raw dictations from local storage.",
        primaryAction: {
          title: "Clear All",
          style: Alert.ActionStyle.Destructive,
        },
      }))
    ) {
      return;
    }

    try {
      await clearHistory();
      await revalidate();
      await showToast({
        style: Toast.Style.Success,
        title: "Cleared live dictation history",
      });
    } catch (err) {
      await showFailureToast(err, { title: "Could not clear dictation history" });
    }
  }, [revalidate]);

  const handleResetOverlayPosition = useCallback(async () => {
    try {
      await resetOverlayPosition();
      await showToast({
        style: Toast.Style.Success,
        title: "Reset glass overlay position",
      });
    } catch (err) {
      await showFailureToast(err, { title: "Could not reset overlay position" });
    }
  }, []);

  const handleTranscribeOpenAIFile = useCallback(
    async (file: TranscriptionFile) => {
      if (transcribingFiles.has(file.id)) {
        return;
      }

      setTranscribingFiles((prev) => new Set(prev).add(file.id));
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Transcribing audio",
        message: file.fileName,
      });

      try {
        const transcription = await transcribeAudio(file.filePath);
        const wordCount = countWords(transcription);

        setTranscribedOverrides((prev) => ({
          ...prev,
          [file.id]: { transcription, wordCount },
        }));

        await Clipboard.copy(transcription);
        toast.style = Toast.Style.Success;
        toast.title = "Transcription complete";
        toast.message = "Text copied to clipboard";
      } catch (err) {
        await toast.hide();
        await showFailureToast(err, { title: "Transcription failed" });
      } finally {
        setTranscribingFiles((prev) => {
          const next = new Set(prev);
          next.delete(file.id);
          return next;
        });
      }
    },
    [transcribingFiles],
  );

  const handleTrashAudioFile = useCallback(
    async (file: TranscriptionFile) => {
      if (
        !(await confirmAlert({
          title: "Move Recording to Trash?",
          message: `Move "${file.fileName}" to Trash?`,
          primaryAction: {
            title: "Move to Trash",
            style: Alert.ActionStyle.Destructive,
          },
        }))
      ) {
        return;
      }

      try {
        await trash(file.filePath);
        await revalidate();
        await showToast({ style: Toast.Style.Success, title: "Moved recording to Trash" });
      } catch (err) {
        await showFailureToast(err, { title: "Could not delete audio file" });
      }
    },
    [revalidate],
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={!error && entries.length > 0}
      searchBarPlaceholder="Search live dictations and audio recordings…"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Recording Source" value={filterMode} onChange={setFilterMode}>
          <List.Dropdown.Item title="All Dictations & Recordings" value="all" />
          <List.Dropdown.Item title="Live Glass Dictations (Gemini)" value="gemini" />
          <List.Dropdown.Item title="Filler Words Cleaned" value="cleaned_diff" />
          <List.Dropdown.Item title="Audio File Recordings (OpenAI)" value="openai" />
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Load Recording History"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : !isLoading && entries.length === 0 ? (
        <List.EmptyView
          icon={Icon.Microphone}
          title="No Dictations or Recordings Yet"
          description="Use Toggle Live Glass Dictate (Gemini) or Dictate (OpenAI) to capture speech."
          actions={
            <ActionPanel>
              <Action
                title="Start Live Glass Dictate (Gemini)"
                icon={Icon.Microphone}
                onAction={handleStartLiveDictation}
              />
              <Action title="Open Dictate (OpenAI)" icon={Icon.SpeechBubble} onAction={handleStartOpenAIDictation} />
              <Action title="Refresh List" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        entries.map((entry) => {
          if (entry.kind === "gemini") {
            const item = entry.item;
            const badge = formatStyleLabel(item.cleanupStyle);
            const createdDate = new Date(item.createdAt);
            const rawWords = countWords(item.rawText);
            const cleanWords = item.wordCount || countWords(item.cleanText);
            const fillerDelta = Math.max(0, rawWords - cleanWords);
            const didPolishText = item.rawText.trim() !== item.cleanText.trim();
            const pasteCleanContent =
              (prefs.appendTrailingSpace ?? true) ? `${item.cleanText.trim()} ` : item.cleanText.trim();
            const keywords = Array.from(
              new Set(
                `${item.cleanText} ${item.rawText}`
                  .toLowerCase()
                  .split(/\s+/)
                  .filter((w) => w.length > 2),
              ),
            ).slice(0, 80);

            return (
              <List.Item
                key={`gemini-${item.id}`}
                icon={{ source: Icon.Stars, tintColor: badge.color }}
                title={item.cleanText.replace(/\s+/g, " ").slice(0, 76)}
                keywords={keywords}
                accessories={[{ tag: { value: `${cleanWords}w`, color: badge.color } }]}
                detail={
                  <List.Item.Detail
                    markdown={buildGeminiDetailMarkdown(item)}
                    metadata={
                      <List.Item.Detail.Metadata>
                        <List.Item.Detail.Metadata.TagList title="Mode">
                          <List.Item.Detail.Metadata.TagList.Item text={badge.label} color={badge.color} />
                          {fillerDelta > 0 ? (
                            <List.Item.Detail.Metadata.TagList.Item
                              text={`-${fillerDelta} words cleaned`}
                              color={Color.Orange}
                            />
                          ) : didPolishText ? (
                            <List.Item.Detail.Metadata.TagList.Item text="Self-corrected" color={Color.Blue} />
                          ) : null}
                        </List.Item.Detail.Metadata.TagList>
                        <List.Item.Detail.Metadata.Label title="Engine" text="Google Gemini Live" />
                        <List.Item.Detail.Metadata.Label title="Clean Words" text={`${cleanWords} words`} />
                        <List.Item.Detail.Metadata.Label
                          title="Audio Duration"
                          text={formatMsDuration(item.durationMs)}
                        />
                        <List.Item.Detail.Metadata.Label
                          title="Recorded"
                          text={Number.isNaN(createdDate.getTime()) ? item.createdAt : createdDate.toLocaleString()}
                        />
                      </List.Item.Detail.Metadata>
                    }
                  />
                }
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Clean Version">
                      <Action.Paste title="Paste Clean Version" icon={Icon.Pencil} content={pasteCleanContent} />
                      <Action.CopyToClipboard
                        title="Copy Clean Version"
                        icon={Icon.Clipboard}
                        content={item.cleanText}
                      />
                    </ActionPanel.Section>

                    <ActionPanel.Section title="Raw Spoken Version">
                      <Action.Paste
                        title="Paste Raw Spoken Version"
                        icon={Icon.Pencil}
                        content={item.rawText}
                        shortcut={{ modifiers: ["opt"], key: "return" }}
                      />
                      <Action.CopyToClipboard
                        title="Copy Raw Spoken Version"
                        icon={Icon.Clipboard}
                        content={item.rawText}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    </ActionPanel.Section>

                    <ActionPanel.Section title="AI Re-Polish (Gemini)">
                      <ActionPanel.Submenu
                        title="Re-Polish Clean Version…"
                        icon={Icon.Wand}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                      >
                        <Action
                          title="Smart Clean (Remove Filler Words)"
                          icon={Icon.Stars}
                          onAction={() => handlePolish(item, "clean")}
                        />
                        <Action
                          title="Crisp AI Agent Prompt"
                          icon={Icon.Terminal}
                          onAction={() => handlePolish(item, "agent_prompt")}
                        />
                        <Action
                          title="Concise Bullet List"
                          icon={Icon.BulletPoints}
                          onAction={() => handlePolish(item, "bullets")}
                        />
                      </ActionPanel.Submenu>
                    </ActionPanel.Section>

                    <ActionPanel.Section title="Manage">
                      <Action
                        title="Start Live Glass Dictate"
                        icon={Icon.Microphone}
                        shortcut={Keyboard.Shortcut.Common.New}
                        onAction={handleStartLiveDictation}
                      />
                      <Action
                        title="Refresh List"
                        icon={Icon.ArrowClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={revalidate}
                      />
                      <Action
                        title="Reset Overlay Position to Center"
                        icon={Icon.AppWindow}
                        onAction={handleResetOverlayPosition}
                      />
                      <Action
                        title="Delete Dictation"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={() => handleDeleteGeminiItem(item.id)}
                      />
                      <Action
                        title="Clear Live Dictation History"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.RemoveAll}
                        onAction={handleClearGeminiHistory}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          }

          const file = entry.file;
          const isTranscribing = transcribingFiles.has(file.id);

          return (
            <List.Item
              key={`openai-${file.id}`}
              icon={
                isTranscribing
                  ? { source: Icon.Clock, tintColor: Color.Blue }
                  : file.transcription
                    ? { source: Icon.CheckCircle, tintColor: Color.Green }
                    : { source: Icon.Microphone, tintColor: Color.SecondaryText }
              }
              title={file.fileName}
              accessories={[
                {
                  text: isTranscribing ? "Transcribing…" : file.transcription ? "Transcribed" : "Audio",
                },
              ]}
              detail={
                <List.Item.Detail
                  markdown={
                    file.transcription
                      ? `## Recording Transcription\n\n${file.transcription}`
                      : "_Run **Transcribe Audio** to generate a transcript with OpenAI._"
                  }
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label title="Engine" text="OpenAI Audio" />
                      <List.Item.Detail.Metadata.Label title="File" text={file.fileName} />
                      <List.Item.Detail.Metadata.Label title="Duration" text={formatDuration(file.duration)} />
                      <List.Item.Detail.Metadata.Label title="Size" text={formatFileSize(file.sizeInBytes)} />
                      <List.Item.Detail.Metadata.Label title="Recorded" text={file.recordedAt.toLocaleString()} />
                      {file.wordCount > 0 ? (
                        <List.Item.Detail.Metadata.Label title="Word Count" text={file.wordCount.toString()} />
                      ) : null}
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  {!file.transcription && !isTranscribing ? (
                    <Action
                      title="Transcribe Audio"
                      icon={Icon.SpeechBubble}
                      onAction={() => handleTranscribeOpenAIFile(file)}
                    />
                  ) : null}

                  {file.transcription ? (
                    <>
                      <Action.CopyToClipboard
                        title="Copy Transcription"
                        icon={Icon.Clipboard}
                        content={file.transcription}
                      />
                      <Action
                        title="Re-Transcribe"
                        icon={Icon.Repeat}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
                        onAction={() => handleTranscribeOpenAIFile(file)}
                      />
                      <Action.Paste
                        title="Paste Transcription"
                        icon={Icon.Pencil}
                        content={file.transcription}
                        shortcut={{ modifiers: ["opt"], key: "return" }}
                      />
                    </>
                  ) : null}

                  <ActionPanel.Section title="Manage">
                    <Action
                      title="Refresh List"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={revalidate}
                    />
                    <Action
                      title="Move Recording to Trash"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={() => handleTrashAudioFile(file)}
                    />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
