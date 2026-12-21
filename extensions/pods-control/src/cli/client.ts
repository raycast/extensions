import {
  isConversationAwarenessState,
  type ConfirmedStateReport,
  type ConversationAwarenessState,
  type ListeningModes,
} from "../features/types";
import { CliError } from "./errors";
import { deviceNameFromPayload } from "./protocol";
import { runCli } from "./transport";
import type { CliListeningMode, CliPayload } from "./types";

const CLI_MODE_TOKENS: Record<ListeningModes, CliListeningMode> = {
  off: "off",
  "noise-cancellation": "noise-cancellation",
  transparency: "transparency",
  adaptive: "adaptive",
};

const EXTENSION_MODES: Record<CliListeningMode, ListeningModes> = {
  off: "off",
  transparency: "transparency",
  adaptive: "adaptive",
  "noise-cancellation": "noise-cancellation",
};

function isCliListeningMode(value: string): value is CliListeningMode {
  return Object.hasOwn(EXTENSION_MODES, value);
}

export function confirmedListeningMode(payload: CliPayload | null): ListeningModes | null {
  const mode = payload?.listeningMode;
  return typeof mode === "string" && isCliListeningMode(mode) ? EXTENSION_MODES[mode] : null;
}

export function confirmedConversationAwareness(payload: CliPayload | null): ConversationAwarenessState | null {
  const state = payload?.conversationAwareness;
  return isConversationAwarenessState(state) ? state : null;
}

export function extractListeningModeReport(payload: CliPayload | null): ConfirmedStateReport<ListeningModes> | null {
  const mode = confirmedListeningMode(payload);
  return mode ? { state: mode, deviceName: deviceNameFromPayload(payload) } : null;
}

export function extractConversationAwarenessReport(
  payload: CliPayload | null,
): ConfirmedStateReport<ConversationAwarenessState> | null {
  const state = confirmedConversationAwareness(payload);
  return state ? { state, deviceName: deviceNameFromPayload(payload) } : null;
}

function requireListeningMode(payload: CliPayload): ConfirmedStateReport<ListeningModes> {
  const report = extractListeningModeReport(payload);
  if (!report) {
    throw new CliError("invalid-response", payload, "The pods-control CLI returned an invalid listening mode.");
  }
  return report;
}

function requireConversationAwareness(payload: CliPayload): ConfirmedStateReport<ConversationAwarenessState> {
  const report = extractConversationAwarenessReport(payload);
  if (!report) {
    throw new CliError(
      "invalid-response",
      payload,
      "The pods-control CLI returned an invalid Conversation Awareness state.",
    );
  }
  return report;
}

export async function getListeningMode(): Promise<ConfirmedStateReport<ListeningModes>> {
  return requireListeningMode(await runCli(["listening-mode", "get"]));
}

export async function setListeningMode(mode: ListeningModes): Promise<ConfirmedStateReport<ListeningModes>> {
  try {
    const payload = await runCli(["listening-mode", "set", CLI_MODE_TOKENS[mode]]);
    const confirmedReport = requireListeningMode(payload);
    if (confirmedReport.state !== mode) {
      throw new CliError("no-op", payload);
    }
    return confirmedReport;
  } catch (error) {
    if (error instanceof CliError && error.code === "no-op") {
      const noOpReport = extractListeningModeReport(error.payload);
      if (noOpReport?.state === mode) return noOpReport;
    }
    throw error;
  }
}

export async function cycleListeningMode(modes?: ListeningModes[]): Promise<ConfirmedStateReport<ListeningModes>> {
  const args = modes
    ? ["listening-mode", "cycle", "--modes", modes.map((mode) => CLI_MODE_TOKENS[mode]).join(",")]
    : ["listening-mode", "cycle"];
  return requireListeningMode(await runCli(args));
}

export async function getConversationAwareness(): Promise<ConfirmedStateReport<ConversationAwarenessState>> {
  const payload = await runCli(["conversation-awareness", "get"]);
  if (payload.conversationAwareness === null) {
    throw new CliError("unsupported", payload);
  }
  return requireConversationAwareness(payload);
}

export async function setConversationAwareness(
  state: ConversationAwarenessState,
): Promise<ConfirmedStateReport<ConversationAwarenessState>> {
  try {
    const payload = await runCli(["conversation-awareness", "set", state]);
    const confirmedReport = requireConversationAwareness(payload);
    if (confirmedReport.state !== state) {
      throw new CliError("no-op", payload);
    }
    return confirmedReport;
  } catch (error) {
    if (error instanceof CliError && error.code === "no-op") {
      const noOpReport = extractConversationAwarenessReport(error.payload);
      if (noOpReport?.state === state) return noOpReport;
    }
    throw error;
  }
}
