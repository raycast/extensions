import { Toast } from "@raycast/api";
import { ERROR_MESSAGES } from "../cli/errors";
import { conversationAwarenessSubtitle, listeningModeSubtitle } from "../features/presentation";
import { createCopyErrorAction, getErrorMessage } from "../feedback/error-actions";
import {
  collectDisplayedReadFailures,
  hasConfirmedFeature,
  hasTotalReadFailure,
  isNormalStatusRead,
  type StatusRefreshResult,
} from "./result";

function formatConfirmedStatusMessage(result: StatusRefreshResult): string {
  const parts: string[] = [];
  if (result.listeningMode.status === "fulfilled") {
    parts.push(`Listening Mode: ${listeningModeSubtitle(result.listeningMode.value)}`);
  }
  if (result.conversationAwareness.status === "fulfilled") {
    parts.push(`Conversation Awareness: ${conversationAwarenessSubtitle(result.conversationAwareness.value)}`);
  }
  return parts.join(" · ");
}

function formatReadFailureMessage(result: StatusRefreshResult): string {
  const failures = collectDisplayedReadFailures(result).map(({ label, reason }) => ({
    label,
    message: getErrorMessage(reason),
  }));

  if (failures.length === 2 && failures[0].message === failures[1].message) {
    return failures[0].message;
  }
  return failures.map(({ label, message }) => `${label}: ${message}`).join(" · ");
}

function formatSubtitleDispatchFailureMessage(result: StatusRefreshResult): string {
  const failures: Array<{ label: string; message: string }> = [];
  if (result.subtitleDispatch.listeningMode.status === "rejected") {
    failures.push({
      label: "Listening Mode subtitle",
      message: getErrorMessage(result.subtitleDispatch.listeningMode.reason),
    });
  }
  if (result.subtitleDispatch.conversationAwareness.status === "rejected") {
    failures.push({
      label: "Conversation Awareness subtitle",
      message: getErrorMessage(result.subtitleDispatch.conversationAwareness.reason),
    });
  }
  return failures.map(({ label, message }) => `${label}: ${message}`).join(" · ");
}

function applyNormalStatusToast(toast: Toast, result: StatusRefreshResult): void {
  toast.style = Toast.Style.Success;
  toast.primaryAction = undefined;
  toast.secondaryAction = undefined;

  if (hasConfirmedFeature(result)) {
    toast.title = "Status read";
    toast.message = formatConfirmedStatusMessage(result);
    return;
  }
  if (hasTotalReadFailure(result, "no-device")) {
    toast.title = "Not connected";
    toast.message = ERROR_MESSAGES["no-device"];
  }
}

function chooseFailureToastTitle(result: StatusRefreshResult, readFailure: string, dispatchFailure: string): string {
  if (dispatchFailure && !readFailure) return "Could not refresh subtitles";
  if (hasConfirmedFeature(result)) return "Status partially read";
  return "Failed to read status";
}

function applyFailureToast(toast: Toast, result: StatusRefreshResult): void {
  const readFailure = formatReadFailureMessage(result);
  const dispatchFailure = formatSubtitleDispatchFailureMessage(result);
  const notConnected = hasTotalReadFailure(result, "no-device") ? ERROR_MESSAGES["no-device"] : "";
  const message = [formatConfirmedStatusMessage(result), readFailure, notConnected, dispatchFailure]
    .filter(Boolean)
    .join(" · ");

  toast.style = Toast.Style.Failure;
  toast.title = chooseFailureToastTitle(result, readFailure, dispatchFailure);
  toast.message = message;
  toast.primaryAction = createCopyErrorAction(message);
  toast.secondaryAction = undefined;
}

function hasSuccessfulSubtitleLaunches(result: StatusRefreshResult): boolean {
  return (
    result.subtitleDispatch.listeningMode.status === "fulfilled" &&
    result.subtitleDispatch.conversationAwareness.status === "fulfilled"
  );
}

export async function finishToast(toast: Toast, result: StatusRefreshResult): Promise<void> {
  if (isNormalStatusRead(result) && hasSuccessfulSubtitleLaunches(result)) {
    applyNormalStatusToast(toast, result);
  } else {
    applyFailureToast(toast, result);
  }

  await toast.show();
}
