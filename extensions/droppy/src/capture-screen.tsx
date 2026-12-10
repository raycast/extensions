import {
  Action,
  ActionPanel,
  Clipboard,
  closeMainWindow,
  Color,
  getSelectedFinderItems,
  Icon,
  Keyboard,
  List,
  PopToRootType,
  showHUD,
} from "@raycast/api";
import { unlinkSync } from "node:fs";
import { useEffect, useState } from "react";
import { DroppyGate } from "./components/DroppyGate";
import { asDroppyError, callTool, openDroppyLink, tool } from "./lib/droppy";
import { describeError, showDroppyFailure, withToast } from "./lib/feedback";
import { useDroppyTool } from "./lib/hooks";
import { cacheImage } from "./lib/images";
import { formatDuration, plural } from "./lib/format";
import { DroppyIcon, tinted } from "./lib/theme";

type CaptureMode = "area" | "window" | "fullscreen" | "element" | "scrolling" | "colorPicker";

type RecorderState = "idle" | "starting" | "recording" | "paused" | "finishing";
type RecordingStatus = { state: RecorderState; elapsed_seconds: number };
type RecordingStart = { state: RecorderState };
type SavedRecording = { name?: string; video_path?: string; duration_seconds?: number; state?: string };
type ScreenText = { text: string; clipped: boolean; length: number };
type FileText = { text: string; markdown?: string; clipped: boolean; length: number };
type ScannedCode = { payload: string; symbology: string; kind: "link" | "wifi" | "contact" | "text"; value: string };
type ScanResult = { codes: ScannedCode[] };

const CAPTURES: { mode: CaptureMode; title: string; subtitle: string; icon: Icon; asks?: boolean }[] = [
  { mode: "area", title: "Capture Area", subtitle: "Drag over what you want", icon: Icon.Crop },
  { mode: "window", title: "Capture Window", subtitle: "Click a window", icon: Icon.AppWindow },
  {
    mode: "fullscreen",
    title: "Capture Full Screen",
    subtitle: "The display under the pointer",
    icon: Icon.Desktop,
    asks: true,
  },
  {
    mode: "scrolling",
    title: "Capture Scrolling Area",
    subtitle: "A long page, top to bottom",
    icon: Icon.AppWindowList,
  },
  {
    mode: "element",
    title: "Capture Element",
    subtitle: "A button, panel or any interface element",
    icon: Icon.BullsEye,
  },
  { mode: "colorPicker", title: "Pick Color", subtitle: "Any pixel on screen", icon: Icon.EyeDropper },
];

/**
 * Raycast leaves first so it is never in the shot. Once its window is gone a
 * toast has nowhere to show, so failures become a HUD.
 */
async function runWithWindowClosed<T>(hud: (result: T) => string | undefined, action: () => Promise<T>) {
  await closeMainWindow({ popToRootType: PopToRootType.Immediate });
  try {
    const result = await action();
    const message = hud(result);
    if (message) await showHUD(message);
  } catch (error) {
    const droppyError = asDroppyError(error);
    const description = describeError(droppyError);
    await showHUD(droppyError.kind === "failed" ? droppyError.message : description.title);
  }
}

function startCapture(mode: CaptureMode) {
  return runWithWindowClosed(
    () => undefined,
    () => tool("capture_interactive", { mode }, { timeoutMs: 180_000 }),
  );
}

async function copyTextFromScreen() {
  await runWithWindowClosed(
    (result: ScreenText) => (result.text.trim() ? "Copied text from your screen" : "No text found on your screen"),
    async () => {
      const result = await tool<ScreenText>("ocr_screen", { display: "main" }, { timeoutMs: 260_000 });
      if (result.text.trim()) await Clipboard.copy(result.text);
      return result;
    },
  );
}

function describeCodes(codes: ScannedCode[]): string {
  if (codes.length === 0) return "No QR code or barcode found";
  if (codes.length > 1) return `Copied ${plural(codes.length, "code")}`;
  const kind = codes[0].kind;
  if (kind === "link") return "Copied link from the code";
  if (kind === "wifi") return "Copied Wi-Fi network name";
  if (kind === "contact") return "Copied contact from the code";
  return "Copied text from the code";
}

async function copyCodes(codes: ScannedCode[]) {
  if (codes.length === 0) return;
  await Clipboard.copy(codes.map((code) => code.value || code.payload).join("\n"));
}

async function scanCodesOnScreen() {
  await runWithWindowClosed(
    (codes: ScannedCode[]) => describeCodes(codes),
    async () => {
      // scan_codes reads an image file, so the screenshot Droppy returns is kept just long enough to scan it.
      const shot = await callTool("capture_screenshot", { display: "main" }, { timeoutMs: 200_000 });
      const image = shot.images[0];
      if (!image) throw new Error("Droppy did not return a screenshot.");
      const file = cacheImage("code-scans", `screen-${Date.now()}`, image.data, image.mimeType, 3);
      try {
        const result = await tool<ScanResult>("scan_codes", { path: file }, { timeoutMs: 200_000 });
        await copyCodes(result.codes ?? []);
        return result.codes ?? [];
      } finally {
        try {
          unlinkSync(file);
        } catch {
          // Already gone.
        }
      }
    },
  );
}

async function selectedFile(): Promise<string | undefined> {
  try {
    const items = await getSelectedFinderItems();
    if (items[0]) return items[0].path;
  } catch {
    // Finder was not in front.
  }
  await showDroppyFailure(new Error("Select an image or PDF in Finder first."), "Select a File in Finder");
  return undefined;
}

async function copyTextFromFile() {
  const path = await selectedFile();
  if (!path) return;
  const result = await withToast(
    {
      working: "Reading Text",
      done: (r: FileText) => (r.text.trim() ? "Copied Text" : "No Text Found"),
      asksInDroppy: true,
    },
    () => tool<FileText>("ocr_image", { path }, { timeoutMs: 320_000 }),
  );
  if (result?.text.trim()) await Clipboard.copy(result.markdown ?? result.text);
}

async function scanCodesInFile() {
  const path = await selectedFile();
  if (!path) return;
  const result = await withToast(
    { working: "Scanning Image", done: (r: ScanResult) => describeCodes(r.codes ?? []), asksInDroppy: true },
    () => tool<ScanResult>("scan_codes", { path }, { timeoutMs: 200_000 }),
  );
  if (result) await copyCodes(result.codes ?? []);
}

export default function Command() {
  return (
    <DroppyGate scopes={["capture"]} kind="list">
      <CaptureList />
    </DroppyGate>
  );
}

function CaptureList() {
  const status = useDroppyTool<RecordingStatus>("recording_status", {}, { quiet: true, refreshMs: 2000 });
  // The recording tools exist on macOS 26 and later only.
  const canRecord = !status.error || asDroppyError(status.error).kind !== "unavailable";
  const state = status.data?.state ?? "idle";
  const isRecording = canRecord && state !== "idle";

  const [fetchedAt, setFetchedAt] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  useEffect(() => setFetchedAt(Date.now()), [status.data]);
  useEffect(() => {
    if (state !== "recording") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [state]);
  const elapsed =
    (status.data?.elapsed_seconds ?? 0) + (state === "recording" ? Math.max(0, now - fetchedAt) / 1000 : 0);

  async function stopRecording() {
    await withToast(
      {
        working: "Stopping Recording",
        done: (saved: SavedRecording) =>
          saved.state === "finishing" ? "Droppy Is Still Saving" : `Saved “${saved.name ?? "Recording"}”`,
      },
      () => tool<SavedRecording>("recording_stop", {}, { timeoutMs: 120_000 }),
    );
    status.revalidate();
  }

  /**
   * Refreshing and opening Element Capture, after `lead` actions of a row's own.
   * Raycast binds Return and Command-Return to the first two actions, so an
   * action in those slots takes no shortcut of its own.
   */
  const sharedActions = (lead: number) => (
    <ActionPanel.Section>
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={lead >= 2 ? Keyboard.Shortcut.Common.Refresh : undefined}
        onAction={() => status.revalidate()}
      />
      <Action
        title="Open Element Capture"
        icon={DroppyIcon}
        shortcut={lead >= 1 ? Keyboard.Shortcut.Common.Open : undefined}
        onAction={() => openDroppyLink("store/elementCapture")}
      />
    </ActionPanel.Section>
  );

  const stateLabel: Record<RecorderState, string> = {
    idle: "",
    starting: "Starting",
    recording: "Recording",
    paused: "Paused",
    finishing: "Saving",
  };

  return (
    <List isLoading={status.isLoading && !status.data} searchBarPlaceholder="Search captures">
      {isRecording ? (
        <List.Section title="Recording">
          <List.Item
            title={state === "finishing" ? "Saving Recording" : "Screen Recording"}
            subtitle={stateLabel[state]}
            icon={{ source: Icon.Video, tintColor: state === "recording" ? Color.Red : Color.Orange }}
            accessories={[
              {
                tag: { value: formatDuration(elapsed), color: state === "recording" ? Color.Red : Color.Orange },
                tooltip: "Recorded so far",
              },
            ]}
            actions={
              <ActionPanel>
                {state === "recording" || state === "paused" ? (
                  <Action title="Stop Recording" icon={Icon.Stop} onAction={stopRecording} />
                ) : null}
                {sharedActions(state === "recording" || state === "paused" ? 1 : 0)}
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}
      <List.Section title="Screenshot">
        {CAPTURES.map((capture) => (
          <List.Item
            key={capture.mode}
            title={capture.title}
            subtitle={capture.subtitle}
            icon={tinted(capture.icon)}
            keywords={["screenshot", capture.mode]}
            accessories={capture.asks ? [{ icon: Icon.Lock, tooltip: "Droppy asks you first" }] : undefined}
            actions={
              <ActionPanel>
                <Action title={capture.title} icon={capture.icon} onAction={() => startCapture(capture.mode)} />
                {sharedActions(1)}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {canRecord && !isRecording ? (
        <List.Section title="Record">
          <List.Item
            title="Record Screen"
            subtitle="The main display, with your recording settings"
            icon={tinted(Icon.Video)}
            keywords={["video", "recording"]}
            accessories={[{ icon: Icon.Lock, tooltip: "Droppy asks you first" }]}
            actions={
              <ActionPanel>
                <Action
                  title="Record Screen"
                  icon={Icon.Video}
                  onAction={() =>
                    runWithWindowClosed(
                      (started: RecordingStart) =>
                        started.state === "recording" ? "Recording your screen" : "Recording starts in a moment",
                      () =>
                        tool<RecordingStart>(
                          "recording_start",
                          { target: "display", display: "main" },
                          { timeoutMs: 260_000 },
                        ),
                    )
                  }
                />
                {sharedActions(1)}
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}
      <List.Section title="Text and Codes">
        <List.Item
          title="Copy Text from Screen"
          subtitle="Reads every word on the main display"
          icon={tinted(Icon.TextSelection)}
          keywords={["ocr", "recognize"]}
          accessories={[{ icon: Icon.Lock, tooltip: "Droppy asks you first" }]}
          actions={
            <ActionPanel>
              <Action title="Copy Text from Screen" icon={Icon.TextSelection} onAction={copyTextFromScreen} />
              {sharedActions(1)}
            </ActionPanel>
          }
        />
        <List.Item
          title="Scan QR Code"
          subtitle="Finds QR codes and barcodes on the main display"
          icon={tinted(Icon.BarCode)}
          keywords={["qr", "barcode", "scan"]}
          accessories={[
            { icon: Icon.Lock, tooltip: "Droppy asks you first, once for the screenshot and once to scan it" },
          ]}
          actions={
            <ActionPanel>
              <Action title="Scan QR Code" icon={Icon.BarCode} onAction={scanCodesOnScreen} />
              {sharedActions(1)}
            </ActionPanel>
          }
        />
        <List.Item
          title="Copy Text from Selected File"
          subtitle="An image or PDF selected in Finder"
          icon={tinted(Icon.TextDocument)}
          keywords={["ocr", "pdf", "image", "finder"]}
          accessories={[{ icon: Icon.Lock, tooltip: "Droppy asks you first" }]}
          actions={
            <ActionPanel>
              <Action title="Copy Text from Selected File" icon={Icon.TextDocument} onAction={copyTextFromFile} />
              {sharedActions(1)}
            </ActionPanel>
          }
        />
        <List.Item
          title="Scan Codes in Selected Image"
          subtitle="An image selected in Finder"
          icon={tinted(Icon.Image)}
          keywords={["qr", "barcode", "finder"]}
          accessories={[{ icon: Icon.Lock, tooltip: "Droppy asks you first" }]}
          actions={
            <ActionPanel>
              <Action title="Scan Codes in Selected Image" icon={Icon.Image} onAction={scanCodesInFile} />
              {sharedActions(1)}
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}
