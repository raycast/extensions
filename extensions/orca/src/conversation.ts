/** `unknown` covers a missing `state` and any value this does not know: neither is ever an end. */
export type TurnState = "done" | "working" | "unknown";

/** `role` is `user`, `assistant`, or `error` for an error entry of the CLI. */
export type Entry = { role: string; text: string };

/** `limited`: the CLI left out or cut short part of the conversation. */
export type Conversation = {
  state: TurnState;
  entries: Entry[];
  limited: boolean;
};

const NO_ERROR_DETAIL = "Error without details.";

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};

const asTurnState = (value: unknown): TurnState =>
  value === "done" || value === "working" ? value : "unknown";

/**
 * Turns the result of `orca agent read` into a conversation. Right after a
 * launch `state` is absent, and Orca's rule is that no state means unknown,
 * never done. Messages with text are kept, and so are error entries (role
 * `error`, from their text or message); tool calls, which come as a message
 * with no text, and anything else are dropped.
 */
export function parseConversation(result: unknown): Conversation {
  const root = asRecord(result);
  const rawEntries = Array.isArray(root.entries) ? root.entries : [];

  const entries: Entry[] = [];
  for (const raw of rawEntries) {
    const record = asRecord(raw);
    if (record.kind === "error") {
      const detail = [record.text, record.message].find(
        (candidate): candidate is string =>
          typeof candidate === "string" && candidate !== "",
      );
      entries.push({ role: "error", text: detail ?? NO_ERROR_DETAIL });
      continue;
    }
    if (
      record.kind !== "message" ||
      typeof record.text !== "string" ||
      record.text === ""
    ) {
      continue;
    }
    entries.push({
      role: typeof record.role === "string" ? record.role : "",
      text: record.text,
    });
  }

  return {
    state: asTurnState(root.state),
    entries,
    limited: root.limited === true,
  };
}

/** The last assistant entry after the last user entry, or null when there is none. */
export function latestReply(conversation: Conversation): string | null {
  for (let index = conversation.entries.length - 1; index >= 0; index--) {
    const entry = conversation.entries[index];
    if (entry.role === "assistant") return entry.text;
    if (entry.role === "user") return null;
  }
  return null;
}

/** The error text when the last entry is an error, otherwise null. */
export function latestError(conversation: Conversation): string | null {
  const last = conversation.entries[conversation.entries.length - 1];
  return last?.role === "error" ? last.text : null;
}

/**
 * The bot has answered when its turn is over, a reply follows the last user
 * message and no error closes the exchange.
 */
export function isAnswered(conversation: Conversation): boolean {
  return (
    conversation.state === "done" &&
    latestReply(conversation) !== null &&
    latestError(conversation) === null
  );
}

/** Joins consecutive entries of one role — the fragments of a single reply — into one, leaving the input alone. */
export function mergeFragments(entries: Entry[]): Entry[] {
  const merged: Entry[] = [];
  for (const entry of entries) {
    const previous = merged[merged.length - 1];
    if (
      previous !== undefined &&
      previous.role === entry.role &&
      entry.role !== "error"
    ) {
      merged[merged.length - 1] = {
        role: previous.role,
        text: `${previous.text}\n\n${entry.text}`,
      };
    } else {
      merged.push({ ...entry });
    }
  }
  return merged;
}
