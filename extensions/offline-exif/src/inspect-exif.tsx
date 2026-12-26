import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  Keyboard,
  List,
  Toast,
  getSelectedFinderItems,
  showInFinder,
  showToast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import * as fs from "node:fs";
import * as path from "node:path";
import { useCallback, useMemo, useState } from "react";
import { formatBytes } from "./lib/exif";
import {
  FileScrubSuccess,
  InspectedPhoto,
  formatPlainTextReport,
  inspectPhotoFile,
  isInspectablePath,
  scrubPhotoFile,
} from "./lib/files";

interface PhotoEntry {
  photo: InspectedPhoto;
  cleanOutcome?: FileScrubSuccess;
}

interface SelectionLoadResult {
  entries: InspectedPhoto[];
  skippedCount: number;
  sourceNote: string;
}

function loadPhotosFromPaths(
  filePaths: string[],
  label: string,
): SelectionLoadResult {
  const entries: InspectedPhoto[] = [];
  let skippedCount = 0;

  for (const filePath of filePaths) {
    try {
      const stat = fs.statSync(filePath);
      if (!stat.isFile() || !isInspectablePath(filePath)) {
        skippedCount++;
        continue;
      }
      entries.push(inspectPhotoFile(filePath));
    } catch {
      skippedCount++;
    }
  }

  return {
    entries,
    skippedCount,
    sourceNote: label,
  };
}

function buildDetailMarkdown(entry: PhotoEntry): string {
  const { photo, cleanOutcome } = entry;
  const { metadata } = photo;
  const lines: string[] = [];

  lines.push(`# ${photo.fileName}`);
  lines.push("");

  if (metadata.isTruncated) {
    lines.push("**Warning: Truncated or Invalid JPEG Structure**");
    lines.push("");
  } else if (metadata.hasGps && metadata.gps) {
    lines.push("**Privacy Risk: GPS Location Found**");
    lines.push("");
    lines.push(`- **Decimal:** \`${metadata.gps.decimalFormatted}\``);
    lines.push(`- **DMS:** ${metadata.gps.dms}`);
    if (metadata.gps.altitudeMeters !== null) {
      lines.push(`- **Altitude:** ${metadata.gps.altitudeMeters} m`);
    }
    lines.push("");
  } else if (metadata.hasAnyMetadata) {
    lines.push("**Privacy Risk: No GPS Found (EXIF or Metadata Present)**");
    lines.push("");
  } else {
    lines.push("**Privacy Risk: No GPS or EXIF Metadata Found**");
    lines.push("");
  }

  if (cleanOutcome) {
    const saved = formatBytes(cleanOutcome.result.bytesRemoved);
    const notes: string[] = ["lossless"];
    if (cleanOutcome.result.preservedIccProfile) {
      notes.push("ICC color profile preserved");
    }
    if (cleanOutcome.result.preservedOrientation !== null) {
      notes.push(
        `orientation ${cleanOutcome.result.preservedOrientation} preserved`,
      );
    }
    lines.push(
      `> Clean copy saved: \`${cleanOutcome.outputFileName}\` (${saved} removed, ${notes.join(" · ")}). Original file untouched.`,
    );
    lines.push("");
  }

  if (!metadata.canLosslessScrub) {
    lines.push(
      `> Read-only inspection for ${metadata.format}. Lossless binary scrubbing currently supports JPEG files.`,
    );
    lines.push("");
  }

  if (metadata.segments.length > 0) {
    lines.push("## Segments");
    lines.push("");
    for (const seg of metadata.segments) {
      const status = seg.isMetadata ? "stripped on scrub" : "preserved";
      lines.push(`- **${seg.name}** (${formatBytes(seg.length)}, ${status})`);
    }
    lines.push("");
  }

  if (metadata.rawTags.length > 0) {
    lines.push(`## Parsed Tags (${metadata.rawTags.length})`);
    lines.push("");
    const preview = metadata.rawTags.slice(0, 20);
    for (const tag of preview) {
      lines.push(`- \`${tag.group}\` **${tag.name}**: ${tag.value}`);
    }
    if (metadata.rawTags.length > preview.length) {
      lines.push(
        `- ...and ${metadata.rawTags.length - preview.length} more tags`,
      );
    }
  }

  return lines.join("\n");
}

function ManualPhotoPickerForm({
  onSelectFiles,
}: {
  onSelectFiles: (paths: string[]) => void;
}) {
  const { pop } = useNavigation();

  function handleSubmit(values: { files: string[] }) {
    const selected = (values.files || []).filter((p) => {
      try {
        return fs.statSync(p).isFile();
      } catch {
        return false;
      }
    });
    if (selected.length === 0) {
      void showToast({
        style: Toast.Style.Failure,
        title: "No photo files chosen",
        message: "Select one or more JPEG, PNG, WebP, or HEIC files.",
      });
      return;
    }
    onSelectFiles(selected);
    pop();
  }

  return (
    <Form
      navigationTitle="Choose Photos Offline"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Inspect Selected Photos"
            icon={Icon.MagnifyingGlass}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="files"
        title="Photo Files"
        allowMultipleSelection
        canChooseDirectories={false}
        canChooseFiles
        info="Processed 100% locally offline. Supports JPEG, PNG, WebP, and HEIC inspection; lossless EXIF scrubbing supports JPEG."
      />
    </Form>
  );
}

async function fetchFinderSelection(): Promise<SelectionLoadResult> {
  try {
    const items = await getSelectedFinderItems();
    const paths = items.map((item) => item.path);
    return loadPhotosFromPaths(paths, "Finder Selection");
  } catch {
    return {
      entries: [],
      skippedCount: 0,
      sourceNote: "No Finder Selection",
    };
  }
}

export default function InspectExifCommand() {
  const [manualSelection, setManualSelection] =
    useState<SelectionLoadResult | null>(null);
  const [cleanOutcomes, setCleanOutcomes] = useState<
    Record<string, FileScrubSuccess>
  >({});

  const {
    data: finderSelection,
    isLoading: isFinderLoading,
    revalidate: revalidateFinder,
  } = usePromise(fetchFinderSelection);

  const activeSelection = useMemo<SelectionLoadResult>(() => {
    if (manualSelection) return manualSelection;
    if (finderSelection) return finderSelection;
    return {
      entries: [],
      skippedCount: 0,
      sourceNote: "Finder Selection",
    };
  }, [manualSelection, finderSelection]);

  const entries = useMemo<PhotoEntry[]>(
    () =>
      activeSelection.entries.map((photo) => ({
        photo,
        cleanOutcome: cleanOutcomes[photo.filePath],
      })),
    [activeSelection.entries, cleanOutcomes],
  );

  const isLoading = !manualSelection && isFinderLoading;
  const skippedCount = activeSelection.skippedCount;
  const sourceNote = activeSelection.sourceNote;

  const handleManualSelect = useCallback((paths: string[]) => {
    setCleanOutcomes({});
    setManualSelection(loadPhotosFromPaths(paths, "Manual Selection"));
  }, []);

  const handleRefreshFinder = useCallback(() => {
    setManualSelection(null);
    setCleanOutcomes({});
    revalidateFinder();
  }, [revalidateFinder]);

  const handleStripSingle = useCallback(async (entry: PhotoEntry) => {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Stripping ${entry.photo.fileName}...`,
    });

    try {
      const outcome = scrubPhotoFile(entry.photo.filePath);
      if (outcome.status === "skipped") {
        toast.style = Toast.Style.Failure;
        toast.title = "Skipped non-JPEG file";
        toast.message = outcome.reason;
        return;
      }

      setCleanOutcomes((prev) => ({
        ...prev,
        [entry.photo.filePath]: outcome,
      }));

      toast.style = Toast.Style.Success;
      toast.title = `Saved ${outcome.outputFileName}`;
      toast.message = `${formatBytes(outcome.result.bytesRemoved)} stripped offline · Original untouched`;
      toast.primaryAction = {
        title: "Reveal Clean Copy in Finder",
        onAction: () => {
          void showInFinder(outcome.outputPath);
        },
      };
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to strip metadata";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }, []);

  const handleStripAll = useCallback(async () => {
    if (entries.length === 0) return;

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Stripping ${entries.length} selected photo(s)...`,
    });

    let cleaned = 0;
    let skipped = 0;
    let failed = 0;
    let firstError = "";
    let lastOutputPath = "";
    const outcomes: Record<string, FileScrubSuccess> = {};

    for (const entry of entries) {
      try {
        const outcome = scrubPhotoFile(entry.photo.filePath);
        if (outcome.status === "cleaned") {
          cleaned++;
          lastOutputPath = outcome.outputPath;
          outcomes[entry.photo.filePath] = outcome;
        } else {
          skipped++;
        }
      } catch (error) {
        failed++;
        if (!firstError) {
          firstError = error instanceof Error ? error.message : String(error);
        }
      }
    }

    if (cleaned > 0) {
      setCleanOutcomes((prev) => ({ ...prev, ...outcomes }));
    }

    if (cleaned === 0) {
      const parts: string[] = [];
      if (skipped > 0) parts.push(`${skipped} unsupported/non-JPEG skipped`);
      if (failed > 0) parts.push(`${failed} failed`);
      toast.style = Toast.Style.Failure;
      toast.title =
        failed > 0 && skipped === 0
          ? `Failed to clean ${failed} photo(s)`
          : "No JPEG photos cleaned";
      toast.message =
        failed > 0 && firstError
          ? `${parts.join(" · ")} (${firstError})`
          : `${parts.join(" · ")}. Lossless scrubbing supports JPEG.`;
      return;
    }

    const extra: string[] = [];
    if (skipped > 0) extra.push(`Skipped ${skipped} non-JPEG`);
    if (failed > 0) extra.push(`${failed} failed`);

    if (failed > 0) {
      toast.style = Toast.Style.Failure;
      toast.title = `Cleaned ${cleaned} photo(s), ${failed} failed`;
      toast.message = [
        ...extra,
        firstError || "Check file permissions or JPEG integrity",
      ].join(" · ");
    } else {
      toast.style = Toast.Style.Success;
      toast.title = `Cleaned ${cleaned} photo(s) offline`;
      toast.message =
        skipped > 0
          ? `Skipped ${skipped} non-JPEG · Originals untouched`
          : "Originals untouched";
    }

    if (lastOutputPath) {
      toast.primaryAction = {
        title: "Reveal Clean Copy in Finder",
        onAction: () => {
          void showInFinder(lastOutputPath);
        },
      };
    }
  }, [entries]);

  const scrubbableCount = entries.filter(
    (e) => e.photo.metadata.canLosslessScrub,
  ).length;

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={entries.length > 0}
      searchBarPlaceholder="Filter selected photos..."
    >
      {entries.length === 0 ? (
        <List.EmptyView
          icon={Icon.Shield}
          title="No Photos Selected in Finder"
          description={
            skippedCount > 0
              ? `Skipped ${skippedCount} unsupported item(s). Select JPEG, PNG, WebP, or HEIC files in Finder, or choose files manually.`
              : "Select one or more photos in Finder, or press Enter to pick photo files manually. 100% offline."
          }
          actions={
            <ActionPanel>
              <Action.Push
                title="Choose Photos Manually"
                icon={Icon.Finder}
                target={
                  <ManualPhotoPickerForm onSelectFiles={handleManualSelect} />
                }
              />
              <Action
                title="Refresh Finder Selection"
                icon={Icon.ArrowClockwise}
                onAction={handleRefreshFinder}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title={sourceNote}>
          {entries.map((entry) => {
            const { photo, cleanOutcome } = entry;
            const { metadata } = photo;
            const exposureParts = [
              metadata.summary.focalLength,
              metadata.summary.aperture,
              metadata.summary.shutterSpeed,
              metadata.summary.iso,
            ].filter(Boolean);

            const statusIcon = metadata.isTruncated
              ? { source: Icon.Warning, tintColor: Color.Red }
              : metadata.hasGps
                ? { source: Icon.ExclamationMark, tintColor: Color.Red }
                : metadata.hasAnyMetadata
                  ? { source: Icon.Info, tintColor: Color.Orange }
                  : { source: Icon.CheckCircle, tintColor: Color.Green };

            const riskTag = metadata.isTruncated
              ? { value: "Truncated", color: Color.Red }
              : metadata.hasGps
                ? { value: "GPS Found", color: Color.Red }
                : metadata.hasAnyMetadata
                  ? { value: "EXIF Found", color: Color.Orange }
                  : { value: "Clean", color: Color.Green };

            return (
              <List.Item
                key={photo.filePath}
                title={photo.fileName}
                icon={statusIcon}
                accessories={[
                  { tag: riskTag },
                  { text: metadata.byteSizeFormatted },
                ]}
                detail={
                  <List.Item.Detail
                    markdown={buildDetailMarkdown(entry)}
                    metadata={
                      <List.Item.Detail.Metadata>
                        <List.Item.Detail.Metadata.TagList title="Privacy Risk">
                          {metadata.hasGps ? (
                            <List.Item.Detail.Metadata.TagList.Item
                              text="GPS Location Found"
                              color={Color.Red}
                            />
                          ) : (
                            <List.Item.Detail.Metadata.TagList.Item
                              text="No GPS Found"
                              color={Color.Green}
                            />
                          )}
                          {metadata.hasAnyMetadata && !metadata.hasGps ? (
                            <List.Item.Detail.Metadata.TagList.Item
                              text="Metadata Present"
                              color={Color.Orange}
                            />
                          ) : null}
                        </List.Item.Detail.Metadata.TagList>

                        <List.Item.Detail.Metadata.Label
                          title="GPS Coordinates"
                          text={
                            metadata.gps
                              ? metadata.gps.decimalFormatted
                              : "None"
                          }
                        />
                        {metadata.gps ? (
                          <List.Item.Detail.Metadata.Label
                            title="GPS (DMS)"
                            text={metadata.gps.dms}
                          />
                        ) : null}

                        <List.Item.Detail.Metadata.Separator />

                        <List.Item.Detail.Metadata.Label
                          title="Camera"
                          text={metadata.summary.camera || "Not recorded"}
                        />
                        <List.Item.Detail.Metadata.Label
                          title="Lens"
                          text={metadata.summary.lens || "Not recorded"}
                        />
                        {exposureParts.length > 0 ? (
                          <List.Item.Detail.Metadata.Label
                            title="Exposure"
                            text={exposureParts.join(" · ")}
                          />
                        ) : null}
                        <List.Item.Detail.Metadata.Label
                          title="Capture Date"
                          text={metadata.summary.dateTaken || "Not recorded"}
                        />
                        <List.Item.Detail.Metadata.Label
                          title="Dimensions"
                          text={metadata.summary.dimensions || "Unknown"}
                        />
                        {metadata.summary.orientation ? (
                          <List.Item.Detail.Metadata.Label
                            title="Orientation"
                            text={metadata.summary.orientation}
                          />
                        ) : null}

                        <List.Item.Detail.Metadata.Separator />

                        <List.Item.Detail.Metadata.Label
                          title="File Size"
                          text={`${metadata.byteSizeFormatted} (${metadata.format})`}
                        />
                        {metadata.tiffEndian ? (
                          <List.Item.Detail.Metadata.Label
                            title="TIFF Byte Order"
                            text={metadata.tiffEndian}
                          />
                        ) : null}
                        <List.Item.Detail.Metadata.TagList title="Metadata Segments">
                          {metadata.metadataKinds.length > 0 ? (
                            metadata.metadataKinds.map((kind) => (
                              <List.Item.Detail.Metadata.TagList.Item
                                key={kind}
                                text={kind}
                                color={
                                  kind === "GPS" ? Color.Red : Color.Orange
                                }
                              />
                            ))
                          ) : (
                            <List.Item.Detail.Metadata.TagList.Item
                              text="None"
                              color={Color.Green}
                            />
                          )}
                          {metadata.hasIccProfile ? (
                            <List.Item.Detail.Metadata.TagList.Item
                              text="ICC Color (Preserved)"
                              color={Color.Blue}
                            />
                          ) : null}
                          {metadata.hasOrientationOnlyExif ? (
                            <List.Item.Detail.Metadata.TagList.Item
                              text="Orientation Only (Preserved)"
                              color={Color.Blue}
                            />
                          ) : null}
                        </List.Item.Detail.Metadata.TagList>

                        {cleanOutcome ? (
                          <>
                            <List.Item.Detail.Metadata.Separator />
                            <List.Item.Detail.Metadata.Label
                              title="Clean Copy"
                              text={path.basename(cleanOutcome.outputPath)}
                            />
                          </>
                        ) : null}
                      </List.Item.Detail.Metadata>
                    }
                  />
                }
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Offline Metadata Actions">
                      {metadata.canLosslessScrub ? (
                        <Action
                          title="Strip EXIF & Save Clean Copy"
                          icon={Icon.Shield}
                          onAction={() => void handleStripSingle(entry)}
                        />
                      ) : null}
                      {cleanOutcome ? (
                        <Action
                          title="Reveal Clean Copy in Finder"
                          icon={Icon.Finder}
                          onAction={() =>
                            void showInFinder(cleanOutcome.outputPath)
                          }
                        />
                      ) : null}
                      <Action
                        title="Reveal Original in Finder"
                        icon={Icon.Finder}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                        onAction={() => void showInFinder(photo.filePath)}
                      />
                      {scrubbableCount > 0 ? (
                        <Action
                          title={
                            scrubbableCount > 1
                              ? `Strip All Selected Photos (${scrubbableCount})`
                              : "Strip All Selected Photos"
                          }
                          icon={Icon.Layers}
                          shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
                          onAction={() => void handleStripAll()}
                        />
                      ) : null}
                    </ActionPanel.Section>

                    <ActionPanel.Section title="Copy">
                      {metadata.gps ? (
                        <Action.CopyToClipboard
                          title="Copy GPS Coordinates"
                          content={metadata.gps.decimalFormatted}
                          shortcut={{ modifiers: ["cmd"], key: "g" }}
                        />
                      ) : null}
                      <Action.CopyToClipboard
                        title="Copy Metadata Summary"
                        content={formatPlainTextReport(photo)}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    </ActionPanel.Section>

                    <ActionPanel.Section title="Selection">
                      <Action.Push
                        title="Choose Photos Manually"
                        icon={Icon.Document}
                        shortcut={Keyboard.Shortcut.Common.Open}
                        target={
                          <ManualPhotoPickerForm
                            onSelectFiles={handleManualSelect}
                          />
                        }
                      />
                      <Action
                        title="Refresh Finder Selection"
                        icon={Icon.ArrowClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={handleRefreshFinder}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
