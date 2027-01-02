import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  Action,
  ActionPanel,
  Application,
  Clipboard,
  Detail,
  Icon,
  Keyboard,
  getApplications,
  getPreferenceValues,
  open,
  showHUD,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ENTITY_LABELS,
  EntityType,
  ScrubMode,
  ScrubResult,
  formatHudSummary,
  scrubText,
} from "./lib/scrubber";

const DUMPSCRUB_BREW_CMD = "brew install --cask bearcatty/tap/dumpscrub";
const DUMPSCRUB_URL = "https://dumpscrub.app";
const MAX_PREVIEW_CHARS = 4000;

async function findDumpScrubApp(): Promise<Application | null> {
  const knownPaths = [
    "/Applications/DumpScrub.app",
    path.join(os.homedir(), "Applications", "DumpScrub.app"),
  ];

  for (const appPath of knownPaths) {
    if (fs.existsSync(appPath)) {
      return { name: "DumpScrub", path: appPath };
    }
  }

  try {
    const apps = await getApplications();
    const match = apps.find(
      (app) =>
        app.name.toLowerCase() === "dumpscrub" ||
        app.bundleId?.toLowerCase().includes("dumpscrub") ||
        app.path.endsWith("/DumpScrub.app"),
    );
    return match ?? null;
  } catch {
    return null;
  }
}

function escapeFence(text: string): string {
  return text.replace(/```/g, "`\u200B``");
}

function buildPreviewMarkdown(
  result: ScrubResult | null,
  hasText: boolean,
): string {
  if (!hasText) {
    return "# Clipboard Is Empty\n\nCopy logs, SQL inserts, JSON payloads, or config snippets to your clipboard, then refresh to preview local PII redaction.";
  }

  if (!result) {
    return "Scanning clipboard locally...";
  }

  const sections: string[] = [];
  const modeTitle =
    result.mode === "pseudonymize"
      ? "Pseudonymize (Format-Preserving)"
      : "Mask ([REDACTED_*])";
  sections.push(`# DumpScrub Preview — ${modeTitle}`);

  if (result.totalReplacements === 0) {
    sections.push(
      "No PII, credentials, or tokens were detected in the current clipboard text.",
    );
  } else {
    const countRows: string[] = ["| Entity Type | Count |", "| :--- | ---: |"];
    for (const [type, count] of Object.entries(result.countsByType) as [
      EntityType,
      number,
    ][]) {
      if (count > 0) {
        countRows.push(`| ${ENTITY_LABELS[type]} | ${count} |`);
      }
    }
    sections.push(
      `## Detected Entities (${result.totalReplacements} total)\n\n${countRows.join("\n")}`,
    );

    if (result.samples.length > 0) {
      const sampleRows: string[] = [
        "| Type | Detected (Redacted) | Replacement |",
        "| :--- | :--- | :--- |",
      ];
      for (const sample of result.samples.slice(0, 10)) {
        sampleRows.push(
          `| ${ENTITY_LABELS[sample.type]} | \`${sample.preview.replace(/\|/g, "\\|")}\` | \`${sample.replacement.replace(/\|/g, "\\|")}\` |`,
        );
      }
      sections.push(`## Sample Mappings\n\n${sampleRows.join("\n")}`);
    }
  }

  const previewSlice =
    result.scrubbedText.length > MAX_PREVIEW_CHARS
      ? `${result.scrubbedText.slice(0, MAX_PREVIEW_CHARS)}\n\n... [truncated preview; full ${result.scrubbedText.length.toLocaleString("en-US")} chars will be copied]`
      : result.scrubbedText;

  sections.push(
    `## Scrubbed Output Preview\n\n\`\`\`text\n${escapeFence(previewSlice)}\n\`\`\``,
  );

  return sections.join("\n\n");
}

export default function PreviewScrubCommand() {
  const preferences = getPreferenceValues<Preferences>();
  const initialMode: ScrubMode =
    preferences.defaultMode === "mask" ? "mask" : "pseudonymize";

  const [mode, setMode] = useState<ScrubMode>(initialMode);
  const [clipboardText, setClipboardText] = useState<string>("");
  const [dumpScrubApp, setDumpScrubApp] = useState<Application | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadClipboard = useCallback(async () => {
    setIsLoading(true);
    try {
      const [text, app] = await Promise.all([
        Clipboard.readText(),
        findDumpScrubApp(),
      ]);
      setClipboardText(text ?? "");
      setDumpScrubApp(app);
    } catch (err) {
      await showFailureToast(err, { title: "Failed to read clipboard" });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClipboard();
  }, [loadClipboard]);

  const result = useMemo<ScrubResult | null>(() => {
    if (!clipboardText) return null;
    return scrubText(clipboardText, mode);
  }, [clipboardText, mode]);

  const nextMode: ScrubMode = mode === "pseudonymize" ? "mask" : "pseudonymize";
  const nextModeLabel = nextMode === "pseudonymize" ? "Pseudonymize" : "Mask";

  return (
    <Detail
      isLoading={isLoading}
      markdown={buildPreviewMarkdown(result, clipboardText.length > 0)}
      metadata={
        result ? (
          <Detail.Metadata>
            <Detail.Metadata.Label
              title="Mode"
              text={mode === "pseudonymize" ? "Pseudonymize" : "Mask"}
            />
            <Detail.Metadata.Label
              title="Total Scrubbed"
              text={String(result.totalReplacements)}
            />
            <Detail.Metadata.Label
              title="Clipboard Length"
              text={`${clipboardText.length.toLocaleString("en-US")} chars`}
            />
            <Detail.Metadata.Separator />
            {(Object.entries(result.countsByType) as [EntityType, number][])
              .filter(([, count]) => count > 0)
              .map(([type, count]) => (
                <Detail.Metadata.Label
                  key={type}
                  title={ENTITY_LABELS[type]}
                  text={String(count)}
                />
              ))}
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          {result ? (
            <ActionPanel.Section title="Scrubbed Output">
              <Action
                title="Copy Scrubbed Output"
                icon={Icon.Clipboard}
                onAction={async () => {
                  await Clipboard.copy(result.scrubbedText);
                  await showHUD(formatHudSummary(result));
                }}
              />
              <Action
                title="Paste Scrubbed Output to Active App"
                icon={Icon.TextInput}
                shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
                onAction={async () => {
                  await Clipboard.paste(result.scrubbedText);
                }}
              />
              <Action
                title={`Switch Mode to ${nextModeLabel}`}
                icon={Icon.Switch}
                shortcut={{ modifiers: ["cmd"], key: "m" }}
                onAction={() => setMode(nextMode)}
              />
              <Action
                title="Refresh from Clipboard"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={loadClipboard}
              />
            </ActionPanel.Section>
          ) : (
            <Action
              title="Refresh from Clipboard"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={loadClipboard}
            />
          )}

          <ActionPanel.Section title="Large Dumps">
            {dumpScrubApp ? (
              <Action
                title="Open Large Dumps in DumpScrub.app"
                icon={Icon.AppWindow}
                shortcut={Keyboard.Shortcut.Common.Open}
                onAction={async () => {
                  try {
                    await open(dumpScrubApp.path);
                  } catch (err) {
                    await showFailureToast(err, {
                      title: "Could not open DumpScrub.app",
                    });
                  }
                }}
              />
            ) : (
              <>
                <Action
                  title="Copy Homebrew Install Command"
                  icon={Icon.Terminal}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
                  onAction={async () => {
                    await Clipboard.copy(DUMPSCRUB_BREW_CMD);
                    await showHUD(
                      "Copied: brew install --cask bearcatty/tap/dumpscrub",
                    );
                  }}
                />
                <Action.OpenInBrowser
                  title="Open DumpScrub.app"
                  shortcut={Keyboard.Shortcut.Common.Open}
                  url={DUMPSCRUB_URL}
                />
              </>
            )}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
