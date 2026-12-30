import { join } from "path";
import { environment } from "@raycast/api";
import {
  isConversationAwarenessState,
  isListeningMode,
  type ConversationAwarenessState,
  type ListeningModes,
} from "../features/types";

// Commands and the Pods Status widget need a shared path the widget can watch.
export const CONFIRMED_STATE_FILE_NAME = "confirmed-state.json";
export const CONFIRMED_STATE_FORMAT_VERSION = 1;

const READ_OUTCOMES = [
  "not-connected",
  "multiple-devices-connected",
  "unavailable",
  "not-supported",
  "read-failed",
] as const;

export type ReadOutcome = (typeof READ_OUTCOMES)[number];

export interface LastConfirmedState<State> {
  state: State;
  confirmedAtEpochMilliseconds: number;
}

export interface FeatureRecord<State> {
  lastConfirmed: LastConfirmedState<State> | null;
  /** Null when the latest read confirmed a state. */
  latestReadOutcome: ReadOutcome | null;
  deviceName: string | null;
  latestReadFinishedAtEpochMilliseconds: number;
}

/** A null feature record means that feature has not been read yet. */
export interface ConfirmedStateStore {
  listeningMode: FeatureRecord<ListeningModes> | null;
  conversationAwareness: FeatureRecord<ConversationAwarenessState> | null;
}

export function confirmedStateFilePath(): string {
  return join(environment.supportPath, CONFIRMED_STATE_FILE_NAME);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isReadOutcome(value: unknown): value is ReadOutcome {
  return (READ_OUTCOMES as readonly unknown[]).includes(value);
}

function isEpochMilliseconds(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isLastConfirmedState(value: unknown, isState: (state: unknown) => boolean): boolean {
  return (
    value === null ||
    (isRecord(value) && isState(value.state) && isEpochMilliseconds(value.confirmedAtEpochMilliseconds))
  );
}

function isFeatureRecord(value: unknown, isState: (state: unknown) => boolean): boolean {
  if (value === null) return true;
  return (
    isRecord(value) &&
    isLastConfirmedState(value.lastConfirmed, isState) &&
    (value.latestReadOutcome === null || isReadOutcome(value.latestReadOutcome)) &&
    (value.deviceName === null || typeof value.deviceName === "string") &&
    isEpochMilliseconds(value.latestReadFinishedAtEpochMilliseconds)
  );
}

export function parseConfirmedStateStore(contents: string): ConfirmedStateStore | null {
  const parsed: unknown = JSON.parse(contents);
  if (
    !isRecord(parsed) ||
    parsed.formatVersion !== CONFIRMED_STATE_FORMAT_VERSION ||
    !isFeatureRecord(parsed.listeningMode, isListeningMode) ||
    !isFeatureRecord(parsed.conversationAwareness, isConversationAwarenessState)
  ) {
    return null;
  }
  return {
    listeningMode: parsed.listeningMode as FeatureRecord<ListeningModes> | null,
    conversationAwareness: parsed.conversationAwareness as FeatureRecord<ConversationAwarenessState> | null,
  };
}
