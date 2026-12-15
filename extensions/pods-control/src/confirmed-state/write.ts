import { mkdirSync } from "fs";
import { environment } from "@raycast/api";
import { CliError } from "../cli/errors";
import { deviceNameFromPayload } from "../cli/protocol";
import { writeFileAtomically } from "../files/write-file-atomically";
import {
  CONFIRMED_STATE_FORMAT_VERSION,
  confirmedStateFilePath,
  type ConfirmedStateStore,
  type FeatureRecord,
  type ReadOutcome,
} from "./format";
import { readConfirmedStateStore } from "./read";
import type { ConfirmedStateReport, ConversationAwarenessState, ListeningModes } from "../features/types";

export type SettledConfirmedStateReport<State> = PromiseSettledResult<ConfirmedStateReport<State>>;

export interface SettledConfirmedStateReports {
  listeningMode?: SettledConfirmedStateReport<ListeningModes>;
  conversationAwareness?: SettledConfirmedStateReport<ConversationAwarenessState>;
}

function classifyReadError(error: unknown): ReadOutcome {
  if (!(error instanceof CliError)) return "read-failed";
  switch (error.code) {
    case "no-device":
      return "not-connected";
    case "ambiguous-device":
      return "multiple-devices-connected";
    case "unavailable":
      return "unavailable";
    case "unsupported":
      return "not-supported";
    default:
      return "read-failed";
  }
}

function deviceNameFromReadError(error: unknown): string | null {
  return error instanceof CliError ? deviceNameFromPayload(error.payload) : null;
}

function extractDeviceNameFromSettledReport<State>(settledReport: SettledConfirmedStateReport<State>): string | null {
  return settledReport.status === "fulfilled"
    ? settledReport.value.deviceName
    : deviceNameFromReadError(settledReport.reason);
}

function extractReportedDeviceNames({ listeningMode, conversationAwareness }: SettledConfirmedStateReports): string[] {
  return [
    listeningMode ? extractDeviceNameFromSettledReport(listeningMode) : null,
    conversationAwareness ? extractDeviceNameFromSettledReport(conversationAwareness) : null,
  ].filter((deviceName) => deviceName !== null);
}

function isRecordOfAnotherDevice(record: FeatureRecord<unknown>, reportedDeviceNames: string[]): boolean {
  return (
    record.deviceName !== null &&
    reportedDeviceNames.some((reportedDeviceName) => reportedDeviceName !== record.deviceName)
  );
}

function discardRecordOfAnotherDevice<State>(
  record: FeatureRecord<State> | null,
  reportedDeviceNames: string[],
): FeatureRecord<State> | null {
  return record !== null && isRecordOfAnotherDevice(record, reportedDeviceNames) ? null : record;
}

function discardRecordsOfAnotherDevice(store: ConfirmedStateStore, reportedDeviceNames: string[]): ConfirmedStateStore {
  return {
    listeningMode: discardRecordOfAnotherDevice(store.listeningMode, reportedDeviceNames),
    conversationAwareness: discardRecordOfAnotherDevice(store.conversationAwareness, reportedDeviceNames),
  };
}

function createNextFeatureRecord<State>(
  previousRecord: FeatureRecord<State> | null,
  settledReport: SettledConfirmedStateReport<State>,
  readFinishedAtEpochMilliseconds: number,
): FeatureRecord<State> {
  if (settledReport.status === "fulfilled") {
    return {
      lastConfirmed: {
        state: settledReport.value.state,
        confirmedAtEpochMilliseconds: readFinishedAtEpochMilliseconds,
      },
      latestReadOutcome: null,
      deviceName: settledReport.value.deviceName ?? previousRecord?.deviceName ?? null,
      latestReadFinishedAtEpochMilliseconds: readFinishedAtEpochMilliseconds,
    };
  }
  return {
    lastConfirmed: previousRecord?.lastConfirmed ?? null,
    latestReadOutcome: classifyReadError(settledReport.reason),
    deviceName: deviceNameFromReadError(settledReport.reason) ?? previousRecord?.deviceName ?? null,
    latestReadFinishedAtEpochMilliseconds: readFinishedAtEpochMilliseconds,
  };
}

// The CLI also reports no-device for Conversation Awareness when the connected device isn't the audio output.
function createNextConversationAwarenessRecord(
  previousRecord: FeatureRecord<ConversationAwarenessState> | null,
  conversationAwareness: SettledConfirmedStateReport<ConversationAwarenessState>,
  listeningMode: SettledConfirmedStateReport<ListeningModes> | undefined,
  readFinishedAtEpochMilliseconds: number,
): FeatureRecord<ConversationAwarenessState> {
  const nextRecord = createNextFeatureRecord(previousRecord, conversationAwareness, readFinishedAtEpochMilliseconds);
  const isNotConnectedContradictedByListeningMode =
    nextRecord.latestReadOutcome === "not-connected" && listeningMode?.status === "fulfilled";
  return isNotConnectedContradictedByListeningMode ? { ...nextRecord, latestReadOutcome: "unavailable" } : nextRecord;
}

function writeConfirmedStateStore(store: ConfirmedStateStore): void {
  mkdirSync(environment.supportPath, { recursive: true });
  writeFileAtomically(
    confirmedStateFilePath(),
    JSON.stringify({ formatVersion: CONFIRMED_STATE_FORMAT_VERSION, ...store }),
  );
}

// Hold the operation lock across the read and write so concurrent changes cannot erase each other.
export function recordSettledConfirmedStateReports(settledReports: SettledConfirmedStateReports): void {
  try {
    const readFinishedAtEpochMilliseconds = Date.now();
    const store = discardRecordsOfAnotherDevice(readConfirmedStateStore(), extractReportedDeviceNames(settledReports));
    writeConfirmedStateStore({
      listeningMode: settledReports.listeningMode
        ? createNextFeatureRecord(store.listeningMode, settledReports.listeningMode, readFinishedAtEpochMilliseconds)
        : store.listeningMode,
      conversationAwareness: settledReports.conversationAwareness
        ? createNextConversationAwarenessRecord(
            store.conversationAwareness,
            settledReports.conversationAwareness,
            settledReports.listeningMode,
            readFinishedAtEpochMilliseconds,
          )
        : store.conversationAwareness,
    });
  } catch (error) {
    console.error("Failed to record the last confirmed state", error);
  }
}
