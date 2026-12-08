import { CliError, type CliErrorCode } from "../cli/errors";
import type { ConversationAwarenessState, ListeningModes } from "../features/types";

export interface SubtitleDispatchResult {
  listeningMode: PromiseSettledResult<void>;
  conversationAwareness: PromiseSettledResult<void>;
}

export interface StatusRefreshResult {
  listeningMode: PromiseSettledResult<ListeningModes>;
  conversationAwareness: PromiseSettledResult<ConversationAwarenessState>;
  subtitleDispatch: SubtitleDispatchResult;
}

type StatusReads = Pick<StatusRefreshResult, "listeningMode" | "conversationAwareness">;

export interface DisplayedReadFailure {
  label: "Listening Mode" | "Conversation Awareness";
  reason: unknown;
}

function readCliErrorCode(read: PromiseSettledResult<unknown>): CliErrorCode | null {
  if (read.status !== "rejected" || !(read.reason instanceof CliError)) return null;
  return read.reason.code;
}

function isExpectedAbsence(read: PromiseSettledResult<unknown>): boolean {
  const code = readCliErrorCode(read);
  return code === "unsupported" || code === "no-device";
}

export function hasConfirmedFeature(result: StatusReads): boolean {
  return result.listeningMode.status === "fulfilled" || result.conversationAwareness.status === "fulfilled";
}

export function hasTotalReadFailure(result: StatusReads, code: "no-device" | "unavailable"): boolean {
  if (result.listeningMode.status !== "rejected" || result.conversationAwareness.status !== "rejected") return false;

  return readCliErrorCode(result.listeningMode) === code || readCliErrorCode(result.conversationAwareness) === code;
}

export function isNormalStatusRead(result: StatusReads): boolean {
  // Not connected wins even when the other read failed for another reason.
  if (hasTotalReadFailure(result, "no-device")) return true;

  const reads = [result.listeningMode, result.conversationAwareness];
  return hasConfirmedFeature(result) && reads.every((read) => read.status === "fulfilled" || isExpectedAbsence(read));
}

export function collectDisplayedReadFailures(result: StatusReads): DisplayedReadFailure[] {
  if (hasTotalReadFailure(result, "no-device")) return [];

  const failures: DisplayedReadFailure[] = [];
  if (result.listeningMode.status === "rejected" && !isExpectedAbsence(result.listeningMode)) {
    failures.push({ label: "Listening Mode", reason: result.listeningMode.reason });
  }
  if (result.conversationAwareness.status === "rejected" && !isExpectedAbsence(result.conversationAwareness)) {
    failures.push({ label: "Conversation Awareness", reason: result.conversationAwareness.reason });
  }
  return failures;
}
