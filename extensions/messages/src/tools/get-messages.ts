import { loadChats, resolveChat } from "../ai/chats";
import { getMessages } from "../ai/messages";
import { DATABASE_HINT, formatLocal, isDatabaseError, parseDate, timeHeader } from "../ai/shared";

type Input = {
  /**
   * Who or which conversation to read: a contact name, group name, phone number, email address, or a chatGuid returned by get-chats.
   * Names are resolved by this tool, so there is no need to call get-chats first. If it is omitted, messages from all conversations are returned.
   * If several conversations match, nothing is read and the candidates are returned so the user can be asked which one is meant.
   */
  chat?: string;
  /**
   * Keywords to look for in the message text. All words must appear (any order, case and accent insensitive).
   * Only use this when the user explicitly asks to find specific words; do not pass it to summarize or list recent messages.
   */
  query?: string;
  /** Only messages on or after this moment. ISO 8601 date (2026-12-01, local midnight) or date-time (2026-12-01T08:00:00+01:00). */
  from?: string;
  /** Only messages before this moment. A date-only value (2026-12-31) includes that whole day. Otherwise an ISO 8601 date-time. */
  to?: string;
  /** Only unread incoming messages. */
  unreadOnly?: boolean;
  /** Number of messages to return, 1-100. Default 50. */
  limit?: number;
  /** The nextCursor value of a previous call with the same filters, to get the next older page. */
  cursor?: string;
};

/**
 * Read messages from the Apple Messages app, newest page first, listed oldest to newest.
 * Each message has the real sender (a contact name or "You"), local date and time, text, reply context, reactions and attachments.
 */
export default async function tool(input: Input) {
  try {
    const limit = Math.min(Math.max(Math.trunc(input.limit ?? 50), 1), 100);
    const fromMs = parseDate(input.from, "from");
    const toMs = parseDate(input.to, "to");
    const allChats = await loadChats();

    let chats = undefined;
    if (input.chat?.trim()) {
      const resolution = resolveChat(allChats, input.chat);
      if (resolution.kind === "none") return `No chat matched "${input.chat}".`;
      if (resolution.kind === "ambiguous") {
        return {
          ambiguous: resolution.candidates.map((chat) => ({
            chatGuid: chat.guid,
            name: chat.name,
            type: chat.type,
            lastMessage: chat.lastDateMs ? formatLocal(chat.lastDateMs) : undefined,
          })),
          hint: "Several chats match. Ask the user which one they mean, then call again with its chatGuid.",
        };
      }
      chats = [resolution.chat];
    }

    const result = await getMessages(
      { chats, query: input.query, fromMs, toMs, unreadOnly: input.unreadOnly, limit, cursor: input.cursor },
      allChats,
    );
    if (result.messages.length === 0 && !result.nextCursor) return "No messages were found.";

    return {
      ...timeHeader(),
      chats: result.chats.map((chat) => ({
        chatGuid: chat.guid,
        name: chat.name,
        type: chat.type,
        service: chat.service,
        participants: chat.type === "group" ? chat.participants : undefined,
      })),
      messages: result.messages,
      nextCursor: result.nextCursor,
      scanned: result.scanned,
    };
  } catch (error) {
    if (isDatabaseError(error)) return DATABASE_HINT;
    throw error;
  }
}
