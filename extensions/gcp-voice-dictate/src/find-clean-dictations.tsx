import {
  Action,
  ActionPanel,
  Alert,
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
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useCallback, useMemo, useState } from "react";
import { PolishMode, polishTranscriptWithGemini } from "./lib/gemini-polish";
import { ensureHelperRunning, sendIPCCommand } from "./lib/helper-client";
import { clearHistory, deleteHistoryItem, loadHistory, updateHistoryItemCleanText } from "./lib/history";
import { DictationHistoryItem } from "./lib/types";

function formatDuration(durationMs: number): string {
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

function buildDetailMarkdown(item: DictationHistoryItem): string {
  const clean = item.cleanText.trim();
  const raw = item.rawText.trim();
  const differed = raw.length > 0 && raw !== clean;

  if (!differed) {
    return `### ✨ Clean Version\n\n${clean}`;
  }

  return `### ✨ Clean Version\n\n${clean}\n\n---\n\n### 🎙️ Raw Spoken Transcript\n\n> ${raw.replace(/\n/g, "\n> ")}`;
}

export default function FindCleanDictationsCommand() {
  const prefs = getPreferenceValues<Preferences>();
  const { data: items = [], isLoading, error, revalidate } = usePromise(loadHistory, []);
  const [filterMode, setFilterMode] = useState<string>("all");

  const filteredItems = useMemo(() => {
    if (filterMode === "all") return items;
    if (filterMode === "cleaned_diff") {
      return items.filter((i) => i.rawText.trim() !== i.cleanText.trim());
    }
    return items.filter((i) => i.cleanupStyle === filterMode);
  }, [items, filterMode]);

  const handleStartDictation = useCallback(async () => {
    try {
      await launchCommand({
        name: "toggle-dictate",
        type: LaunchType.UserInitiated,
      });
    } catch (err) {
      await showFailureToast(err, { title: "Could not start Toggle Dictate" });
    }
  }, []);

  const handlePolish = useCallback(
    async (item: DictationHistoryItem, mode: PolishMode) => {
      if (!prefs.geminiApiKey?.trim()) {
        await showFailureToast("Paste your Google Gemini API key in extension preferences.", {
          title: "Gemini API Key Required",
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

  const handleDelete = useCallback(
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

  const handleClearAll = useCallback(async () => {
    if (
      !(await confirmAlert({
        title: "Clear All Dictation History?",
        message: "This permanently deletes all saved clean and raw dictations from local storage.",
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
        title: "Cleared dictation history",
      });
    } catch (err) {
      await showFailureToast(err, { title: "Could not clear dictation history" });
    }
  }, [revalidate]);

  const handleResetOverlayPosition = useCallback(async () => {
    try {
      await ensureHelperRunning();
      await sendIPCCommand({ cmd: "reset_position" });
      await showToast({
        style: Toast.Style.Success,
        title: "Reset glass overlay position",
      });
    } catch (err) {
      await showFailureToast(err, { title: "Could not reset overlay position" });
    }
  }, []);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={!error && filteredItems.length > 0}
      searchBarPlaceholder="Search clean or raw voice dictations…"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Cleanup Mode" value={filterMode} onChange={setFilterMode}>
          <List.Dropdown.Item title="All Dictations" value="all" />
          <List.Dropdown.Item title="Filler Words Removed" value="cleaned_diff" />
          <List.Dropdown.Item title="Smart Clean" value="smart" />
          <List.Dropdown.Item title="AI Agent Prompts" value="agent_prompt" />
          <List.Dropdown.Item title="Verbatim" value="verbatim" />
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Load Dictation History"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : filteredItems.length === 0 ? (
        <List.EmptyView
          icon={Icon.Microphone}
          title="No Voice Dictations Yet"
          description="Run 'Toggle Dictate' (or press your hotkey) to speak with the floating translucent glass overlay."
          actions={
            <ActionPanel>
              <Action title="Start Dictating Now" icon={Icon.Microphone} onAction={handleStartDictation} />
              <Action title="Refresh History" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        filteredItems.map((item) => {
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
              key={item.id}
              icon={{ source: Icon.Stars, tintColor: badge.color }}
              title={item.cleanText.replace(/\s+/g, " ").slice(0, 76)}
              keywords={keywords}
              accessories={[
                { tag: { value: `${cleanWords}w`, color: badge.color } },
                {
                  date: isNaN(createdDate.getTime()) ? undefined : createdDate,
                },
              ]}
              detail={
                <List.Item.Detail
                  markdown={buildDetailMarkdown(item)}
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
                      <List.Item.Detail.Metadata.Label title="Clean Words" text={`${cleanWords} words`} />
                      <List.Item.Detail.Metadata.Label title="Audio Duration" text={formatDuration(item.durationMs)} />
                      <List.Item.Detail.Metadata.Label
                        title="Recorded"
                        text={isNaN(createdDate.getTime()) ? item.createdAt : createdDate.toLocaleString()}
                      />
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <ActionPanel.Section title="Clean Version">
                    <Action.Paste title="Paste Clean Version" content={pasteCleanContent} />
                    <Action.CopyToClipboard title="Copy Clean Version" content={item.cleanText} />
                  </ActionPanel.Section>

                  <ActionPanel.Section title="Raw Spoken Version">
                    <Action.Paste
                      title="Paste Raw Spoken Version"
                      content={item.rawText}
                      shortcut={{ modifiers: ["opt"], key: "return" }}
                    />
                    <Action.CopyToClipboard
                      title="Copy Raw Spoken Version"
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
                        title="Format as Crisp AI Agent Prompt"
                        icon={Icon.Terminal}
                        onAction={() => handlePolish(item, "agent_prompt")}
                      />
                      <Action
                        title="Format as Concise Bullet List"
                        icon={Icon.BulletPoints}
                        onAction={() => handlePolish(item, "bullets")}
                      />
                    </ActionPanel.Submenu>
                  </ActionPanel.Section>

                  <ActionPanel.Section title="Manage">
                    <Action
                      title="Start New Dictation"
                      icon={Icon.Microphone}
                      shortcut={Keyboard.Shortcut.Common.New}
                      onAction={handleStartDictation}
                    />
                    <Action
                      title="Refresh History"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={revalidate}
                    />
                    <Action
                      title="Reset Overlay Position to Center"
                      icon={Icon.WindowBottomCenter}
                      onAction={handleResetOverlayPosition}
                    />
                    <Action
                      title="Delete Dictation"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={() => handleDelete(item.id)}
                    />
                    <Action
                      title="Clear All History"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={Keyboard.Shortcut.Common.RemoveAll}
                      onAction={handleClearAll}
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
