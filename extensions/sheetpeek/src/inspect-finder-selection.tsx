import * as fs from "node:fs";
import * as path from "node:path";
import {
  Action,
  ActionPanel,
  Application,
  Clipboard,
  Detail,
  Icon,
  Keyboard,
  getSelectedFinderItems,
  open,
  showHUD,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useState } from "react";
import {
  SHEETPEEK_BREW_CMD,
  SHEETPEEK_URL,
  findSheetPeekApp,
} from "./lib/appHandoff";
import {
  TableInspectionResult,
  formatBytes,
  formatMarkdownPreview,
  formatMarkdownSchema,
  generateCreateTableSQL,
  generateJsonSchema,
  inspectTableFile,
  isSupportedTableFile,
} from "./lib/tableInspector";

function buildFullDetailMarkdown(result: TableInspectionResult): string {
  const parts: string[] = [];
  parts.push(`# ${result.fileName}`);
  parts.push(`## Inferred Schema (${result.columnCount} columns)`);
  parts.push(formatMarkdownSchema(result));

  const preview = formatMarkdownPreview(result, 10);
  if (preview) {
    parts.push(`## Sample Rows (first ${result.sampleRows.length})`);
    parts.push(preview);
  }

  if (result.notes.length > 0) {
    parts.push(`## Notes\n${result.notes.map((n) => `- ${n}`).join("\n")}`);
  }

  return parts.join("\n\n");
}

function formatRowCount(result: TableInspectionResult): string {
  if (result.rowCount === null) return "Unknown";
  const formatted = result.rowCount.toLocaleString("en-US");
  return result.rowCountEstimated ? `~${formatted} (est.)` : formatted;
}

export default function InspectFinderSelectionCommand() {
  const [result, setResult] = useState<TableInspectionResult | null>(null);
  const [emptyReason, setEmptyReason] = useState<string | null>(null);
  const [sheetPeekApp, setSheetPeekApp] = useState<Application | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      setIsLoading(true);
      const installedApp = await findSheetPeekApp();

      let selectedPath: string | null = null;
      try {
        const items = await getSelectedFinderItems();
        for (const item of items) {
          if (
            isSupportedTableFile(item.path) &&
            fs.existsSync(item.path) &&
            fs.statSync(item.path).isFile()
          ) {
            selectedPath = item.path;
            break;
          }
        }
      } catch {
        // Finder unavailable or no active window
      }

      if (!selectedPath) {
        if (!cancelled) {
          setSheetPeekApp(installedApp);
          setEmptyReason(
            "Select a `.csv`, `.tsv`, `.jsonl`, `.ndjson`, or `.parquet` file in Finder, then run this command again.",
          );
          setIsLoading(false);
        }
        return;
      }

      try {
        const inspected = inspectTableFile(selectedPath);
        if (!cancelled) {
          setSheetPeekApp(installedApp);
          setResult(inspected);
          setIsLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setSheetPeekApp(installedApp);
          setEmptyReason(
            err instanceof Error
              ? err.message
              : "Failed to inspect selected file.",
          );
          setIsLoading(false);
        }
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!result && !isLoading) {
    return (
      <Detail
        markdown={`# No Tabular File Selected in Finder\n\n${emptyReason ?? ""}`}
        actions={
          <ActionPanel>
            {sheetPeekApp ? (
              <Action
                title="Open SheetPeek.app"
                icon={Icon.AppWindow}
                onAction={() => open(sheetPeekApp.path)}
              />
            ) : (
              <>
                <Action
                  title="Copy Homebrew Install Command"
                  icon={Icon.Terminal}
                  onAction={async () => {
                    await Clipboard.copy(SHEETPEEK_BREW_CMD);
                    await showHUD(
                      "Copied: brew install --cask bearcatty/tap/sheetpeek",
                    );
                  }}
                />
                <Action.OpenInBrowser
                  title="Open SheetPeek.app"
                  shortcut={Keyboard.Shortcut.Common.Open}
                  url={SHEETPEEK_URL}
                />
              </>
            )}
          </ActionPanel>
        }
      />
    );
  }

  return (
    <Detail
      isLoading={isLoading}
      markdown={
        result
          ? buildFullDetailMarkdown(result)
          : "Inspecting Finder selection..."
      }
      metadata={
        result ? (
          <Detail.Metadata>
            <Detail.Metadata.Label
              title="Format"
              text={result.format.toUpperCase()}
            />
            <Detail.Metadata.Label
              title="File Size"
              text={formatBytes(result.fileSizeBytes)}
            />
            <Detail.Metadata.Label title="Rows" text={formatRowCount(result)} />
            <Detail.Metadata.Label
              title="Columns"
              text={String(result.columnCount)}
            />
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label
              title="Directory"
              text={path.dirname(result.filePath)}
            />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        result ? (
          <ActionPanel>
            <ActionPanel.Section title="SheetPeek">
              {sheetPeekApp ? (
                <Action
                  title="Open in SheetPeek.app"
                  icon={Icon.AppWindow}
                  shortcut={Keyboard.Shortcut.Common.Open}
                  onAction={async () => {
                    try {
                      await open(result.filePath, sheetPeekApp);
                    } catch (err) {
                      await showFailureToast(err, {
                        title: "Could not open in SheetPeek.app",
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
                      await Clipboard.copy(SHEETPEEK_BREW_CMD);
                      await showHUD(
                        "Copied: brew install --cask bearcatty/tap/sheetpeek",
                      );
                    }}
                  />
                  <Action.OpenInBrowser
                    title="Open SheetPeek.app"
                    shortcut={Keyboard.Shortcut.Common.Open}
                    url={SHEETPEEK_URL}
                  />
                </>
              )}
            </ActionPanel.Section>

            <ActionPanel.Section title="Export Schema & Preview">
              <Action
                title="Copy Markdown Schema"
                icon={Icon.Clipboard}
                shortcut={{ modifiers: ["cmd"], key: "c" }}
                onAction={async () => {
                  await Clipboard.copy(formatMarkdownSchema(result));
                  await showHUD("Copied Markdown schema");
                }}
              />
              <Action
                title="Copy SQL CREATE TABLE"
                icon={Icon.Code}
                shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
                onAction={async () => {
                  await Clipboard.copy(generateCreateTableSQL(result));
                  await showHUD("Copied SQL CREATE TABLE");
                }}
              />
              <Action
                title="Copy JSON Schema"
                icon={Icon.CodeBlock}
                shortcut={{ modifiers: ["cmd", "shift"], key: "j" }}
                onAction={async () => {
                  await Clipboard.copy(generateJsonSchema(result));
                  await showHUD("Copied JSON Schema");
                }}
              />
              {result.sampleRows.length > 0 ? (
                <Action
                  title="Copy Markdown Preview (10 Rows)"
                  icon={Icon.List}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
                  onAction={async () => {
                    await Clipboard.copy(formatMarkdownPreview(result, 10));
                    await showHUD("Copied Markdown preview table");
                  }}
                />
              ) : null}
            </ActionPanel.Section>

            <ActionPanel.Section title="File">
              <Action.ShowInFinder path={result.filePath} />
              <Action.CopyToClipboard
                title="Copy File Path"
                content={result.filePath}
              />
            </ActionPanel.Section>
          </ActionPanel>
        ) : undefined
      }
    />
  );
}
