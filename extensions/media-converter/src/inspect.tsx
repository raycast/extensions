import { useEffect, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  List,
  getSelectedFinderItems,
  launchCommand,
  LaunchType,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import path from "node:path";
import { formatBytes } from "./utils/format";
import { formatTimeString } from "./utils/time";
import type { MediaInspection, MediaStream } from "./utils/mediaProbe";
import { checkMedia, scanMedia, type Finding, type Report } from "./utils/mediaDoctor";

export default function Command() {
  const [files, setFiles] = useState<string[] | null>(null);

  useEffect(() => {
    getSelectedFinderItems()
      .then((items) => setFiles(Array.from(new Set(items.map((item) => item.path)))))
      .catch(() => setFiles([]));
  }, []);

  if (files === null) return <List isLoading />;
  if (files.length === 0) return <InspectorPicker onSelect={setFiles} />;
  return <InspectionList files={files} onChooseFiles={() => setFiles([])} />;
}

function InspectorPicker({ onSelect }: { onSelect: (files: string[]) => void }) {
  const [files, setFiles] = useState<string[]>([]);
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Check Media"
            icon={Icon.MagnifyingGlass}
            onSubmit={() => {
              if (files.length) onSelect(Array.from(new Set(files)));
            }}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker id="files" title="Media Files" allowMultipleSelection value={files} onChange={setFiles} />
    </Form>
  );
}

function InspectionList({ files, onChooseFiles }: { files: string[]; onChooseFiles: () => void }) {
  const [reports, setReports] = useState<Map<string, Report>>(new Map());
  const [scans, setScans] = useState<Map<string, Finding>>(new Map());
  const [active, setActive] = useState<string>();
  const [details, setDetails] = useState<string>();
  const scan = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function checkFiles() {
      for (const file of files) {
        if (controller.signal.aborted) break;
        const report = await checkMedia(file, controller.signal).catch(
          (): Report => ({
            finding: {
              level: "problem",
              title: "Check interrupted",
              advice: "The file took too long to open or FFmpeg couldn’t start. Try a local copy.",
            },
          }),
        );
        if (!controller.signal.aborted) setReports((current) => new Map(current).set(file, report));
      }
    }
    void checkFiles();
    return () => {
      controller.abort();
      scan.current?.abort();
    };
  }, [files]);

  async function runScan(file: string) {
    if (scan.current) return;
    const controller = new AbortController();
    scan.current = controller;
    setScans((current) => {
      // Only a completed recheck can clear a failure. Never restore a stale pass on cancellation.
      if (current.get(file)?.level !== "ok") return current;
      const next = new Map(current);
      next.delete(file);
      return next;
    });
    setActive(file);
    setDetails(undefined);
    try {
      const result = await scanMedia(file, controller.signal);
      if (!controller.signal.aborted) setScans((current) => new Map(current).set(file, result));
    } catch (error) {
      if (!controller.signal.aborted) await showFailureToast(error, { title: "Could not finish check" });
    } finally {
      scan.current = null;
      setActive(undefined);
    }
  }

  return (
    <List isLoading={reports.size < files.length || !!active} isShowingDetail searchBarPlaceholder="Search files">
      {files.map((file) => {
        const report = reports.get(file);
        const info = report?.inspection;
        const finding = report?.finding;
        const running = active === file;
        const result = scans.get(file);
        const level = result?.level === "problem" ? "problem" : finding?.level;
        const showDetails = details === file;
        const readable = info?.streams.some((s) => s.type === "video" || s.type === "audio");
        const quick = finding ? "## " + finding.title + "\n\n" + finding.advice : "Checking file…";
        const summary =
          result || running
            ? finding?.level === "ok"
              ? ""
              : "## " + finding?.title + "\n\n" + finding?.advice
            : quick;
        const extra = running
          ? "### Checking playback…\n\nThis can take a while. You can stop at any time."
          : result
            ? "### " + result.title + "\n\n" + result.advice
            : "";
        return (
          <List.Item
            key={file}
            title={path.basename(file)}
            icon={
              running || !finding
                ? Icon.Clock
                : level === "problem"
                  ? { source: Icon.Exclamationmark2, tintColor: Color.Red }
                  : level === "tip"
                    ? { source: Icon.Info, tintColor: Color.Orange }
                    : { source: Icon.CheckCircle, tintColor: Color.Green }
            }
            detail={
              showDetails && info ? (
                <InspectionDetail inspection={info} />
              ) : (
                <List.Item.Detail markdown={[extra, summary].filter(Boolean).join("\n\n---\n\n")} />
              )
            }
            actions={
              <ActionPanel>
                {running && <Action title="Stop Full Check" icon={Icon.Stop} onAction={() => scan.current?.abort()} />}
                {readable && !active && (
                  <Action
                    title={result ? "Run Full Check Again" : "Run Full Check"}
                    icon={Icon.MagnifyingGlass}
                    onAction={() => runScan(file)}
                  />
                )}
                {(report?.setup || readable) && (
                  <Action
                    title={report?.setup ? "Set up FFmpeg" : "Open in Convert Media"}
                    icon={Icon.ArrowRight}
                    onAction={async () => {
                      try {
                        await launchCommand({
                          name: "convert",
                          type: LaunchType.UserInitiated,
                          context: { prefill: { inputs: [file] } },
                        });
                      } catch (error) {
                        await showFailureToast(error, { title: "Could not open Convert Media" });
                      }
                    }}
                  />
                )}
                {info && (
                  <Action
                    title={showDetails ? "Show Diagnosis" : "Show Technical Details"}
                    icon={Icon.Info}
                    shortcut={{ modifiers: [process.platform === "win32" ? "ctrl" : "cmd"], key: "i" }}
                    onAction={() => setDetails(showDetails ? undefined : file)}
                  />
                )}
                <Action title="Choose Other Files" icon={Icon.Folder} onAction={onChooseFiles} />
                <Action.ShowInFinder path={file} />
                {readable && <Action.Open title="Open File" target={file} />}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

function InspectionDetail({ inspection }: { inspection: MediaInspection }) {
  return (
    <List.Item.Detail
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="File" text={inspection.fileName} />
          <List.Item.Detail.Metadata.Label title="Size" text={formatBytes(inspection.sizeBytes)} />
          <List.Item.Detail.Metadata.Label title="Container" text={inspection.container ?? "Unknown"} />
          <List.Item.Detail.Metadata.Label
            title="Duration"
            text={inspection.durationSec === undefined ? "Unknown" : formatTimeString(inspection.durationSec)}
          />
          <List.Item.Detail.Metadata.Label
            title="Bitrate"
            text={inspection.bitrateKbps === undefined ? "Unknown" : `${inspection.bitrateKbps} kbps`}
          />
          {inspection.streams.map((stream) => (
            <List.Item.Detail.Metadata.Label
              key={stream.index}
              title={`${stream.type[0].toUpperCase()}${stream.type.slice(1)} ${stream.index}`}
              text={describeStream(stream)}
            />
          ))}
          {Object.entries(inspection.metadata).map(([key, value]) => (
            <List.Item.Detail.Metadata.Label key={key} title={key} text={value} />
          ))}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function describeStream(stream: MediaStream): string {
  const details = [stream.codec];
  if (stream.width && stream.height) details.push(`${stream.width}×${stream.height}`);
  if (stream.frameRate) details.push(`${stream.frameRate} fps`);
  if (stream.pixelFormat) details.push(stream.pixelFormat);
  if (stream.sampleRate) details.push(`${stream.sampleRate} Hz`);
  if (stream.channels) details.push(stream.channels);
  if (stream.bitrateKbps) details.push(`${stream.bitrateKbps} kbps`);
  if (stream.language) details.push(stream.language);
  return details.filter(Boolean).join(" · ");
}
