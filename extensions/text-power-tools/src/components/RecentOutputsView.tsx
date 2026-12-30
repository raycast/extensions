import {
  pasteShortcut,
  repeatLastShortcut,
  toggleDiffShortcut,
  togglePreviewShortcut,
  useAsInputShortcut,
  viewShortcut,
} from "./shortcuts";
import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Detail,
  Form,
  Icon,
  Keyboard,
  LaunchType,
  List,
  Toast,
  confirmAlert,
  launchCommand,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ALL_COMMANDS } from "../lib/commands";
import { formatUnifiedDiff } from "../lib/diff";
import { COMMAND_ICONS } from "../lib/icons";
import {
  OutputHistoryEntry,
  OutputHistoryRetentionPolicy,
  OutputHistorySearchScope,
  formatRelativeTimestamp,
  previewOutputHistoryRetention,
  searchOutputHistory,
  validateOutputHistoryRetentionPolicy,
} from "../lib/outputHistory";
import { formatLineCharStats } from "../lib/preview";
import { resolveEffectiveParams, stripNonPersistableParams } from "../lib/stickyParams";
import { getSafeFence } from "../lib/text";
import { CommandDefinition } from "../lib/types";
import { ParameterForm } from "./ParameterForm";
import { RepeatLastView } from "./RepeatLastView";
import { ResultView } from "./ResultView";
import { confirmPasteIfEmpty, executeCommandDefinition, readInputForCommand, showDeliveryHUD } from "./executor";
import {
  applyOutputHistoryRetention,
  clearOutputHistory,
  deleteOutputHistoryEntry,
  getOutputHistory,
  getOutputHistoryRetentionPolicy,
} from "./storage";

const MAX_PREVIEW_OUTPUT_CHARS = 2000;
const MAX_SUBTITLE_CHARS = 56;
const COMMANDS_BY_ID = new Map(ALL_COMMANDS.map((cmd) => [cmd.id, cmd]));

interface RecentOutputsViewProps {
  onUseAsInput?: (text: string) => void | boolean | Promise<void | boolean>;
}

export type RepeatHistoryPlan =
  | { kind: "unrecoverable"; reason: string }
  | { kind: "form"; command: CommandDefinition; initialParams: Record<string, string>; missingFields: string[] }
  | { kind: "run"; command: CommandDefinition; params: Record<string, string> };

const EPHEMERAL_PROMPT_PARAM_NAMES = new Set(["secret", "secondInput", "content"]);

export function planRepeatHistoryEntry(
  entry: OutputHistoryEntry,
  commandsById: ReadonlyMap<string, CommandDefinition> = COMMANDS_BY_ID,
): RepeatHistoryPlan {
  if (entry.isPipeline) {
    return {
      kind: "unrecoverable",
      reason:
        "Pipeline step definitions are not stored in output history and cannot be repeated from step count alone. Re-run it from Pipeline Workbench.",
    };
  }
  const command = commandsById.get(entry.commandId);
  if (!command) {
    return {
      kind: "unrecoverable",
      reason: `Command "${entry.commandTitle}" (${entry.commandId}) is no longer available.`,
    };
  }
  const safeSaved = stripNonPersistableParams(command.id, entry.params ?? {});
  const resolved = resolveEffectiveParams(command, safeSaved);
  const missingFields = [...resolved.missingRequired];

  for (const param of command.parameters ?? []) {
    if (param.persist !== false) {
      continue;
    }
    if (command.id === "textPowerTools.jwt" && param.name === "secret" && resolved.params.direction !== "encodeHS256") {
      continue;
    }
    if (param.required || EPHEMERAL_PROMPT_PARAM_NAMES.has(param.name)) {
      if (!missingFields.includes(param.label)) {
        missingFields.push(param.label);
      }
    }
  }

  if (missingFields.length > 0) {
    return {
      kind: "form",
      command,
      initialParams: resolved.params,
      missingFields,
    };
  }
  return {
    kind: "run",
    command,
    params: resolved.params,
  };
}

function toSyntheticCommand(entry: OutputHistoryEntry): CommandDefinition {
  return {
    id: entry.commandId,
    title: entry.commandTitle,
    category: "Format",
    kind: "transform",
    execute: () => ({ output: entry.output }),
  };
}

function formatEntrySubtitle(output: string): string {
  const firstLine = output.split(/\r?\n/, 1)[0] ?? "";
  const clipped = firstLine.length > MAX_SUBTITLE_CHARS ? `${firstLine.slice(0, MAX_SUBTITLE_CHARS)}…` : firstLine;
  return clipped || "(empty)";
}

function formatSavedParamsLine(params?: Record<string, string>): string {
  if (!params) {
    return "";
  }
  const entries = Object.entries(params).filter(([, v]) => v !== "");
  if (entries.length === 0) {
    return "";
  }
  return entries.map(([k, v]) => `${k}: \`${v.replace(/\r?\n/g, "↵")}\``).join(", ");
}

function buildEntryMarkdown(
  entry: OutputHistoryEntry,
  showDiff: boolean,
  searchSnippet?: string,
  matchedIn?: readonly string[],
): string {
  const relative = formatRelativeTimestamp(entry.timestamp);
  const stats = formatLineCharStats(entry.output);
  const metaParts = [relative, stats];
  if (entry.isPipeline && entry.stepCount !== undefined) {
    metaParts.push(`${entry.stepCount} ${entry.stepCount === 1 ? "step" : "steps"}`);
  }
  const paramsLine = formatSavedParamsLine(entry.params);
  const matchLine =
    searchSnippet && matchedIn && matchedIn.length > 0
      ? `**Match (${matchedIn.join(", ")}):** \`${searchSnippet.replace(/`/g, "'")}\``
      : "";
  const lines = [
    `### ${entry.commandTitle}`,
    `_${metaParts.join(" · ")}_`,
    matchLine,
    paramsLine ? `**Parameters:** ${paramsLine}` : "",
  ];

  if (showDiff && entry.input !== undefined) {
    const diff = formatUnifiedDiff(entry.input, entry.output);
    if (!diff.changed) {
      lines.push("No changes — output matches original input.");
    } else {
      const fence = getSafeFence(diff.diff);
      const approxSuffix = diff.approximate ? " (approximate)" : "";
      lines.push(`**Diff:** +${diff.added} / -${diff.removed} lines${approxSuffix}`);
      lines.push(`${fence}diff\n${diff.diff}\n${fence}`);
    }
  } else {
    const isTruncated = entry.output.length > MAX_PREVIEW_OUTPUT_CHARS;
    const preview = isTruncated ? `${entry.output.slice(0, MAX_PREVIEW_OUTPUT_CHARS)}…` : entry.output;
    const fence = getSafeFence(preview);
    const note = isTruncated ? ` _(previewed first ${MAX_PREVIEW_OUTPUT_CHARS.toLocaleString("en-US")} chars)_` : "";
    lines.push(`**Output:**${note}\n${fence}text\n${preview || "(empty)"}\n${fence}`);
  }

  return lines.filter(Boolean).join("\n\n");
}

function HistoryCompareView({
  initialLeft,
  initialRight,
}: {
  initialLeft: OutputHistoryEntry;
  initialRight: OutputHistoryEntry;
}) {
  const [swapped, setSwapped] = useState(false);
  const left = swapped ? initialRight : initialLeft;
  const right = swapped ? initialLeft : initialRight;
  const diff = useMemo(() => formatUnifiedDiff(left.output, right.output), [left.output, right.output]);
  const fence = getSafeFence(diff.diff);
  const approxSuffix = diff.approximate ? " (approximate)" : "";
  const markdown = [
    `### Compare History Outputs`,
    `**Left:** ${left.commandTitle} (${formatRelativeTimestamp(left.timestamp)})`,
    `**Right:** ${right.commandTitle} (${formatRelativeTimestamp(right.timestamp)})`,
    diff.changed
      ? `**Diff:** +${diff.added} / -${diff.removed} lines${approxSuffix}\n\n${fence}diff\n${diff.diff}\n${fence}`
      : "No differences — both outputs are identical.",
  ].join("\n\n");

  return (
    <Detail
      navigationTitle="Compare History Entries"
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action title="Swap Sides" icon={Icon.Switch} onAction={() => setSwapped((prev) => !prev)} />
        </ActionPanel>
      }
    />
  );
}

function RetentionPolicyForm({
  entries,
  initialPolicy,
  onApplied,
}: {
  entries: readonly OutputHistoryEntry[];
  initialPolicy: OutputHistoryRetentionPolicy;
  onApplied: (policy: OutputHistoryRetentionPolicy) => Promise<void>;
}) {
  const { pop } = useNavigation();

  async function handleSubmit(values: { maxItems: string; maxAgeDays: string }) {
    try {
      const maxItems = Number(values.maxItems?.trim() ?? "");
      const rawAge = values.maxAgeDays?.trim() ?? "";
      const maxAgeDays = rawAge === "" ? 0 : Number(rawAge);
      const valid = validateOutputHistoryRetentionPolicy({ maxItems, maxAgeDays });
      const preview = previewOutputHistoryRetention(entries, valid);

      if (preview.removedCount > 0) {
        const parts: string[] = [];
        if (preview.removedByAge > 0) {
          parts.push(`${preview.removedByAge} by age`);
        }
        if (preview.removedByCount > 0) {
          parts.push(`${preview.removedByCount} by max items`);
        }
        const confirmed = await confirmAlert({
          title: `Delete ${preview.removedCount} history ${preview.removedCount === 1 ? "entry" : "entries"}?`,
          message: `Applying retention (max ${valid.maxItems} items, ${valid.maxAgeDays > 0 ? `max ${valid.maxAgeDays} days` : "no age limit"}) will permanently remove ${preview.removedCount} entries (${parts.join(", ")}). Sensitive-command exclusions remain active.`,
          primaryAction: { title: "Apply & Trim", style: Alert.ActionStyle.Destructive },
          dismissAction: { title: "Cancel", style: Alert.ActionStyle.Cancel },
        });
        if (!confirmed) {
          return;
        }
      }

      const result = await applyOutputHistoryRetention(valid);
      await onApplied(valid);
      await showToast({
        style: Toast.Style.Success,
        title: "Retention policy saved",
        message: result.removedCount > 0 ? `Removed ${result.removedCount} entries` : "No entries removed",
      });
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Invalid retention policy" });
    }
  }

  return (
    <Form
      navigationTitle="Output History Retention Policy"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Preview & Save Policy" icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="maxItems"
        title="Max Items (1–1000)"
        defaultValue={String(initialPolicy.maxItems)}
        placeholder="25"
      />
      <Form.TextField
        id="maxAgeDays"
        title="Max Age Days (0 = unlimited)"
        defaultValue={String(initialPolicy.maxAgeDays)}
        placeholder="0"
      />
      <Form.Description
        title="Privacy"
        text="Private tools and sensitive pipeline steps are always excluded regardless of retention settings."
      />
    </Form>
  );
}

export function RecentOutputsView({ onUseAsInput }: RecentOutputsViewProps) {
  const { push, pop } = useNavigation();
  const [entries, setEntries] = useState<OutputHistoryEntry[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [showPreview, setShowPreview] = useState<boolean>(true);
  const [showDiff, setShowDiff] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchScope, setSearchScope] = useState<OutputHistorySearchScope>("all");
  const [compareBaseline, setCompareBaseline] = useState<OutputHistoryEntry | null>(null);

  const loadHistory = useCallback(async () => {
    setIsLoading(true);
    try {
      setEntries(await getOutputHistory());
    } catch (err) {
      await showFailureToast(err, { title: "Failed to load output history" });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const searchMatches = useMemo(
    () => searchOutputHistory(entries, searchQuery, searchScope),
    [entries, searchQuery, searchScope],
  );

  async function handleUseAsInput(text: string, fromResultView: boolean): Promise<boolean> {
    if (onUseAsInput) {
      if (fromResultView) {
        pop();
      }
      const res = await onUseAsInput(text);
      return res !== false;
    }
    try {
      await launchCommand({
        name: "index",
        type: LaunchType.UserInitiated,
        context: { initialInput: text },
      });
      return true;
    } catch (err) {
      await showFailureToast(err, { title: "Failed to open Text Power Tools" });
      return false;
    }
  }

  async function handleRepeatOnCurrentInput(entry: OutputHistoryEntry) {
    const plan = planRepeatHistoryEntry(entry);
    if (plan.kind === "unrecoverable") {
      await showFailureToast(plan.reason, { title: "Cannot Repeat Entry" });
      return;
    }
    try {
      const { input, clipboard } = await readInputForCommand(plan.command);
      if (plan.kind === "form") {
        await showToast({
          style: Toast.Style.Animated,
          title: "Enter required fields",
          message: plan.missingFields.join(", "),
        });
        push(
          <ParameterForm
            command={plan.command}
            initialInput={input}
            initialParams={plan.initialParams}
            onExecute={(params, override) =>
              executeCommandDefinition(plan.command, params, override ?? input, clipboard)
            }
            onUseAsInput={(text) => handleUseAsInput(text, true)}
          />,
        );
        return;
      }
      const res = await executeCommandDefinition(plan.command, plan.params, input, clipboard, {
        saveStickyParams: false,
      });
      push(
        <ResultView
          command={plan.command}
          result={res}
          input={plan.command.kind === "generate" ? undefined : input}
          onUseAsInput={(text) => handleUseAsInput(text, true)}
        />,
      );
    } catch (err) {
      await showFailureToast(err, { title: "Failed to repeat on current input" });
    }
  }

  async function handleOpenRetentionForm() {
    try {
      const policy = await getOutputHistoryRetentionPolicy();
      push(
        <RetentionPolicyForm
          entries={entries}
          initialPolicy={policy}
          onApplied={async () => {
            await loadHistory();
          }}
        />,
      );
    } catch (err) {
      await showFailureToast(err, { title: "Failed to load retention policy" });
    }
  }

  async function handleDeliver(text: string, mode: "paste" | "copy", label: string) {
    try {
      if (mode === "paste") {
        const confirmed = await confirmPasteIfEmpty(text, label);
        if (!confirmed) {
          return;
        }
        await Clipboard.paste(text);
        await showDeliveryHUD(`Pasted ${label}`);
      } else {
        await Clipboard.copy(text);
        await showDeliveryHUD(`Copied ${label}`);
      }
    } catch (err) {
      await showFailureToast(err, { title: `Failed to ${mode}` });
    }
  }

  async function handleDeleteEntry(entry: OutputHistoryEntry) {
    try {
      setEntries(await deleteOutputHistoryEntry(entry.id));
      if (compareBaseline?.id === entry.id) {
        setCompareBaseline(null);
      }
      await showToast({ style: Toast.Style.Success, title: "Entry deleted" });
    } catch (err) {
      await showFailureToast(err, { title: "Failed to delete entry" });
    }
  }

  async function handleClearHistory() {
    const confirmed = await confirmAlert({
      title: "Clear all recent outputs?",
      message: "This permanently removes all saved output history entries.",
      primaryAction: { title: "Clear History", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }
    try {
      await clearOutputHistory();
      setEntries([]);
      setCompareBaseline(null);
      await showToast({ style: Toast.Style.Success, title: "Output history cleared" });
    } catch (err) {
      await showFailureToast(err, { title: "Failed to clear output history" });
    }
  }

  return (
    <List
      navigationTitle="Recent Outputs"
      isLoading={isLoading}
      isShowingDetail={showPreview && searchMatches.length > 0}
      filtering={false}
      searchText={searchQuery}
      onSearchTextChange={setSearchQuery}
      searchBarPlaceholder="Search full input/output history..."
      searchBarAccessory={
        <List.Dropdown
          tooltip="Search Scope"
          value={searchScope}
          onChange={(val) => setSearchScope(val as OutputHistorySearchScope)}
        >
          <List.Dropdown.Item title="All" value="all" />
          <List.Dropdown.Item title="Output Only" value="output" />
          <List.Dropdown.Item title="Input Only" value="input" />
        </List.Dropdown>
      }
    >
      {searchMatches.length === 0 ? (
        <List.EmptyView
          title={entries.length === 0 ? "No Recent Outputs" : "No Matching History Entries"}
          description={
            entries.length === 0
              ? "Copy or paste a result to save it here. Private tools and their chains are excluded."
              : "Try a different query or change the search scope."
          }
          icon={Icon.Clock}
          actions={
            <ActionPanel>
              <Action
                title="Repeat Last Operation"
                icon={Icon.Repeat}
                shortcut={repeatLastShortcut}
                onAction={() => push(<RepeatLastView />)}
              />
              <Action title="Retention Policy…" icon={Icon.Gear} onAction={() => void handleOpenRetentionForm()} />
              <Action
                title="Refresh History"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => void loadHistory()}
              />
            </ActionPanel>
          }
        />
      ) : (
        searchMatches.map(({ entry, matchedIn, snippet }) => {
          const icon = COMMAND_ICONS[entry.commandId]
            ? { source: COMMAND_ICONS[entry.commandId] }
            : entry.isPipeline
              ? Icon.Layers
              : Icon.Clock;
          const relative = formatRelativeTimestamp(entry.timestamp);
          const hasInput = entry.input !== undefined;
          const isBaseline = compareBaseline?.id === entry.id;

          return (
            <List.Item
              key={entry.id}
              id={entry.id}
              title={isBaseline ? `[Compare] ${entry.commandTitle}` : entry.commandTitle}
              subtitle={showPreview ? undefined : (snippet ?? formatEntrySubtitle(entry.output))}
              icon={icon}
              accessories={showPreview ? undefined : [{ text: relative }]}
              detail={
                showPreview ? (
                  <List.Item.Detail markdown={buildEntryMarkdown(entry, showDiff, snippet, matchedIn)} />
                ) : undefined
              }
              actions={
                <ActionPanel>
                  <Action
                    title="Paste Output"
                    shortcut={pasteShortcut}
                    icon={Icon.Document}
                    onAction={() => void handleDeliver(entry.output, "paste", entry.commandTitle)}
                  />
                  <Action
                    title="Copy Output to Clipboard"
                    icon={Icon.Clipboard}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                    onAction={() => void handleDeliver(entry.output, "copy", entry.commandTitle)}
                  />
                  <Action
                    title="View Full Result"
                    icon={Icon.Eye}
                    shortcut={viewShortcut}
                    onAction={() =>
                      push(
                        <ResultView
                          command={toSyntheticCommand(entry)}
                          result={{ output: entry.output, message: entry.message ?? relative }}
                          input={entry.input}
                          onUseAsInput={(text) => handleUseAsInput(text, true)}
                        />,
                      )
                    }
                  />
                  <Action
                    title="Repeat on Current Input"
                    icon={Icon.Repeat}
                    onAction={() => void handleRepeatOnCurrentInput(entry)}
                  />
                  <Action
                    title="Use Output as Input"
                    icon={Icon.ArrowClockwise}
                    shortcut={useAsInputShortcut}
                    onAction={() => void handleUseAsInput(entry.output, false)}
                  />
                  <ActionPanel.Section title="Compare History">
                    {compareBaseline && compareBaseline.id !== entry.id ? (
                      <Action
                        title={`Compare with ${compareBaseline.commandTitle}`}
                        icon={Icon.TwoArrowsClockwise}
                        onAction={() => push(<HistoryCompareView initialLeft={compareBaseline} initialRight={entry} />)}
                      />
                    ) : null}
                    <Action
                      title={isBaseline ? "Clear Comparison Selection" : "Select for Comparison"}
                      icon={Icon.Checkmark}
                      onAction={() => {
                        if (isBaseline) {
                          setCompareBaseline(null);
                        } else {
                          setCompareBaseline(entry);
                          void showToast({
                            style: Toast.Style.Success,
                            title: "Selected for comparison",
                            message: `Pick another entry to compare with ${entry.commandTitle}`,
                          });
                        }
                      }}
                    />
                  </ActionPanel.Section>
                  {hasInput ? (
                    <ActionPanel.Section title="Original Input">
                      <Action
                        title={showDiff ? "Show Output Preview" : "Toggle Diff Preview"}
                        icon={Icon.Switch}
                        shortcut={toggleDiffShortcut}
                        onAction={() => setShowDiff((prev) => !prev)}
                      />
                      <Action
                        title="Paste Original Input"
                        icon={Icon.Undo}
                        onAction={() => void handleDeliver(entry.input ?? "", "paste", "original input")}
                      />
                      <Action
                        title="Copy Original Input"
                        icon={Icon.Clipboard}
                        onAction={() => void handleDeliver(entry.input ?? "", "copy", "original input")}
                      />
                      <Action
                        title="Use Original Input as Input"
                        icon={Icon.ArrowClockwise}
                        onAction={() => void handleUseAsInput(entry.input ?? "", false)}
                      />
                    </ActionPanel.Section>
                  ) : null}
                  <ActionPanel.Section title="Manage History">
                    <Action
                      title="Repeat Last Operation"
                      icon={Icon.Repeat}
                      shortcut={repeatLastShortcut}
                      onAction={() => push(<RepeatLastView />)}
                    />
                    <Action
                      title="Retention Policy…"
                      icon={Icon.Gear}
                      onAction={() => void handleOpenRetentionForm()}
                    />
                    <Action
                      title={showPreview ? "Hide Preview" : "Show Preview"}
                      icon={Icon.Sidebar}
                      shortcut={togglePreviewShortcut}
                      onAction={() => setShowPreview((prev) => !prev)}
                    />
                    <Action
                      title="Refresh History"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={() => void loadHistory()}
                    />
                    <Action
                      title="Delete Entry"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={() => void handleDeleteEntry(entry)}
                    />
                    <Action
                      title="Clear Output History"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      onAction={() => void handleClearHistory()}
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
