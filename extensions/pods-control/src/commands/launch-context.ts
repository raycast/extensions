import {
  isConversationAwarenessState,
  isListeningMode,
  type ConversationAwarenessState,
  type ListeningModes,
} from "../features/types";

export type SubtitleRevision = string;

export interface SetListeningModeLaunchContext {
  operation: "set";
  mode: ListeningModes;
}

export function modeFromLaunchContext(context: unknown): ListeningModes | null {
  if (typeof context !== "object" || context === null) return null;

  const { operation, mode } = context as Record<string, unknown>;
  return operation === "set" && isListeningMode(mode) ? mode : null;
}

export interface ListeningModeSubtitleRefreshContext {
  operation: "refresh-listening-mode-subtitle";
  mode: ListeningModes | null;
  revision?: SubtitleRevision;
}

export interface ConversationAwarenessSubtitleRefreshContext {
  operation: "refresh-conversation-awareness-subtitle";
  state: ConversationAwarenessState | null;
  revision?: SubtitleRevision;
}

// Null clears the subtitle; undefined requires a fresh read.
export function listeningModeFromSubtitleRefreshContext(context: unknown): ListeningModes | null | undefined {
  if (typeof context !== "object" || context === null) return undefined;

  const { operation, mode } = context as Record<string, unknown>;
  if (operation !== "refresh-listening-mode-subtitle") return undefined;
  if (mode === null) return null;
  return isListeningMode(mode) ? mode : undefined;
}

export function conversationAwarenessFromSubtitleRefreshContext(
  context: unknown,
): ConversationAwarenessState | null | undefined {
  if (typeof context !== "object" || context === null) return undefined;

  const { operation, state } = context as Record<string, unknown>;
  if (operation !== "refresh-conversation-awareness-subtitle") return undefined;
  if (state === null) return null;
  return isConversationAwarenessState(state) ? state : undefined;
}

function revisionFromSubtitleRefreshContext(context: unknown, operation: string): SubtitleRevision | undefined {
  if (typeof context !== "object" || context === null) return undefined;

  const { operation: contextOperation, revision } = context as Record<string, unknown>;
  return contextOperation === operation && typeof revision === "string" && revision.length > 0 ? revision : undefined;
}

export function listeningModeRevisionFromSubtitleRefreshContext(context: unknown): SubtitleRevision | undefined {
  return revisionFromSubtitleRefreshContext(context, "refresh-listening-mode-subtitle");
}

export function conversationAwarenessRevisionFromSubtitleRefreshContext(
  context: unknown,
): SubtitleRevision | undefined {
  return revisionFromSubtitleRefreshContext(context, "refresh-conversation-awareness-subtitle");
}
