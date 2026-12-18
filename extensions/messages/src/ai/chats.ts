import {
  appleNsToMs,
  createNameResolver,
  digitsOf,
  fold,
  msToAppleNs,
  NOT_REACTION,
  query,
  quoteSQL,
  SORT_DATE,
} from "./shared";

export type ChatInfo = {
  rowIds: number[];
  guids: string[];
  guid: string;
  identifier: string;
  type: "direct" | "group";
  service: string;
  name: string;
  participants: string[];
  handles: string[];
  contactId?: string;
  lastDateMs: number;
  unreadCount: number;
};

type ChatRow = {
  row_id: number;
  guid: string;
  chat_identifier: string;
  display_name: string | null;
  style: number;
  service_name: string | null;
  handles: string | null;
  last_date: string | null;
  unread_count: number;
};

const MAX_CHATS = 2000;
const MAX_LISTED_PARTICIPANTS = 6;

export async function loadChats(): Promise<ChatInfo[]> {
  const rows = await query<ChatRow>(`
    SELECT
      chat.ROWID AS row_id,
      chat.guid AS guid,
      chat.chat_identifier AS chat_identifier,
      NULLIF(chat.display_name, '') AS display_name,
      chat.style AS style,
      chat.service_name AS service_name,
      (SELECT GROUP_CONCAT(handle.id, char(31)) FROM chat_handle_join JOIN handle ON handle.ROWID = chat_handle_join.handle_id WHERE chat_handle_join.chat_id = chat.ROWID) AS handles,
      CAST((SELECT MAX(cmj.message_date) FROM chat_message_join cmj WHERE cmj.chat_id = chat.ROWID) AS TEXT) AS last_date,
      (SELECT COUNT(*) FROM chat_message_join JOIN message ON message.ROWID = chat_message_join.message_id
        WHERE chat_message_join.chat_id = chat.ROWID AND message.is_from_me = 0 AND message.is_read = 0 AND message.item_type = 0 AND ${NOT_REACTION}) AS unread_count
    FROM chat
    WHERE chat.chat_identifier IS NOT NULL AND chat.chat_identifier != ''
    ORDER BY last_date DESC
    LIMIT ${MAX_CHATS}
  `);

  const allHandles = rows.flatMap((row) => [
    ...(row.handles?.split("\u001f") ?? []),
    ...(row.style === 43 ? [] : [row.chat_identifier]),
  ]);
  const resolver = await createNameResolver(allHandles);

  const chats: ChatInfo[] = [];
  const direct = new Map<string, ChatInfo>();

  for (const row of rows) {
    const isGroup = row.style === 43;
    const handles = row.handles?.split("\u001f").filter(Boolean) ?? [];
    const lastDateMs = row.last_date && row.last_date !== "0" ? appleNsToMs(row.last_date) : 0;
    const service = row.service_name ?? "iMessage";

    if (isGroup) {
      const names = handles.map((handle) => resolver.name(handle));
      const listed = names.slice(0, MAX_LISTED_PARTICIPANTS).join(", ");
      const extra = names.length > MAX_LISTED_PARTICIPANTS ? ` +${names.length - MAX_LISTED_PARTICIPANTS}` : "";
      chats.push({
        rowIds: [row.row_id],
        guids: [row.guid],
        guid: row.guid,
        identifier: row.chat_identifier,
        type: "group",
        service,
        name: row.display_name ?? (listed ? `${listed}${extra}` : row.chat_identifier),
        participants: names,
        handles,
        lastDateMs,
        unreadCount: row.unread_count,
      });
      continue;
    }

    const contactId = resolver.contactId(row.chat_identifier);
    const mergeKey = contactId ?? `handle:${row.chat_identifier}`;
    const existing = direct.get(mergeKey);
    if (existing) {
      existing.rowIds.push(row.row_id);
      existing.guids.push(row.guid);
      existing.handles.push(row.chat_identifier);
      existing.unreadCount += row.unread_count;
      continue;
    }
    const chat: ChatInfo = {
      rowIds: [row.row_id],
      guids: [row.guid],
      guid: row.guid,
      identifier: row.chat_identifier,
      type: "direct",
      service,
      name: resolver.name(row.chat_identifier),
      participants: [],
      handles: [row.chat_identifier],
      contactId,
      lastDateMs,
      unreadCount: row.unread_count,
    };
    direct.set(mergeKey, chat);
    chats.push(chat);
  }

  return chats;
}

function searchableText(chat: ChatInfo): string {
  return fold([chat.name, chat.identifier, ...chat.participants, ...chat.handles, ...chat.guids].join(" "));
}

function score(chat: ChatInfo, rawQuery: string, folded: string, terms: string[]): number {
  if (chat.guids.includes(rawQuery.trim())) return 4;
  const queryDigits = digitsOf(rawQuery);
  if (queryDigits.length >= 7 && chat.handles.some((handle) => digitsOf(handle).endsWith(queryDigits.slice(-9)))) {
    return 3;
  }
  const name = fold(chat.name);
  if (name === folded || chat.handles.some((handle) => fold(handle) === folded)) return 3;
  if (name.startsWith(folded)) return 2;
  const text = searchableText(chat);
  if (terms.every((term) => text.includes(term))) return 1;
  return 0;
}

export function rankChats(chats: ChatInfo[], rawQuery: string): { chat: ChatInfo; score: number }[] {
  const folded = fold(rawQuery.trim());
  const terms = folded.split(/\s+/).filter(Boolean);
  if (terms.length === 0) return chats.map((chat) => ({ chat, score: 1 }));
  return chats
    .map((chat) => ({ chat, score: score(chat, rawQuery, folded, terms) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.chat.lastDateMs - a.chat.lastDateMs);
}

export type ChatResolution =
  { kind: "match"; chat: ChatInfo } | { kind: "ambiguous"; candidates: ChatInfo[] } | { kind: "none" };

export function resolveChat(chats: ChatInfo[], rawQuery: string): ChatResolution {
  const ranked = rankChats(chats, rawQuery);
  if (ranked.length === 0) return { kind: "none" };
  const top = ranked[0].score;
  const best = ranked.filter((entry) => entry.score === top).map((entry) => entry.chat);
  if (best.length === 1) return { kind: "match", chat: best[0] };
  return { kind: "ambiguous", candidates: best.slice(0, 10) };
}

export type ChatStats = { total: number; sent: number; received: number; lastDateMs: number };

function rangeClause(fromMs?: number, toMs?: number): string {
  const parts: string[] = [];
  if (fromMs !== undefined) parts.push(`${SORT_DATE} >= ${msToAppleNs(fromMs)}`);
  if (toMs !== undefined) parts.push(`${SORT_DATE} < ${msToAppleNs(toMs)}`);
  return parts.length ? ` AND ${parts.join(" AND ")}` : "";
}

export async function loadChatStats(
  fromMs?: number,
  toMs?: number,
  rowIds?: number[],
): Promise<Map<number, ChatStats>> {
  const rows = await query<{ chat_id: number; total: number; sent: number; received: number; last_date: string }>(`
    SELECT
      chat_message_join.chat_id AS chat_id,
      COUNT(*) AS total,
      SUM(message.is_from_me) AS sent,
      SUM(1 - message.is_from_me) AS received,
      CAST(MAX(${SORT_DATE}) AS TEXT) AS last_date
    FROM chat_message_join
    JOIN message ON message.ROWID = chat_message_join.message_id
    WHERE message.item_type = 0 AND ${NOT_REACTION}${rangeClause(fromMs, toMs)}
    ${rowIds ? `AND chat_message_join.chat_id IN (${rowIds.join(",")})` : ""}
    GROUP BY chat_message_join.chat_id
  `);
  return new Map(
    rows.map((row) => [
      row.chat_id,
      {
        total: row.total,
        sent: row.sent ?? 0,
        received: row.received ?? 0,
        lastDateMs: row.last_date ? appleNsToMs(row.last_date) : 0,
      },
    ]),
  );
}

export type Interval = "day" | "week" | "month" | "year";

const BUCKET_FORMAT: Record<Interval, string> = {
  day: "%Y-%m-%d",
  week: "%Y-W%W",
  month: "%Y-%m",
  year: "%Y",
};

export async function loadBuckets(interval: Interval, rowIds: number[], fromMs?: number, toMs?: number) {
  if (rowIds.length === 0) return [];
  const bucket = `strftime(${quoteSQL(BUCKET_FORMAT[interval])}, datetime(${SORT_DATE} / 1000000000 + strftime('%s', '2001-01-01'), 'unixepoch', 'localtime'))`;
  return query<{ bucket: string; total: number; sent: number; received: number }>(`
    SELECT ${bucket} AS bucket, COUNT(*) AS total, SUM(message.is_from_me) AS sent, SUM(1 - message.is_from_me) AS received
    FROM chat_message_join
    JOIN message ON message.ROWID = chat_message_join.message_id
    WHERE message.item_type = 0 AND ${NOT_REACTION}${rangeClause(fromMs, toMs)}
      AND chat_message_join.chat_id IN (${rowIds.join(",")})
    GROUP BY bucket
    ORDER BY bucket
  `);
}
