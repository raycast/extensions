import { Action, ActionPanel, Clipboard, Detail, Icon, Keyboard, Toast, showHUD, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useMemo, useState } from "react";
import { getSafeFence } from "../lib/text";
import { CommandDefinition, ExecutionResult } from "../lib/types";
import { deliverResult } from "./executor";

interface ResultViewProps {
  command: CommandDefinition;
  result: ExecutionResult;
  input?: string;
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
  if (command.id === "textPowerTools.convertToJsonString") {
    return "json";
  }
  if (command.id.toLowerCase().includes("htmlentities")) {
    return "html";
  }
  if (command.id.toLowerCase().includes("xmlentities")) {
    return "xml";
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

export function ResultView({ command, result, input, onUseAsInput, onChangeParameters }: ResultViewProps) {
  const display = result.output;
  const detectedLanguage = useMemo(() => detectLanguage(command, display), [command, display]);
  const [selectedLanguage, setSelectedLanguage] = useState<HighlightLanguage | null>(null);
  const activeLanguage = selectedLanguage ?? detectedLanguage;

  const fence = useMemo(() => getSafeFence(display), [display]);

  const markdown = [
    `### ${command.title}`,
    result.warning ? `> **Warning:** ${result.warning}` : "",
    result.message ? `_${result.message}_` : "",
    `${fence}${activeLanguage}\n${display || "(empty)"}\n${fence}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <Detail
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Command ID" text={command.id} />
          <Detail.Metadata.Label title="Syntax" text={activeLanguage} />
          <Detail.Metadata.Separator />
          {input !== undefined ? <Detail.Metadata.Label title="Input" text={formatStats(input)} /> : null}
          <Detail.Metadata.Label title="Output" text={formatStats(display)} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          {result.copyOnly ? (
            <Action
              title="Copy Result to Clipboard"
              icon={Icon.Clipboard}
              onAction={async () => {
                try {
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
                icon={Icon.Document}
                onAction={async () => {
                  try {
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
                    await deliverResult(command, result, "copy", { useHUD: true });
                  } catch (err) {
                    await showFailureToast(err, { title: "Failed to copy result" });
                  }
                }}
              />
            </>
          )}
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
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "u" },
                Windows: { modifiers: ["ctrl", "shift"], key: "u" },
              }}
              onAction={async () => {
                try {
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
          {result.clipboardText !== undefined && !result.copyOnly ? (
            <Action
              title="Copy Matched Text to Clipboard"
              icon={Icon.Clipboard}
              onAction={async () => {
                try {
                  await Clipboard.copy(result.clipboardText ?? "");
                  await showHUD("Copied matched text to clipboard");
                } catch (err) {
                  await showFailureToast(err, { title: "Failed to copy matched text" });
                }
              }}
            />
          ) : null}
          <ActionPanel.Submenu
            title="Syntax Highlight"
            icon={Icon.Code}
            shortcut={{
              macOS: { modifiers: ["cmd"], key: "l" },
              Windows: { modifiers: ["ctrl"], key: "l" },
            }}
          >
            {LANGUAGES.map((lang) => (
              <Action
                key={lang}
                title={lang === detectedLanguage ? `${lang} (Auto)` : lang}
                icon={lang === activeLanguage ? Icon.Checkmark : Icon.Dot}
                onAction={() => setSelectedLanguage(lang)}
              />
            ))}
          </ActionPanel.Submenu>
        </ActionPanel>
      }
    />
  );
}
