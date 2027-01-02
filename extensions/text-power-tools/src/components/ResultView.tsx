import {
  pasteShortcut,
  shortcutHelpShortcut,
  syntaxHighlightShortcut,
  toggleDiffShortcut,
  useAsInputShortcut,
} from "./shortcuts";
import {
  Action,
  ActionPanel,
  Alert,
  Detail,
  Icon,
  Keyboard,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useMemo, useState } from "react";
import { formatInlineChangeHighlight, formatUnifiedDiff } from "../lib/diff";
import { STATUS_INDICATORS } from "../lib/icons";
import { PipelineStep } from "../lib/pipelines";
import { getSafeFence } from "../lib/text";
import { buildColorPreviewMarkdown } from "../lib/transforms/convert";
import { CommandDefinition, DuplicateKeyOccurrence, ExecutionResult } from "../lib/types";
import { SavePipelineForm } from "./SavePipelineForm";
import { ShortcutHelpView } from "./ShortcutHelpView";
import { SuspiciousPositionsView } from "./SuspiciousPositionsView";
import { deliverResult } from "./executor";
import { getDefaultResultViewMode } from "./settings";

interface ResultViewProps {
  command: CommandDefinition;
  result: ExecutionResult;
  input?: string;
  inputSourceLabel?: string;
  effectiveParams?: Record<string, string>;
  coverageLabel?: string;
  statusLabel?: "Full Result" | "Sample" | "Source" | string;
  chainSteps?: PipelineStep[];
  onUseAsInput?: (text: string) => void | boolean | Promise<void | boolean>;
  onChangeParameters?: () => void;
}

function formatStats(text: string): string {
  const lines = text.length === 0 ? 0 : text.split(/\r?\n/).length;
  const chars = text.length;
  return `${lines.toLocaleString("en-US")} ${lines === 1 ? "line" : "lines"} · ${chars.toLocaleString("en-US")} ${chars === 1 ? "char" : "chars"}`;
}

const LANGUAGES = [
  "text",
  "json",
  "html",
  "xml",
  "javascript",
  "typescript",
  "css",
  "sql",
  "yaml",
  "markdown",
  "bash",
  "diff",
  "python",
] as const;

type HighlightLanguage = (typeof LANGUAGES)[number];

function detectLanguage(command: CommandDefinition, output: string): HighlightLanguage {
  const trimmed = output.trim();
  if (!trimmed) {
    return "text";
  }

  // Command-specific hints
  const idLower = command.id.toLowerCase();
  if (
    idLower.includes("sortjsonkeys") ||
    idLower.includes("jwt") ||
    idLower.includes("jsonescape") ||
    idLower.includes("parseurl")
  ) {
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      return "json";
    }
  }
  if (idLower.includes("jsontransform")) {
    if (/^\s*export\s+interface\s+/m.test(trimmed)) {
      return "typescript";
    }
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      return "json";
    }
    return "text";
  }
  if (idLower.includes("markdowntools")) {
    if (/^<(?:!DOCTYPE|html|h[1-6]|p|div|ul|ol|table|blockquote|pre)\b/i.test(trimmed)) {
      return "html";
    }
    return "markdown";
  }
  if (idLower.includes("linestolist")) {
    if (trimmed.startsWith('["') || trimmed === "[]") {
      return "json";
    }
    if (trimmed.startsWith("(") && trimmed.endsWith(")")) {
      return "sql";
    }
    if (/^(?:- |\d+\. )/m.test(trimmed)) {
      return "markdown";
    }
  }
  if (idLower.includes("htmlxmlentities")) {
    return /^<\?xml\b/i.test(trimmed) ? "xml" : "html";
  }
  if (idLower.includes("jsonyaml")) {
    if (
      trimmed.length <= 200_000 &&
      ((trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]")))
    ) {
      try {
        JSON.parse(trimmed);
        return "json";
      } catch {
        // Fall through to YAML
      }
    }
    return "yaml";
  }
  if (idLower.includes("prettifyminify")) {
    if (
      trimmed.length <= 200_000 &&
      ((trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]")))
    ) {
      try {
        JSON.parse(trimmed);
        return "json";
      } catch {
        // Not valid JSON
      }
    }
    if (/^<\?xml\b/i.test(trimmed)) {
      return "xml";
    }
    if (
      /^\s*(SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE|WITH\s+)/i.test(trimmed)
    ) {
      return "sql";
    }
    if (/[.#@]?[a-zA-Z_-][\w-]*\s*\{[^{}]*:[^{}]*/.test(trimmed) && !/\b(const|let|var|function)\b/.test(trimmed)) {
      return "css";
    }
    if (/^<[a-zA-Z][\w:-]*(\s[^>]*)?>[\s\S]*<\/[a-zA-Z][\w:-]*>$/.test(trimmed)) {
      return "xml";
    }
  }

  // Content-based detection
  if (
    trimmed.length <= 200_000 &&
    ((trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]")))
  ) {
    try {
      JSON.parse(trimmed);
      return "json";
    } catch {
      // Not valid JSON
    }
  }

  const sample = trimmed.length > 16_384 ? trimmed.slice(0, 16_384) : trimmed;

  if (/^<\?xml\b/i.test(sample)) {
    return "xml";
  }
  if (
    /^<!DOCTYPE html>/i.test(sample) ||
    /<(html|head|body|div|span|section|article|main|table|form|button|a|p)\b/i.test(sample)
  ) {
    return "html";
  }
  if (/^<[a-zA-Z][\w:-]*(\s[^>]*)?>[\s\S]*<\/[a-zA-Z][\w:-]*>$/.test(sample)) {
    return "xml";
  }
  if (/^(diff --git|---\s|@@\s)/m.test(sample)) {
    return "diff";
  }
  if (/^\s*(SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE)\b/i.test(sample)) {
    return "sql";
  }
  if (/^#!\/(usr\/bin\/env\s+)?(ba|z|k)?sh\b/.test(sample)) {
    return "bash";
  }
  if (/\b(interface|type)\s+[A-Z]\w*\s*[={]|:\s*(string|number|boolean|unknown)\b/.test(sample)) {
    return "typescript";
  }
  if (/\b(const|let|var|function|export|import)\b/.test(sample) && /[;{}]/.test(sample)) {
    return "javascript";
  }
  if (/\bdef\s+\w+\s*\(.*\)\s*:|\bclass\s+\w+.*:/.test(sample)) {
    return "python";
  }
  if (/^\s*[.#]?[a-zA-Z_-][\w-]*\s*\{[^{}]*:[^{}]*;\s*\}/m.test(sample)) {
    return "css";
  }
  if (sample.includes("\n") && /^#{1,6}\s+\S+/m.test(sample)) {
    return "markdown";
  }
  if (sample.includes("\n")) {
    const lines = sample.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const yamlMatches = lines.filter((l) => /^\s*[a-zA-Z0-9_-]+:\s*.+$/.test(l)).length;
    if (lines.length >= 2 && yamlMatches / lines.length >= 0.6) {
      return "yaml";
    }
  }

  return "text";
}

export function formatDuplicateKeysSummary(duplicateKeys?: DuplicateKeyOccurrence[]): string[] {
  if (!duplicateKeys || duplicateKeys.length === 0) {
    return [];
  }
  return duplicateKeys.map((entry) => {
    const locs = entry.occurrences.map((loc) => `line ${loc.line}, col ${loc.column}`).join("; ");
    return `\`${entry.key}\` (${locs})`;
  });
}

export function buildManualConfirmationMarkdown(result: {
  requiresManualConfirmation?: boolean;
  confirmationReason?: string;
  warning?: string;
  duplicateKeys?: DuplicateKeyOccurrence[];
}): string {
  if (!result.requiresManualConfirmation) {
    return "";
  }
  const reason = result.confirmationReason ?? result.warning ?? "Manual review required before delivering this output.";
  const dupLines = formatDuplicateKeysSummary(result.duplicateKeys);
  const parts = [`> **Manual Confirmation Required:** ${reason}`];
  if (dupLines.length > 0) {
    parts.push(`**Duplicate key locations:**\n${dupLines.map((line) => `- ${line}`).join("\n")}`);
  }
  return parts.join("\n\n");
}

export async function confirmManualResultAction(
  result: {
    requiresManualConfirmation?: boolean;
    confirmationReason?: string;
    warning?: string;
    duplicateKeys?: DuplicateKeyOccurrence[];
  },
  actionLabel: "copy" | "paste" | "use as input",
): Promise<boolean> {
  if (!result.requiresManualConfirmation) {
    return true;
  }
  const reason = result.confirmationReason ?? result.warning ?? "This output requires manual confirmation.";
  const dupSummary = (result.duplicateKeys ?? [])
    .map((entry) => {
      const locs = entry.occurrences.map((loc) => `L${loc.line}:C${loc.column}`).join(", ");
      return `- "${entry.key}" (${locs})`;
    })
    .join("\n");
  const messageParts = [reason];
  if (dupSummary) {
    messageParts.push(dupSummary);
  }
  messageParts.push(`Proceed to ${actionLabel} this raw output anyway?`);
  const actionTitle =
    actionLabel === "copy" ? "Copy Raw Output" : actionLabel === "paste" ? "Paste Raw Output" : "Use Output as Input";
  try {
    return await confirmAlert({
      title: "Manual confirmation required",
      message: messageParts.join("\n\n"),
      primaryAction: { title: actionTitle, style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Cancel", style: Alert.ActionStyle.Cancel },
    });
  } catch {
    return false;
  }
}

export function ResultView({
  command,
  result,
  input,
  inputSourceLabel,
  effectiveParams,
  coverageLabel,
  statusLabel = "Full Result",
  chainSteps,
  onUseAsInput,
  onChangeParameters,
}: ResultViewProps) {
  const { push } = useNavigation();
  const display = result.output;
  const detectedLanguage = useMemo(() => detectLanguage(command, display), [command, display]);
  const [selectedLanguage, setSelectedLanguage] = useState<HighlightLanguage | null>(null);
  const [showDiff, setShowDiff] = useState<boolean>(() => input !== undefined && getDefaultResultViewMode() === "diff");
  const activeLanguage = selectedLanguage ?? detectedLanguage;

  const canShowDiff = input !== undefined;
  const diffResult = useMemo(
    () => (showDiff && canShowDiff ? formatUnifiedDiff(input, display) : null),
    [showDiff, canShowDiff, input, display],
  );

  const fence = useMemo(() => getSafeFence(display), [display]);
  const diffFence = useMemo(() => getSafeFence(diffResult?.diff ?? ""), [diffResult]);

  const markdown = useMemo(() => {
    const manualConfirmationNote = buildManualConfirmationMarkdown(result);
    const paramPairs = effectiveParams
      ? Object.entries(effectiveParams).filter(([, v]) => v !== undefined && v !== "")
      : [];
    const paramsLine =
      paramPairs.length > 0
        ? `**Parameters:** ${paramPairs.map(([k, v]) => `${k}: \`${v.replace(/\r?\n/g, "↵")}\``).join(", ")}`
        : "";
    const metaHeader = [
      inputSourceLabel && input !== undefined ? `**Input Source:** ${inputSourceLabel}` : "",
      paramsLine,
      coverageLabel ? `**Coverage:** ${coverageLabel}` : "",
    ]
      .filter(Boolean)
      .join(" · ");

    const sections = [
      `### ${command.title}`,
      metaHeader,
      manualConfirmationNote || (result.warning ? `> **Warning:** ${result.warning}` : ""),
      result.message ? `_${result.message}_` : "",
    ];

    if (showDiff && diffResult) {
      if (!diffResult.changed) {
        sections.push("No changes — output matches input.");
      } else {
        const approxSuffix = diffResult.approximate ? " (approximate)" : "";
        sections.push(`**Diff:** +${diffResult.added} / -${diffResult.removed} lines${approxSuffix}`);
        sections.push(`${diffFence}diff\n${diffResult.diff}\n${diffFence}`);
      }
    } else {
      sections.push(`${fence}${activeLanguage}\n${display || "(empty)"}\n${fence}`);
      if (
        input !== undefined &&
        input !== display &&
        input.length <= 240 &&
        display.length <= 240 &&
        !input.includes("\n") &&
        !display.includes("\n")
      ) {
        const inline = formatInlineChangeHighlight(input, display);
        if (inline.changed) {
          const inlineFence = getSafeFence(`${inline.before}\n${inline.after}`);
          sections.push(
            `**Inline Change:**\n${inlineFence}text\n- ${inline.before}\n+ ${inline.after}\n${inlineFence}`,
          );
        }
      }
    }
    if (result.report) {
      const reportFence = getSafeFence(result.report);
      sections.push(`**Changes before applying:**\n${reportFence}text\n${result.report}\n${reportFence}`);
    }
    if (command.id === "textPowerTools.convertColor") {
      sections.push(buildColorPreviewMarkdown(display));
    }

    return sections.filter(Boolean).join("\n\n");
  }, [
    command.id,
    command.title,
    input,
    inputSourceLabel,
    effectiveParams,
    coverageLabel,
    result,
    showDiff,
    diffResult,
    diffFence,
    fence,
    activeLanguage,
    display,
  ]);

  function openSaveChainForm() {
    if (!chainSteps || chainSteps.length < 2) {
      return;
    }
    push(<SavePipelineForm chainSteps={chainSteps} />);
  }

  return (
    <Detail
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Status" text={statusLabel} />
          <Detail.Metadata.Label title="Command ID" text={command.id} />
          <Detail.Metadata.Label title="Syntax" text={showDiff && diffResult ? "diff" : activeLanguage} />
          <Detail.Metadata.Separator />
          {inputSourceLabel && input !== undefined ? (
            <Detail.Metadata.Label title="Input Source" text={inputSourceLabel} />
          ) : null}
          {input !== undefined ? <Detail.Metadata.Label title="Input" text={formatStats(input)} /> : null}
          <Detail.Metadata.Label title="Output" text={formatStats(display)} />
          {coverageLabel ? <Detail.Metadata.Label title="Coverage" text={coverageLabel} icon={Icon.Info} /> : null}
          {result.requiresManualConfirmation ? (
            <Detail.Metadata.Label
              title="Confirmation"
              text={STATUS_INDICATORS.manualConfirmation.label}
              icon={Icon.ExclamationMark}
            />
          ) : null}
          {result.approximateDiff ? (
            <Detail.Metadata.Label
              title="Diff Accuracy"
              text={STATUS_INDICATORS.approximate.label}
              icon={Icon.Warning}
            />
          ) : null}
          {showDiff && diffResult && diffResult.changed ? (
            <Detail.Metadata.Label
              title="Changes"
              text={`+${diffResult.added} / -${diffResult.removed} lines${diffResult.approximate ? " (approximate)" : ""}`}
            />
          ) : null}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          {result.copyOnly ? (
            <Action
              title="Copy Result to Clipboard"
              shortcut={Keyboard.Shortcut.Common.Copy}
              icon={Icon.Clipboard}
              onAction={async () => {
                try {
                  if (!(await confirmManualResultAction(result, "copy"))) {
                    return;
                  }
                  await deliverResult(command, result, "copy", { useHUD: true });
                } catch (err) {
                  await showFailureToast(err, { title: "Failed to copy result" });
                }
              }}
            />
          ) : (
            <>
              <Action
                title="Paste Result"
                shortcut={pasteShortcut}
                icon={Icon.Document}
                onAction={async () => {
                  try {
                    if (!(await confirmManualResultAction(result, "paste"))) {
                      return;
                    }
                    await deliverResult(command, result, "paste", { useHUD: true });
                  } catch (err) {
                    await showFailureToast(err, { title: "Failed to paste result" });
                  }
                }}
              />
              <Action
                title="Copy Result to Clipboard"
                icon={Icon.Clipboard}
                shortcut={Keyboard.Shortcut.Common.Copy}
                onAction={async () => {
                  try {
                    if (!(await confirmManualResultAction(result, "copy"))) {
                      return;
                    }
                    await deliverResult(command, result, "copy", { useHUD: true });
                  } catch (err) {
                    await showFailureToast(err, { title: "Failed to copy result" });
                  }
                }}
              />
            </>
          )}
          {canShowDiff ? (
            <Action
              title={showDiff ? "Hide Diff" : "Toggle Diff"}
              icon={Icon.Switch}
              shortcut={toggleDiffShortcut}
              onAction={() => setShowDiff((prev) => !prev)}
            />
          ) : null}
          {chainSteps && chainSteps.length >= 2 ? (
            <Action
              title="Save Chain as Pipeline"
              icon={Icon.SaveDocument}
              shortcut={Keyboard.Shortcut.Common.Save}
              onAction={openSaveChainForm}
            />
          ) : null}
          {onChangeParameters ? (
            <Action
              title="Change Parameters"
              icon={Icon.Gear}
              shortcut={Keyboard.Shortcut.Common.Edit}
              onAction={onChangeParameters}
            />
          ) : null}
          {onUseAsInput ? (
            <Action
              title="Use Result as Input"
              icon={Icon.ArrowClockwise}
              shortcut={useAsInputShortcut}
              onAction={async () => {
                try {
                  if (!(await confirmManualResultAction(result, "use as input"))) {
                    return;
                  }
                  const ok = await onUseAsInput(display);
                  if (ok !== false) {
                    await showToast({ style: Toast.Style.Success, title: "Result loaded as input" });
                  }
                } catch (err) {
                  await showFailureToast(err, { title: "Failed to load result as input" });
                }
              }}
            />
          ) : null}
          {command.id === "textPowerTools.inspectText" && input !== undefined ? (
            <Action
              title="Inspect Suspicious Positions"
              icon={Icon.MagnifyingGlass}
              onAction={() => push(<SuspiciousPositionsView command={command} input={input} chainSteps={chainSteps} />)}
            />
          ) : null}
          {result.clipboardText !== undefined && !result.copyOnly ? (
            <Action
              title="Copy Matched Text to Clipboard"
              icon={Icon.Clipboard}
              onAction={async () => {
                try {
                  if (!(await confirmManualResultAction(result, "copy"))) {
                    return;
                  }
                  await deliverResult(
                    command,
                    { ...result, copyOnly: true, message: "Copied matched text to clipboard" },
                    "copy",
                  );
                } catch (err) {
                  await showFailureToast(err, { title: "Failed to copy matched text" });
                }
              }}
            />
          ) : null}
          <ActionPanel.Submenu title="Syntax Highlight" icon={Icon.Code} shortcut={syntaxHighlightShortcut}>
            {LANGUAGES.map((lang) => (
              <Action
                key={lang}
                title={lang === detectedLanguage ? `${lang} (Auto)` : lang}
                icon={lang === activeLanguage ? Icon.Checkmark : Icon.Dot}
                onAction={() => setSelectedLanguage(lang)}
              />
            ))}
          </ActionPanel.Submenu>
          <Action
            title="Shortcut Help"
            icon={Icon.QuestionMarkCircle}
            shortcut={shortcutHelpShortcut}
            onAction={() =>
              push(
                <ShortcutHelpView
                  screenTitle={`Result — ${command.title}`}
                  shiftRMeaning="Not bound on Result View (use Cmd+E / Ctrl+E to change parameters)."
                  entries={[
                    {
                      shortcut: "Cmd/Ctrl+Shift+Enter",
                      action: "Paste result",
                      note: result.copyOnly ? "Disabled (copy-only)" : "Active",
                    },
                    { shortcut: "Cmd/Ctrl+C", action: "Copy result to clipboard" },
                    {
                      shortcut: "Cmd/Ctrl+D",
                      action: "Toggle unified diff",
                      note: canShowDiff ? "Active" : "No input available",
                    },
                    { shortcut: "Cmd/Ctrl+L", action: "Syntax highlight language" },
                    {
                      shortcut: "Cmd/Ctrl+Shift+U",
                      action: "Use result as input",
                      note: onUseAsInput ? "Active" : "Unavailable here",
                    },
                    {
                      shortcut: "Cmd/Ctrl+S",
                      action: "Save chain as pipeline",
                      note: chainSteps && chainSteps.length >= 2 ? "Active" : "Needs 2+ steps",
                    },
                  ]}
                  disabledReasons={[
                    ...(result.copyOnly ? ["Paste is disabled because this result is copy-only."] : []),
                    ...(result.requiresManualConfirmation
                      ? ["Delivery requires confirmation due to flagged duplicate keys."]
                      : []),
                    ...(!canShowDiff ? ["Diff toggle requires original input."] : []),
                  ]}
                />,
              )
            }
          />
        </ActionPanel>
      }
    />
  );
}
