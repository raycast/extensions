export const LISTENING_MODES = ["off", "transparency", "adaptive", "noise-cancellation"] as const;

export type ListeningModes = (typeof LISTENING_MODES)[number];

export const CONVERSATION_AWARENESS_STATES = ["on", "off"] as const;

export type ConversationAwarenessState = (typeof CONVERSATION_AWARENESS_STATES)[number];

export function isListeningMode(value: unknown): value is ListeningModes {
  return (LISTENING_MODES as readonly unknown[]).includes(value);
}

export function isConversationAwarenessState(value: unknown): value is ConversationAwarenessState {
  return (CONVERSATION_AWARENESS_STATES as readonly unknown[]).includes(value);
}

export interface StatusSnapshot {
  listeningMode: ListeningModes | null;
  conversationAwareness: ConversationAwarenessState | null;
}

export interface ConfirmedStateReport<State> {
  state: State;
  deviceName: string | null;
}
