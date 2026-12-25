import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  List,
  Toast,
  getSelectedFinderItems,
  showInFinder,
  showToast,
  useNavigation,
} from "@raycast/api";
import * as fs from "node:fs";
import * as path from "node:path";
import { useCallback, useEffect, useState } from "react";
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

function buildDetailMarkdown(entry: PhotoEntry): string {
  const { photo, cleanOutcome } = entry;
  const { metadata } = photo;
  const lines: string[] = [];

  lines.push(`# ${photo.fileName}`);
  lines.push("");

  if (metadata.hasGps && metadata.gps) {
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
    const iccNote = cleanOutcome.result.preservedIccProfile
      ? " · ICC color profile preserved"
      : "";
    lines.push(
      `> Clean copy saved: \`${cleanOutcome.outputFileName}\` (${saved} removed, lossless${iccNote}). Original file untouched.`,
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

export default function InspectExifCommand() {
  const [entries, setEntries] = useState<PhotoEntry[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [skippedCount, setSkippedCount] = useState<number>(0);
  const [sourceNote, setSourceNote] = useState<string>("Finder Selection");

  const loadPaths = useCallback((filePaths: string[], label: string) => {
    const loaded: PhotoEntry[] = [];
    let skipped = 0;

    for (const filePath of filePaths) {
      try {
        const stat = fs.statSync(filePath);
        if (!stat.isFile() || !isInspectablePath(filePath)) {
          skipped++;
          continue;
        }
        const photo = inspectPhotoFile(filePath);
        loaded.push({ photo });
      } catch {
        skipped++;
      }
    }

    setEntries(loaded);
    setSkippedCount(skipped);
    setSourceNote(label);
    setIsLoading(false);
  }, []);

  const loadFromFinder = useCallback(async () => {
    setIsLoading(true);
    try {
      const items = await getSelectedFinderItems();
      const paths = items.map((item) => item.path);
      loadPaths(paths, "Finder Selection");
    } catch {
      setEntries([]);
      setSkippedCount(0);
      setSourceNote("No Finder Selection");
      setIsLoading(false);
    }
  }, [loadPaths]);

  useEffect(() => {
    void loadFromFinder();
  }, [loadFromFinder]);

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

      setEntries((prev) =>
        prev.map((item) =>
          item.photo.filePath === entry.photo.filePath
            ? { ...item, cleanOutcome: outcome }
            : item,
        ),
      );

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
    let lastOutputPath = "";
    const outcomes = new Map<string, FileScrubSuccess>();

    for (const entry of entries) {
      try {
        const outcome = scrubPhotoFile(entry.photo.filePath);
        if (outcome.status === "cleaned") {
          cleaned++;
          lastOutputPath = outcome.outputPath;
          outcomes.set(entry.photo.filePath, outcome);
        } else {
          skipped++;
        }
      } catch {
        skipped++;
      }
    }

    if (outcomes.size > 0) {
      setEntries((prev) =>
        prev.map((item) => {
          const matched = outcomes.get(item.photo.filePath);
          return matched ? { ...item, cleanOutcome: matched } : item;
        }),
      );
    }

    if (cleaned === 0) {
      toast.style = Toast.Style.Failure;
      toast.title = "No JPEG photos cleaned";
      toast.message = `Skipped ${skipped} unsupported file(s). Lossless scrubbing supports JPEG.`;
      return;
    }

    toast.style = Toast.Style.Success;
    toast.title = `Cleaned ${cleaned} photo(s) offline`;
    toast.message =
      skipped > 0
        ? `Skipped ${skipped} non-JPEG · Originals untouched`
        : "Originals untouched";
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
      navigationTitle={`Inspect Photo EXIF & GPS (${sourceNote})`}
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
                  <ManualPhotoPickerForm
                    onSelectFiles={(paths) =>
                      loadPaths(paths, "Manual Selection")
                    }
                  />
                }
              />
              <Action
                title="Refresh Finder Selection"
                icon={Icon.ArrowClockwise}
                onAction={() => void loadFromFinder()}
              />
            </ActionPanel>
          }
        />
      ) : (
        entries.map((entry) => {
          const { photo, cleanOutcome } = entry;
          const { metadata } = photo;
          const exposureParts = [
            metadata.summary.focalLength,
            metadata.summary.aperture,
            metadata.summary.shutterSpeed,
            metadata.summary.iso,
          ].filter(Boolean);

          const statusIcon = metadata.hasGps
            ? { source: Icon.ExclamationMark, tintColor: Color.Red }
            : metadata.hasAnyMetadata
              ? { source: Icon.Info, tintColor: Color.Orange }
              : { source: Icon.CheckCircle, tintColor: Color.Green };

          const riskTag = metadata.hasGps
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
                          metadata.gps ? metadata.gps.decimalFormatted : "None"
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
                              color={kind === "GPS" ? Color.Red : Color.Orange}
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
                        // eslint-disable-next-line @raycast/prefer-title-case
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
                      shortcut={{ modifiers: ["cmd"], key: "r" }}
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
                        shortcut={{ modifiers: ["cmd", "shift"], key: "s" }}
                        onAction={() => void handleStripAll()}
                      />
                    ) : null}
                  </ActionPanel.Section>

                  <ActionPanel.Section title="Copy">
                    {metadata.gps ? (
                      <Action.CopyToClipboard
                        // eslint-disable-next-line @raycast/prefer-title-case
                        title="Copy GPS Coordinates"
                        content={metadata.gps.decimalFormatted}
                        shortcut={{ modifiers: ["cmd"], key: "g" }}
                      />
                    ) : null}
                    <Action.CopyToClipboard
                      title="Copy Metadata Summary"
                      content={formatPlainTextReport(photo)}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
                    />
                  </ActionPanel.Section>

                  <ActionPanel.Section title="Selection">
                    <Action.Push
                      title="Choose Photos Manually"
                      icon={Icon.Document}
                      shortcut={{ modifiers: ["cmd"], key: "o" }}
                      target={
                        <ManualPhotoPickerForm
                          onSelectFiles={(paths) =>
                            loadPaths(paths, "Manual Selection")
                          }
                        />
                      }
                    />
                    <Action
                      title="Refresh Finder Selection"
                      icon={Icon.ArrowClockwise}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                      onAction={() => void loadFromFinder()}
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
