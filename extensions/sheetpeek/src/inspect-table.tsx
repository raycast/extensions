import * as fs from "node:fs";
import * as path from "node:path";
import {
  Action,
  ActionPanel,
  Application,
  Clipboard,
  Color,
  Icon,
  Keyboard,
  List,
  getPreferenceValues,
  getSelectedFinderItems,
  open,
  showHUD,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import {
  SHEETPEEK_BREW_CMD,
  SHEETPEEK_URL,
  findSheetPeekApp,
} from "./lib/appHandoff";
import {
  DiscoveredFile,
  TableInspectionResult,
  discoverLocalTabularFiles,
  formatBytes,
  formatMarkdownPreview,
  formatMarkdownSchema,
  generateCreateTableSQL,
  generateJsonSchema,
  getFormatFromPath,
  inspectTableFile,
  isSupportedTableFile,
} from "./lib/tableInspector";

function buildDetailMarkdown(result: TableInspectionResult): string {
  const sections: string[] = [];
  sections.push(`# ${result.fileName}`);
  sections.push(`## Inferred Schema (${result.columnCount} columns)`);
  sections.push(formatMarkdownSchema(result));

  const previewTable = formatMarkdownPreview(result, 10);
  if (previewTable) {
    sections.push(`## Sample Rows (first ${result.sampleRows.length})`);
    sections.push(previewTable);
  }

  if (result.notes.length > 0) {
    sections.push(`## Notes\n${result.notes.map((n) => `- ${n}`).join("\n")}`);
  }

  return sections.join("\n\n");
}

function formatRowCount(result: TableInspectionResult): string {
  if (result.rowCount === null) return "Unknown";
  const formatted = result.rowCount.toLocaleString("en-US");
  return result.rowCountEstimated ? `~${formatted} (est.)` : formatted;
}

function delimiterLabel(delimiter?: string): string {
  if (!delimiter) return "—";
  if (delimiter === "\t") return "Tab (\\t)";
  if (delimiter === ";") return "Semicolon (;)";
  if (delimiter === ",") return "Comma (,)";
  return delimiter;
}

export default function InspectTableCommand() {
  const preferences = getPreferenceValues<Preferences>();
  const [files, setFiles] = useState<DiscoveredFile[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspections, setInspections] = useState<
    Record<string, TableInspectionResult>
  >({});
  const [inspectionErrors, setInspectionErrors] = useState<
    Record<string, string>
  >({});
  const [sheetPeekApp, setSheetPeekApp] = useState<Application | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setIsLoading(true);
      const finderFiles: DiscoveredFile[] = [];
      const seen = new Set<string>();

      try {
        const selectedItems = await getSelectedFinderItems();
        for (const item of selectedItems) {
          if (!isSupportedTableFile(item.path)) continue;
          const format = getFormatFromPath(item.path);
          if (!format) continue;
          try {
            const stat = fs.statSync(item.path);
            if (!stat.isFile()) continue;
            seen.add(item.path);
            finderFiles.push({
              filePath: item.path,
              fileName: path.basename(item.path),
              directory: path.dirname(item.path),
              sizeBytes: stat.size,
              mtimeMs: stat.mtimeMs,
              format,
              source: "finder",
            });
          } catch {
            // Skip unreadable Finder items safely
          }
        }
      } catch {
        // Finder may not be frontmost or may have no selection
      }

      const recentFiles = discoverLocalTabularFiles(
        preferences.extraDirectory,
      ).filter((f) => !seen.has(f.filePath));
      const combined = [...finderFiles, ...recentFiles];
      const installedApp = await findSheetPeekApp();

      if (!cancelled) {
        setFiles(combined);
        setSheetPeekApp(installedApp);
        if (combined.length > 0) {
          setSelectedId(combined[0].filePath);
        }
        setIsLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [preferences.extraDirectory]);

  useEffect(() => {
    if (!selectedId) return;
    if (inspections[selectedId] || inspectionErrors[selectedId]) return;

    try {
      const result = inspectTableFile(selectedId);
      setInspections((prev) => ({ ...prev, [selectedId]: result }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to inspect file";
      setInspectionErrors((prev) => ({ ...prev, [selectedId]: msg }));
    }
  }, [selectedId, inspections, inspectionErrors]);

  const finderSection = useMemo(
    () => files.filter((f) => f.source === "finder"),
    [files],
  );
  const recentSection = useMemo(
    () => files.filter((f) => f.source === "recent"),
    [files],
  );

  const renderItem = (file: DiscoveredFile) => {
    const result = inspections[file.filePath];
    const errorMsg = inspectionErrors[file.filePath];

    const detailMarkdown = errorMsg
      ? `# ${file.fileName}\n\nUnable to inspect file: ${errorMsg}`
      : result
        ? buildDetailMarkdown(result)
        : `# ${file.fileName}\n\nInspecting bounded sample...`;

    return (
      <List.Item
        key={file.filePath}
        id={file.filePath}
        title={file.fileName}
        subtitle={file.format.toUpperCase()}
        accessories={[{ text: formatBytes(file.sizeBytes) }]}
        icon={{
          source: Icon.Document,
          tintColor:
            file.source === "finder" ? Color.Blue : Color.SecondaryText,
        }}
        detail={
          <List.Item.Detail
            markdown={detailMarkdown}
            metadata={
              result ? (
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.Label
                    title="Format"
                    text={result.format.toUpperCase()}
                  />
                  <List.Item.Detail.Metadata.Label
                    title="File Size"
                    text={formatBytes(result.fileSizeBytes)}
                  />
                  <List.Item.Detail.Metadata.Label
                    title="Rows"
                    text={formatRowCount(result)}
                  />
                  <List.Item.Detail.Metadata.Label
                    title="Columns"
                    text={String(result.columnCount)}
                  />
                  {result.delimiter ? (
                    <List.Item.Detail.Metadata.Label
                      title="Delimiter"
                      text={delimiterLabel(result.delimiter)}
                    />
                  ) : null}
                  <List.Item.Detail.Metadata.Separator />
                  <List.Item.Detail.Metadata.Label
                    title="Location"
                    text={path.dirname(result.filePath)}
                  />
                </List.Item.Detail.Metadata>
              ) : undefined
            }
          />
        }
        actions={
          <ActionPanel>
            <ActionPanel.Section title="SheetPeek">
              {sheetPeekApp ? (
                <Action
                  title="Open in SheetPeek.app"
                  icon={Icon.AppWindow}
                  shortcut={Keyboard.Shortcut.Common.Open}
                  onAction={async () => {
                    try {
                      await open(file.filePath, sheetPeekApp);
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

            {result ? (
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
            ) : null}

            <ActionPanel.Section title="File">
              <Action.ShowInFinder path={file.filePath} />
              <Action.CopyToClipboard
                title="Copy File Path"
                content={file.filePath}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={files.length > 0}
      searchBarPlaceholder="Filter local CSV, TSV, JSONL, or Parquet files..."
      onSelectionChange={(id) => {
        if (id) setSelectedId(id);
      }}
    >
      {files.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.Document}
          title="No Local Tabular Files Found"
          description="Select a .csv, .tsv, .jsonl, .ndjson, or .parquet file in Finder or place one in Downloads, Desktop, or Documents."
        />
      ) : (
        <>
          {finderSection.length > 0 ? (
            <List.Section title="Selected in Finder">
              {finderSection.map(renderItem)}
            </List.Section>
          ) : null}
          {recentSection.length > 0 ? (
            <List.Section title="Recent Local Tables">
              {recentSection.map(renderItem)}
            </List.Section>
          ) : null}
        </>
      )}
    </List>
  );
}
