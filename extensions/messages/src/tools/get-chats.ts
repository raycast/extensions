import { loadBuckets, loadChats, loadChatStats, rankChats, type ChatStats, type Interval } from "../ai/chats";
import {
  DATABASE_HINT,
  decodeCursor,
  digitsOf,
  encodeCursor,
  fold,
  formatLocal,
  isDatabaseError,
  loadContactCatalog,
  parseDate,
  timeHeader,
} from "../ai/shared";

type Input = {
  /** Contact or group name, phone number, email address, or participant name to filter by. Omit to list all chats. */
  query?: string;
  /** Only direct chats or only group chats. */
  type?: "direct" | "group";
  /** Only chats that have unread incoming messages. */
  unreadOnly?: boolean;
  /** Only chats with messages on or after this moment; message counts are for this period. ISO 8601 date (local midnight) or date-time. */
  from?: string;
  /** Only chats with messages before this moment; a date-only value includes that whole day. */
  to?: string;
  /** Add message counts per time bucket (day, week, month or year) for all matching chats together. */
  interval?: "day" | "week" | "month" | "year";
  /** Sort order. Default recent (latest message first). */
  sortBy?: "recent" | "total" | "sent" | "received" | "unread";
  /** Number of chats to return, 1-100. Default 20. */
  limit?: number;
  /** The nextCursor value of a previous call with the same filters. */
  cursor?: string;
};

/**
 * List chats (direct and group, including unnamed groups) with names, unread counts, last message time and message counts (total, sent, received).
 * Use it to find which chats exist, who is the most active, how many messages were exchanged in a period, or how many are unread.
 * Do not use it to look up a chat or person before get-messages or send-message; those tools resolve names themselves.
 */
export default async function tool(input: Input) {
  try {
    const limit = Math.min(Math.max(Math.trunc(input.limit ?? 20), 1), 100);
    const fromMs = parseDate(input.from, "from");
    const toMs = parseDate(input.to, "to");
    const sortBy = input.sortBy ?? "recent";
    const scope = { ...input, cursor: undefined, limit: undefined };
    const offset = input.cursor ? decodeCursor<{ offset: number }>(input.cursor, scope).offset : 0;

    const allChats = await loadChats();
    let chats = input.query?.trim() ? rankChats(allChats, input.query).map((entry) => entry.chat) : allChats;
    if (input.type) chats = chats.filter((chat) => chat.type === input.type);
    if (input.unreadOnly) chats = chats.filter((chat) => chat.unreadCount > 0);

    const hasPeriod = fromMs !== undefined || toMs !== undefined;
    const stats = await loadChatStats(fromMs, toMs);
    const statsOf = (rowIds: number[]): ChatStats => {
      const sum: ChatStats = { total: 0, sent: 0, received: 0, lastDateMs: 0 };
      for (const id of rowIds) {
        const s = stats.get(id);
        if (!s) continue;
        sum.total += s.total;
        sum.sent += s.sent;
        sum.received += s.received;
        sum.lastDateMs = Math.max(sum.lastDateMs, s.lastDateMs);
      }
      return sum;
    };

    let entries = chats.map((chat) => ({ chat, stats: statsOf(chat.rowIds) }));
    if (hasPeriod) entries = entries.filter((entry) => entry.stats.total > 0);

    const sorters = {
      recent: (a: (typeof entries)[0], b: (typeof entries)[0]) => b.chat.lastDateMs - a.chat.lastDateMs,
      total: (a: (typeof entries)[0], b: (typeof entries)[0]) => b.stats.total - a.stats.total,
      sent: (a: (typeof entries)[0], b: (typeof entries)[0]) => b.stats.sent - a.stats.sent,
      received: (a: (typeof entries)[0], b: (typeof entries)[0]) => b.stats.received - a.stats.received,
      unread: (a: (typeof entries)[0], b: (typeof entries)[0]) => b.chat.unreadCount - a.chat.unreadCount,
    };
    if (sortBy !== "recent" || !input.query?.trim()) entries.sort(sorters[sortBy]);

    const totals = entries.reduce(
      (sum, entry) => ({
        chats: sum.chats + 1,
        total: sum.total + entry.stats.total,
        sent: sum.sent + entry.stats.sent,
        received: sum.received + entry.stats.received,
        unread: sum.unread + entry.chat.unreadCount,
      }),
      { chats: 0, total: 0, sent: 0, received: 0, unread: 0 },
    );

    const page = entries.slice(offset, offset + limit);
    const buckets = input.interval
      ? await loadBuckets(
          input.interval as Interval,
          entries.flatMap((entry) => entry.chat.rowIds),
          fromMs,
          toMs,
        )
      : undefined;

    let contacts: { name: string; phone?: string; email?: string }[] | undefined;
    if (input.query?.trim() && !input.type && !input.unreadOnly && !hasPeriod) {
      const terms = fold(input.query).split(/\s+/).filter(Boolean);
      const withChat = new Set(allChats.map((chat) => chat.contactId).filter(Boolean));
      const catalog = await loadContactCatalog();
      contacts = catalog
        .filter((contact) => !withChat.has(contact.id))
        .filter((contact) => {
          const text = fold(
            [contact.displayName, contact.givenName, contact.familyName, ...contact.emailAddresses].join(" "),
          );
          const phones = contact.phoneNumbers.map((p) => digitsOf(p.number)).join(" ");
          return terms.every(
            (term) => text.includes(term) || (digitsOf(term).length >= 4 && phones.includes(digitsOf(term))),
          );
        })
        .slice(0, 10)
        .map((contact) => ({
          name: contact.displayName,
          phone: contact.phoneNumbers[0]?.number,
          email: contact.emailAddresses[0],
        }));
      if (contacts.length === 0) contacts = undefined;
    }

    if (page.length === 0 && !contacts) return "No matching chats were found.";

    return {
      ...timeHeader(),
      period: hasPeriod
        ? {
            from: fromMs !== undefined ? formatLocal(fromMs) : undefined,
            to: toMs !== undefined ? formatLocal(toMs) : undefined,
          }
        : undefined,
      chats: page.map(({ chat, stats: s }) => ({
        chatGuid: chat.guid,
        otherChatGuids: chat.guids.length > 1 ? chat.guids.slice(1) : undefined,
        name: chat.name,
        type: chat.type,
        service: chat.service,
        participants: chat.type === "group" ? chat.participants : undefined,
        unread: chat.unreadCount,
        lastMessage: chat.lastDateMs ? formatLocal(chat.lastDateMs) : undefined,
        messages: { total: s.total, sent: s.sent, received: s.received },
      })),
      totals,
      buckets,
      contactsWithoutChat: contacts,
      nextCursor: offset + limit < entries.length ? encodeCursor({ offset: offset + limit }, scope) : undefined,
    };
  } catch (error) {
    if (isDatabaseError(error)) return DATABASE_HINT;
    throw error;
  }
}
