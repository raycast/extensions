import { homedir } from "node:os";
import { join } from "node:path";
import { Clipboard, getPreferenceValues, open, showToast, Toast } from "@raycast/api";
import { captureContext } from "./ai";
import { exportCapture, getTranscript } from "./tuple";
import { CallParticipant } from "./types";

/** Export destination: the user's preference, or ~/Downloads when unset. */
function exportDir(): string {
  const { exportDirectory } = getPreferenceValues<Preferences>();
  return exportDirectory?.trim() ? exportDirectory.trim() : join(homedir(), "Downloads");
}

export async function copyAiContext(callId: string) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Building AI context…" });
  try {
    const prompt = await captureContext(callId);
    await Clipboard.copy(prompt);
    toast.style = Toast.Style.Success;
    toast.title = "Copied AI Context";
    toast.message = "Paste it into your assistant";
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could Not Build AI Context";
    toast.message = error instanceof Error ? error.message : String(error);
  }
}

export async function copyTranscript(callId: string) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Copying transcript…" });
  try {
    const transcript = await getTranscript(callId);
    if (!transcript.trim()) {
      toast.style = Toast.Style.Failure;
      toast.title = "No Transcript";
      toast.message = "Nothing was said in this call’s Capture.";
      return;
    }
    await Clipboard.copy(transcript);
    toast.style = Toast.Style.Success;
    toast.title = "Copied Transcript";
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could Not Copy Transcript";
    toast.message = error instanceof Error ? error.message : String(error);
  }
}

export async function exportWithFeedback(callId: string) {
  const dir = exportDir();
  const file = join(dir, `tuple-capture-${callId.replace(/[^a-zA-Z0-9-]/g, "_")}-${Date.now()}.jsonl`);
  const toast = await showToast({ style: Toast.Style.Animated, title: "Exporting Capture…" });
  try {
    await exportCapture(file, callId);
    toast.style = Toast.Style.Success;
    toast.title = "Capture Exported";
    toast.message = file;
    toast.primaryAction = {
      title: "Open Folder",
      onAction: () => {
        open(dir);
      },
    };
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could Not Export Capture";
    toast.message = error instanceof Error ? error.message : String(error);
  }
}

/**
 * A call ID from a launch context, which any deeplink can set. The CLI takes it as a positional
 * argument, so a value starting with "-" would be read as a flag; treat it as absent instead.
 */
export function launchCallId(context: { callId?: unknown } | undefined): string | undefined {
  const callId = typeof context?.callId === "string" ? context.callId.trim() : "";
  return callId && !callId.startsWith("-") ? callId : undefined;
}

/** Parse a CLI timestamp, returning undefined for missing or unparseable values. */
export function toValidDate(value: string | null | undefined): Date | undefined {
  if (!value) {
    return undefined;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** A call's stored title, or its participants' names when it has none. */
export function callTitle(call: { title: string | null; participants: CallParticipant[] }): string {
  if (call.title?.trim()) {
    return call.title.trim();
  }
  const names = call.participants.map((participant) => participant.full_name);
  if (names.length === 0) {
    return "Untitled Call";
  }
  if (names.length <= 3) {
    return names.join(", ");
  }
  return `${names.slice(0, 3).join(", ")} +${names.length - 3}`;
}

/** A name with a count of everyone else, short enough for a widget row: "Ben Orenstein + 2 others". */
export function andOthers(name: string, others: number): string {
  if (others <= 0) return name;
  return `${name} + ${others} ${others === 1 ? "other" : "others"}`;
}

export function participantNames(call: { participants: CallParticipant[] }): string {
  return call.participants.map((participant) => participant.full_name).join(", ");
}

export function durationLabel(call: { started_at: string; ended_at: string; segments: number }): string {
  const start = new Date(call.started_at).getTime();
  const end = new Date(call.ended_at).getTime();
  const minutes = Math.round((end - start) / 60000);
  if (!Number.isFinite(minutes) || minutes < 0) {
    return `${call.segments} segments`;
  }
  if (minutes < 60) {
    return `${minutes} min`;
  }
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
