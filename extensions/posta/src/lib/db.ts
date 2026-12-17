import { existsSync } from "fs";
import { homedir } from "os";
import { join } from "path";

// Posta's local mail cache. The schema belongs to the Posta app: read only, never write.
export const DB_PATH = join(homedir(), "Library", "Application Support", "Posta", "posta.sqlite");

export function databaseExists(): boolean {
  try {
    return existsSync(DB_PATH);
  } catch {
    return false;
  }
}

export type AccountRow = {
  id: string;
  email: string;
  displayName: string | null;
  customName: string | null;
  colorName: string;
};

export type MessageRow = {
  id: string;
  accountId: string;
  subject: string;
  senderName: string | null;
  senderEmail: string;
  snippet: string;
  sortDate: string;
  isUnread: number;
  isStarred: number;
  hasAttachments: number;
  // Unread messages in the same conversation; only set by the unread (per-conversation) query.
  threadUnreadCount?: number;
};

export type MessageFilter = {
  accountId?: string;
  search?: string;
  unreadInboxOnly?: boolean;
  includeHiddenAccounts?: boolean;
  limit?: number;
};

export const ACCOUNTS_QUERY = `
SELECT id, email, display_name AS displayName, custom_name AS customName, color_name AS colorName
FROM accounts
ORDER BY sort_order, email`;

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function likePattern(term: string): string {
  const escaped = term.replace(/[\\%_]/g, (c) => `\\${c}`);
  return sqlString(`%${escaped}%`);
}

function hasLabel(gmailLabelId: string): string {
  return `EXISTS (SELECT 1 FROM message_labels ml JOIN labels l ON l.id = ml.label_id
    WHERE ml.message_id = m.id AND l.gmail_label_id = ${sqlString(gmailLabelId)})`;
}

function withoutLabels(gmailLabelIds: string[]): string {
  return `NOT EXISTS (SELECT 1 FROM message_labels ml JOIN labels l ON l.id = ml.label_id
  WHERE ml.message_id = m.id AND l.gmail_label_id IN (${gmailLabelIds.map(sqlString).join(", ")}))`;
}

function whereClause({ accountId, search, unreadInboxOnly, includeHiddenAccounts }: MessageFilter): string {
  // Posta hides trash, spam and drafts from its lists; its unread count leaves out only spam and trash.
  const conditions = [withoutLabels(unreadInboxOnly ? ["TRASH", "SPAM"] : ["TRASH", "SPAM", "DRAFT"])];
  if (accountId) {
    conditions.push(`m.account_id = ${sqlString(accountId)}`);
  } else if (unreadInboxOnly && !includeHiddenAccounts) {
    // Match Posta's All Inboxes and Dock badge, which leave out accounts excluded from the unified inbox.
    // Posta profiles live in its UserDefaults and are not applied here.
    conditions.push("m.account_id IN (SELECT id FROM accounts WHERE include_in_unified_inbox = 1)");
  }
  if (unreadInboxOnly) {
    conditions.push("m.is_unread = 1", hasLabel("INBOX"));
  }
  for (const term of (search ?? "").trim().split(/\s+/).filter(Boolean)) {
    const pattern = likePattern(term);
    conditions.push(
      `(m.subject LIKE ${pattern} ESCAPE '\\' OR m.sender_name LIKE ${pattern} ESCAPE '\\'` +
        ` OR m.sender_email LIKE ${pattern} ESCAPE '\\' OR m.snippet LIKE ${pattern} ESCAPE '\\')`,
    );
  }
  return conditions.join("\n  AND ");
}

const MESSAGE_COLUMNS = `m.id, m.account_id AS accountId, m.subject, m.sender_name AS senderName,
  m.sender_email AS senderEmail, m.snippet, COALESCE(m.internal_date, m.date) AS sortDate, m.is_unread AS isUnread,
  m.is_starred AS isStarred, m.has_attachments AS hasAttachments`;

export function messagesQuery(filter: MessageFilter): string {
  const limit = Math.max(1, Math.floor(filter.limit ?? 200));
  if (filter.unreadInboxOnly) {
    // One row per conversation (newest matching unread message), like Posta's unread count since 0.2.7.
    // Gmail thread ids are per account, so a conversation is (account_id, gmail_thread_id).
    return `
SELECT * FROM (
  SELECT ${MESSAGE_COLUMNS},
    COUNT(*) OVER thread AS threadUnreadCount,
    ROW_NUMBER() OVER (thread ORDER BY COALESCE(m.internal_date, m.date) DESC) AS threadRank
  FROM messages m
  WHERE ${whereClause(filter)}
  WINDOW thread AS (PARTITION BY m.account_id, m.gmail_thread_id)
)
WHERE threadRank = 1
ORDER BY sortDate DESC
LIMIT ${limit}`;
  }
  return `
SELECT ${MESSAGE_COLUMNS}
FROM messages m
WHERE ${whereClause(filter)}
ORDER BY sortDate DESC
LIMIT ${limit}`;
}

// Unread mode counts conversations, matching Posta's Dock badge since 0.2.7 (cached part only:
// Posta also adds Gmail's count of unread conversations it never synced, which is not in the database).
export function messageCountQuery(filter: MessageFilter): string {
  if (filter.unreadInboxOnly) {
    return `SELECT COUNT(*) AS count FROM (
  SELECT DISTINCT m.account_id, m.gmail_thread_id FROM messages m WHERE ${whereClause(filter)}
)`;
  }
  return `SELECT COUNT(*) AS count FROM messages m WHERE ${whereClause(filter)}`;
}

export function accountName(account: AccountRow | undefined): string {
  if (!account) return "";
  return account.customName || account.displayName || account.email;
}

// Gmail snippets keep HTML entities such as &#39; and &amp;.
export function decodeEntities(text: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const code =
        entity[1] === "x" || entity[1] === "X" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return named[entity.toLowerCase()] ?? match;
  });
}
