import { decodeMessageBody, parseMessageAttachments } from "../helpers";
import type { ChatInfo } from "./chats";
import {
  appleNsToMs,
  createNameResolver,
  decodeCursor,
  encodeCursor,
  fold,
  formatLocal,
  msToAppleNs,
  NOT_REACTION,
  query,
  quoteSQL,
  SORT_DATE,
} from "./shared";

export type MessageFilters = {
  chats?: ChatInfo[];
  query?: string;
  fromMs?: number;
  toMs?: number;
  unreadOnly?: boolean;
  limit: number;
  cursor?: string;
};

type Key = { dateNs: string; rowId: number };

type MessageRow = {
  row_id: number;
  chat_row_id: number;
  guid: string;
  date_ns: string;
  is_from_me: number;
  is_read: number;
  item_type: number;
  group_action_type: number;
  group_title: string | null;
  date_edited: number;
  date_retracted: number;
  is_audio_message: number;
  body: string | null;
  plain_text: string | null;
  sender_handle: string | null;
  other_handle: string | null;
  thread_originator_guid: string | null;
  reply_guid: string | null;
  reply_body: string | null;
  reply_plain_text: string | null;
  reply_is_from_me: number | null;
  reply_handle: string | null;
  attachments_json: string | null;
};

type ReactionRow = {
  target: string;
  type: number;
  emoji: string | null;
  is_from_me: number;
  handle: string | null;
  date_ns: string;
};

const MAX_REPLY_TEXT = 200;
const SCAN_BATCH = 2000;
const MAX_SCANNED = 20000;

function scopeOf(filters: MessageFilters) {
  return {
    chats: filters.chats?.flatMap((chat) => chat.rowIds).sort(),
    from: filters.fromMs,
    to: filters.toMs,
    unreadOnly: Boolean(filters.unreadOnly),
    query: filters.query ? fold(filters.query.trim()) : undefined,
  };
}

function whereClause(filters: MessageFilters, cursorKey?: Key): string {
  const parts = [NOT_REACTION];
  if (filters.chats) {
    const ids = filters.chats.flatMap((chat) => chat.rowIds);
    parts.push(`chat_message_join.chat_id IN (${ids.length ? ids.join(",") : "-1"})`);
  }
  if (filters.fromMs !== undefined) parts.push(`${SORT_DATE} >= ${msToAppleNs(filters.fromMs)}`);
  if (filters.toMs !== undefined) parts.push(`${SORT_DATE} < ${msToAppleNs(filters.toMs)}`);
  if (filters.unreadOnly) parts.push("message.is_from_me = 0 AND message.is_read = 0");
  if (cursorKey) {
    parts.push(
      `(${SORT_DATE} < ${BigInt(cursorKey.dateNs)} OR (${SORT_DATE} = ${BigInt(cursorKey.dateNs)} AND message.ROWID < ${Number(cursorKey.rowId)}))`,
    );
  }
  return parts.join(" AND ");
}

const CONTENT_FILTER = `(message.item_type != 0 OR message.text IS NOT NULL OR message.attributedBody IS NOT NULL OR message.cache_has_attachments = 1)`;

async function fetchPage(filters: MessageFilters, cursorKey: Key | undefined, limit: number): Promise<MessageRow[]> {
  return query<MessageRow>(`
    SELECT
      message.ROWID AS row_id,
      chat_message_join.chat_id AS chat_row_id,
      message.guid AS guid,
      CAST(${SORT_DATE} AS TEXT) AS date_ns,
      message.is_from_me AS is_from_me,
      message.is_read AS is_read,
      message.item_type AS item_type,
      message.group_action_type AS group_action_type,
      message.group_title AS group_title,
      message.date_edited AS date_edited,
      message.date_retracted AS date_retracted,
      message.is_audio_message AS is_audio_message,
      hex(message.attributedBody) AS body,
      message.text AS plain_text,
      sender.id AS sender_handle,
      other_h.id AS other_handle,
      message.thread_originator_guid AS thread_originator_guid,
      orig.guid AS reply_guid,
      hex(orig.attributedBody) AS reply_body,
      orig.text AS reply_plain_text,
      orig.is_from_me AS reply_is_from_me,
      orig_h.id AS reply_handle,
      (SELECT json_group_array(json_object('id', a.ROWID, 'filename', a.filename, 'name', a.transfer_name, 'mimeType', a.mime_type, 'sizeBytes', a.total_bytes))
        FROM message_attachment_join maj JOIN attachment a ON a.ROWID = maj.attachment_id
        WHERE maj.message_id = message.ROWID AND a.filename IS NOT NULL AND a.filename NOT LIKE '%.pluginPayloadAttachment') AS attachments_json
    FROM chat_message_join
    JOIN message ON message.ROWID = chat_message_join.message_id
    LEFT JOIN handle sender ON sender.ROWID = message.handle_id
    LEFT JOIN message orig ON orig.guid = message.thread_originator_guid
    LEFT JOIN handle orig_h ON orig_h.ROWID = orig.handle_id
    LEFT JOIN handle other_h ON other_h.ROWID = message.other_handle
    WHERE ${whereClause(filters, cursorKey)} AND ${CONTENT_FILTER}
    ORDER BY ${SORT_DATE} DESC, message.ROWID DESC
    LIMIT ${limit}
  `);
}

async function fetchRowsByIds(ids: number[]): Promise<MessageRow[]> {
  if (ids.length === 0) return [];
  return query<MessageRow>(`
    SELECT
      message.ROWID AS row_id,
      chat_message_join.chat_id AS chat_row_id,
      message.guid AS guid,
      CAST(${SORT_DATE} AS TEXT) AS date_ns,
      message.is_from_me AS is_from_me,
      message.is_read AS is_read,
      message.item_type AS item_type,
      message.group_action_type AS group_action_type,
      message.group_title AS group_title,
      message.date_edited AS date_edited,
      message.date_retracted AS date_retracted,
      message.is_audio_message AS is_audio_message,
      hex(message.attributedBody) AS body,
      message.text AS plain_text,
      sender.id AS sender_handle,
      other_h.id AS other_handle,
      message.thread_originator_guid AS thread_originator_guid,
      orig.guid AS reply_guid,
      hex(orig.attributedBody) AS reply_body,
      orig.text AS reply_plain_text,
      orig.is_from_me AS reply_is_from_me,
      orig_h.id AS reply_handle,
      (SELECT json_group_array(json_object('id', a.ROWID, 'filename', a.filename, 'name', a.transfer_name, 'mimeType', a.mime_type, 'sizeBytes', a.total_bytes))
        FROM message_attachment_join maj JOIN attachment a ON a.ROWID = maj.attachment_id
        WHERE maj.message_id = message.ROWID AND a.filename IS NOT NULL AND a.filename NOT LIKE '%.pluginPayloadAttachment') AS attachments_json
    FROM chat_message_join
    JOIN message ON message.ROWID = chat_message_join.message_id
    LEFT JOIN handle sender ON sender.ROWID = message.handle_id
    LEFT JOIN message orig ON orig.guid = message.thread_originator_guid
    LEFT JOIN handle orig_h ON orig_h.ROWID = orig.handle_id
    LEFT JOIN handle other_h ON other_h.ROWID = message.other_handle
    WHERE message.ROWID IN (${ids.join(",")})
    ORDER BY ${SORT_DATE} DESC, message.ROWID DESC
  `);
}

async function fetchReactions(guids: string[]): Promise<ReactionRow[]> {
  if (guids.length === 0) return [];
  const targets = guids.flatMap((guid) => [`p:0/${guid}`, `p:1/${guid}`, `p:2/${guid}`, `p:3/${guid}`, `bp:${guid}`]);
  return query<ReactionRow>(`
    SELECT
      message.associated_message_guid AS target,
      message.associated_message_type AS type,
      message.associated_message_emoji AS emoji,
      message.is_from_me AS is_from_me,
      handle.id AS handle,
      CAST(message.date AS TEXT) AS date_ns
    FROM message
    LEFT JOIN handle ON handle.ROWID = message.handle_id
    WHERE message.associated_message_guid IN (${targets.map(quoteSQL).join(",")})
      AND message.associated_message_type BETWEEN 2000 AND 3007
    ORDER BY message.date ASC, message.ROWID ASC
  `);
}

const REACTION_EMOJI: Record<number, string> = {
  0: "\u2764\ufe0f",
  1: "\ud83d\udc4d",
  2: "\ud83d\udc4e",
  3: "\ud83d\ude02",
  4: "\u203c\ufe0f",
  5: "\u2753",
};

function bareGuid(target: string): string {
  const slash = target.indexOf("/");
  if (target.startsWith("bp:")) return target.slice(3);
  return slash >= 0 ? target.slice(slash + 1) : target;
}

function cleanText(value: string): string {
  return value
    .replace(/\uFFFC/g, "")
    .replace(/\uFFFD/g, "")
    .trim();
}

function attachmentKind(mime: string | null | undefined): "image" | "video" | "audio" | "file" {
  if (mime?.startsWith("image/")) return "image";
  if (mime?.startsWith("video/")) return "video";
  if (mime?.startsWith("audio/")) return "audio";
  return "file";
}

export type OutputMessage = {
  chat?: string;
  sender: string;
  date: string;
  text?: string;
  replyTo?: { sender: string; text: string };
  reactions?: string[];
  edited?: true;
  unsent?: true;
  unread?: true;
  attachments?: { kind: string; name: string }[];
  event?: string;
};

function bodyOf(row: Pick<MessageRow, "body" | "plain_text">): string {
  return cleanText(decodeMessageBody(row.body ?? "", row.plain_text ?? "") ?? "");
}

async function buildOutput(rows: MessageRow[], chatsByRow: Map<number, ChatInfo>, multiChat: boolean) {
  const reactionRows = await fetchReactions(rows.map((row) => row.guid));
  const resolver = await createNameResolver([
    ...rows.flatMap((row) => [row.sender_handle, row.other_handle, row.reply_handle]),
    ...reactionRows.map((row) => row.handle),
  ]);

  const reactionsByGuid = new Map<string, Map<string, string>>();
  for (const reaction of reactionRows) {
    const guid = bareGuid(reaction.target);
    const who = reaction.is_from_me ? "You" : resolver.name(reaction.handle);
    const removal = reaction.type >= 3000;
    const kind = reaction.type % 1000;
    const symbol = kind === 6 ? (reaction.emoji ?? "\u2764\ufe0f") : (REACTION_EMOJI[kind] ?? "?");
    const map = reactionsByGuid.get(guid) ?? new Map<string, string>();
    const key = `${who}|${kind === 6 ? symbol : kind}`;
    if (removal) map.delete(key);
    else map.set(key, `${symbol} ${who}`);
    reactionsByGuid.set(guid, map);
  }

  const senderName = (row: MessageRow, chat: ChatInfo | undefined) => {
    if (row.is_from_me) return "You";
    if (row.sender_handle) return resolver.name(row.sender_handle);
    return chat?.type === "direct" ? chat.name : "Unknown";
  };

  const output: OutputMessage[] = [];
  let previousReplyGuid: string | null = null;

  for (const row of rows) {
    const chat = chatsByRow.get(row.chat_row_id);
    const actor = senderName(row, chat);
    const message: OutputMessage = { sender: actor, date: formatLocal(appleNsToMs(row.date_ns)) };
    if (multiChat && chat) message.chat = chat.name;

    if (row.item_type !== 0) {
      const other = resolver.name(row.other_handle);
      switch (row.item_type) {
        case 1:
          message.event = row.group_action_type === 1 ? `${actor} removed ${other}` : `${actor} added ${other}`;
          break;
        case 2:
          message.event = `${actor} renamed the group to "${row.group_title ?? ""}"`;
          break;
        case 3:
          message.event =
            row.group_action_type === 1 ? `${actor} left the conversation` : `${actor} kept an audio message`;
          break;
        case 4:
          message.event = `${actor} started sharing location`;
          break;
        default:
          message.event = "system event";
      }
    }

    const text = bodyOf(row);
    if (text) message.text = text;

    if (row.reply_guid && row.reply_guid !== previousReplyGuid) {
      const replyText = bodyOf({ body: row.reply_body, plain_text: row.reply_plain_text });
      message.replyTo = {
        sender: row.reply_is_from_me ? "You" : resolver.name(row.reply_handle),
        text: replyText.length > MAX_REPLY_TEXT ? `${replyText.slice(0, MAX_REPLY_TEXT)}…` : replyText,
      };
    }
    previousReplyGuid = row.reply_guid;

    const reactions = reactionsByGuid.get(row.guid);
    if (reactions && reactions.size > 0) message.reactions = [...reactions.values()];
    if (row.date_edited > 0) message.edited = true;
    if (row.date_retracted > 0) message.unsent = true;
    if (!row.is_from_me && !row.is_read && row.item_type === 0) message.unread = true;

    const attachments = parseMessageAttachments(row.attachments_json ?? "");
    if (attachments.length > 0) {
      message.attachments = attachments.map((attachment) => ({
        kind: row.is_audio_message ? "audio" : attachmentKind(attachment.mimeType),
        name: attachment.name ?? attachment.filename ?? "attachment",
      }));
    }
    output.push(message);
  }

  return output;
}

export async function getMessages(filters: MessageFilters, allChats: ChatInfo[]) {
  const scope = scopeOf(filters);
  const cursorKey = filters.cursor ? decodeCursor<Key>(filters.cursor, scope) : undefined;
  const chatsByRow = new Map<number, ChatInfo>();
  for (const chat of allChats) for (const id of chat.rowIds) chatsByRow.set(id, chat);

  let rows: MessageRow[];
  let nextKey: Key | undefined;
  let scanned: number | undefined;

  const terms = filters.query ? fold(filters.query).split(/\s+/).filter(Boolean) : [];

  if (terms.length === 0) {
    const page = await fetchPage(filters, cursorKey, filters.limit + 1);
    rows = page.slice(0, filters.limit);
    if (page.length > filters.limit) {
      const last = rows[rows.length - 1];
      nextKey = { dateNs: last.date_ns, rowId: last.row_id };
    }
  } else {
    const matchedIds: number[] = [];
    let key = cursorKey;
    let totalScanned = 0;
    let exhausted = false;
    let lastMatchKey: Key | undefined;
    let lastScannedKey: Key | undefined;

    outer: while (totalScanned < MAX_SCANNED) {
      const batch = await query<{
        row_id: number;
        date_ns: string;
        body: string | null;
        plain_text: string | null;
      }>(`
        SELECT message.ROWID AS row_id, CAST(${SORT_DATE} AS TEXT) AS date_ns, hex(message.attributedBody) AS body, message.text AS plain_text
        FROM chat_message_join
        JOIN message ON message.ROWID = chat_message_join.message_id
        WHERE ${whereClause(filters, key)} AND message.item_type = 0 AND (message.text IS NOT NULL OR message.attributedBody IS NOT NULL)
        ORDER BY ${SORT_DATE} DESC, message.ROWID DESC
        LIMIT ${SCAN_BATCH}
      `);
      for (const item of batch) {
        totalScanned += 1;
        lastScannedKey = { dateNs: item.date_ns, rowId: item.row_id };
        const text = fold(bodyOf(item));
        if (terms.every((term) => text.includes(term))) {
          matchedIds.push(item.row_id);
          lastMatchKey = lastScannedKey;
          if (matchedIds.length >= filters.limit) break outer;
        }
      }
      if (batch.length < SCAN_BATCH) {
        exhausted = true;
        break;
      }
      key = lastScannedKey;
    }

    scanned = totalScanned;
    rows = await fetchRowsByIds(matchedIds);
    if (matchedIds.length >= filters.limit) nextKey = lastMatchKey;
    else if (!exhausted) nextKey = lastScannedKey;
  }

  const involved = new Set(rows.map((row) => row.chat_row_id));
  const involvedChats = [...new Set([...involved].map((id) => chatsByRow.get(id)).filter(Boolean))] as ChatInfo[];
  const messages = await buildOutput([...rows].reverse(), chatsByRow, involvedChats.length > 1);

  return {
    chats: involvedChats,
    messages,
    nextCursor: nextKey ? encodeCursor({ ...nextKey }, scope) : undefined,
    scanned,
  };
}
