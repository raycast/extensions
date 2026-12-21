export interface ScheduledMessage {
  /** CoreMIDI unique ID of the destination. */
  uniqueId: number;
  /** One complete MIDI message. */
  bytes: number[];
  /** When to send, in milliseconds from the start of the batch. */
  offsetMs: number;
}

/** "Sent" means handed to CoreMIDI. It does not prove that gear received the message. */
export type SendResult = { isSent: true } | { isSent: false; error: string };

/** Checks the untyped value returned by Swift, which must hold one result per message. */
export function parseSendResults(value: unknown, messageCount: number): SendResult[] {
  if (!Array.isArray(value) || value.length !== messageCount || !value.every(isSendResult)) {
    throw new Error("Unexpected send results from Swift");
  }
  return value;
}

function isSendResult(value: unknown): value is SendResult {
  if (typeof value !== "object" || value === null) return false;
  const { isSent, error } = value as Record<string, unknown>;
  return isSent === true || (isSent === false && typeof error === "string");
}
