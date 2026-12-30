import { rmSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

export type ConversationType = "direct" | "group";

export interface ConversationKey {
  id: string;
  type: ConversationType;
  peerUuid?: string | null;
  peerNumber?: string | null;
  groupId?: string | null;
  fallbackName?: string | null;
}

export interface Attachment {
  id: string | null;
  contentType: string;
  filename: string | null;
  size: number | null;
  width: number | null;
  height: number | null;
  caption: string | null;
  path: string | null;
}

export interface Quote {
  timestamp: number;
  authorUuid: string | null;
  authorNumber: string | null;
  text: string | null;
}

export interface NewMessage {
  conversationId: string;
  authorUuid: string | null;
  authorNumber: string | null;
  sentAt: number;
  outgoing: boolean;
  body: string | null;
  quote: Quote | null;
  attachments: Attachment[];
  sticker: boolean;
  expiresIn: number;
  read: boolean;
}

export interface ContactRow {
  key: string;
  uuid: string | null;
  number: string | null;
  username: string | null;
  name: string | null;
}

export interface GroupRow {
  id: string;
  name: string | null;
  isMember: boolean;
  members: { uuid: string | null; number: string | null }[];
}

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS conversations (
  id              TEXT PRIMARY KEY,
  type            TEXT NOT NULL,
  peer_uuid       TEXT,
  peer_number     TEXT,
  group_id        TEXT,
  fallback_name   TEXT,
  last_message_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS messages (
  id              INTEGER PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  author_key      TEXT NOT NULL,
  author_uuid     TEXT,
  author_number   TEXT,
  sent_at         INTEGER NOT NULL,
  received_at     INTEGER NOT NULL,
  outgoing        INTEGER NOT NULL,
  body            TEXT,
  quote           TEXT,
  attachments     TEXT,
  sticker         INTEGER NOT NULL DEFAULT 0,
  read_at         INTEGER,
  deleted         INTEGER NOT NULL DEFAULT 0,
  edited_at       INTEGER,
  status          TEXT,
  expires_in      INTEGER NOT NULL DEFAULT 0,
  expires_at      INTEGER,
  UNIQUE (author_key, sent_at)
);
CREATE INDEX IF NOT EXISTS messages_by_conversation ON messages (conversation_id, sent_at);
CREATE INDEX IF NOT EXISTS messages_unread ON messages (conversation_id) WHERE outgoing = 0 AND read_at IS NULL AND deleted = 0;
CREATE INDEX IF NOT EXISTS messages_expiry ON messages (expires_at) WHERE expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS reactions (
  message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  author_key TEXT NOT NULL,
  emoji      TEXT NOT NULL,
  at         INTEGER NOT NULL,
  PRIMARY KEY (message_id, author_key)
);

CREATE TABLE IF NOT EXISTS contacts (
  key      TEXT PRIMARY KEY,
  uuid     TEXT,
  number   TEXT,
  username TEXT,
  name     TEXT,
  is_contact INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS contacts_by_number ON contacts (number);

CREATE TABLE IF NOT EXISTS groups (
  id        TEXT PRIMARY KEY,
  name      TEXT,
  is_member INTEGER NOT NULL DEFAULT 1,
  members   TEXT NOT NULL DEFAULT '[]'
);

-- Read receipts that could not be sent yet; retried on the next markRead or sync.
CREATE TABLE IF NOT EXISTS pending_receipts (
  author_key TEXT NOT NULL,
  sent_at    INTEGER NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (author_key, sent_at)
);

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT
);
`;

export function authorKey(uuid: string | null | undefined, number: string | null | undefined): string {
  const key = uuid ?? number;
  if (!key) throw new Error("message author has neither uuid nor number");
  return key;
}

export function directConversationId(uuid: string | null | undefined, number: string | null | undefined): string {
  if (uuid) return `u:${uuid}`;
  if (number) return `n:${number}`;
  throw new Error("direct conversation peer has neither uuid nor number");
}

export function groupConversationId(groupId: string): string {
  return `g:${groupId}`;
}

type Row = Record<string, SQLInputValue>;

const MESSAGE_SELECT = `SELECT m.id, m.conversation_id AS conversationId,
       m.author_key AS authorKey, m.author_uuid AS authorUuid, m.author_number AS authorNumber,
       CASE WHEN m.outgoing = 1 THEN 'You' ELSE COALESCE(a.name, a.number, m.author_number, 'Unknown') END AS authorName,
       m.sent_at AS sentAt, m.received_at AS receivedAt, m.outgoing, m.body, m.quote, m.attachments,
       m.sticker, m.read_at AS readAt, m.deleted, m.edited_at AS editedAt, m.status, m.expires_at AS expiresAt
  FROM messages m
  LEFT JOIN contacts a ON a.key = m.author_key`;

/** Gives up on a read receipt after this many failed attempts (e.g. the sender left Signal). */
export const MAX_RECEIPT_ATTEMPTS = 10;

export class Store {
  readonly db: DatabaseSync;
  selfUuid: string | null;
  readonly selfNumber: string;
  private readonly attachmentDir: string | undefined;

  /**
   * `attachmentDir` is signal-cli's download folder. Files in it are deleted with their messages; files
   * elsewhere (the ones you attached when sending) are never touched.
   */
  constructor(path: string, selfNumber: string, selfUuid: string | null, attachmentDir?: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(SCHEMA);
    this.selfNumber = selfNumber;
    this.selfUuid = selfUuid;
    this.attachmentDir = attachmentDir;
  }

  /**
   * Deletes the downloaded files of the messages matching `where`; call before deleting or blanking them.
   * Returns the ids of the messages whose files could not all be deleted, and the first error.
   */
  private removeDownloads(where: string, ...params: SQLInputValue[]): { failed: number[]; error?: Error } {
    const failed: number[] = [];
    let error: Error | undefined;
    if (!this.attachmentDir) return { failed };
    const dir = resolve(this.attachmentDir);
    const rows = this.db
      .prepare(`SELECT id, attachments FROM messages WHERE attachments IS NOT NULL AND (${where})`)
      .all(...params) as { id: number; attachments: string }[];
    for (const row of rows) {
      let ok = true;
      for (const a of JSON.parse(row.attachments) as Attachment[]) {
        if (!a.path) continue;
        const file = resolve(a.path);
        const rel = relative(dir, file);
        if (!rel || rel.startsWith("..") || isAbsolute(rel)) continue;
        try {
          rmSync(file, { force: true });
        } catch (err) {
          ok = false;
          error ??= err as Error;
        }
      }
      if (!ok) failed.push(row.id);
    }
    return { failed, error };
  }

  /**
   * Deletes the messages matching `where` with their downloaded files. A message whose file can't be deleted
   * stays, so a later purge can try again; the others are deleted before the error is thrown.
   */
  private purgeWhere(where: string, ...params: SQLInputValue[]): number {
    const { failed, error } = this.removeDownloads(where, ...params);
    const keep = failed.length > 0 ? ` AND id NOT IN (${failed.map(() => "?").join(", ")})` : "";
    const deleted = Number(
      this.db.prepare(`DELETE FROM messages WHERE (${where})${keep}`).run(...params, ...failed).changes,
    );
    if (error) {
      const n = failed.length;
      throw new Error(
        `${n} message${n === 1 ? "" : "s"} kept: a downloaded file could not be deleted (${error.message})`,
      );
    }
    return deleted;
  }

  close(): void {
    this.db.close();
  }

  tx<T>(fn: () => T): T {
    this.db.exec("BEGIN");
    try {
      const out = fn();
      this.db.exec("COMMIT");
      return out;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  setMeta(key: string, value: string): void {
    this.db
      .prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(key, value);
  }

  getMeta(key: string): string | undefined {
    const row = this.db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined;
    return row?.value;
  }

  isSelf(uuid: string | null | undefined, number: string | null | undefined): boolean {
    return (!!uuid && uuid === this.selfUuid) || (!!number && number === this.selfNumber);
  }

  // ---- writes -------------------------------------------------------------------------------

  upsertConversation(c: ConversationKey): void {
    this.db
      .prepare(
        `INSERT INTO conversations (id, type, peer_uuid, peer_number, group_id, fallback_name)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           peer_uuid     = COALESCE(excluded.peer_uuid, peer_uuid),
           peer_number   = COALESCE(excluded.peer_number, peer_number),
           fallback_name = COALESCE(excluded.fallback_name, fallback_name)`,
      )
      .run(c.id, c.type, c.peerUuid ?? null, c.peerNumber ?? null, c.groupId ?? null, c.fallbackName ?? null);
  }

  /** Inserts a message; returns false when it was already stored (same author + timestamp). */
  insertMessage(m: NewMessage): boolean {
    const now = Date.now();
    const key = authorKey(m.authorUuid, m.authorNumber);
    const readAt = m.outgoing || m.read ? now : null;
    const expiresAt = m.expiresIn > 0 && readAt !== null ? (m.outgoing ? m.sentAt : readAt) + m.expiresIn * 1000 : null;
    const res = this.db
      .prepare(
        `INSERT OR IGNORE INTO messages
           (conversation_id, author_key, author_uuid, author_number, sent_at, received_at, outgoing,
            body, quote, attachments, sticker, read_at, status, expires_in, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        m.conversationId,
        key,
        m.authorUuid,
        m.authorNumber,
        m.sentAt,
        now,
        m.outgoing ? 1 : 0,
        m.body,
        m.quote ? JSON.stringify(m.quote) : null,
        m.attachments.length > 0 ? JSON.stringify(m.attachments) : null,
        m.sticker ? 1 : 0,
        readAt,
        m.outgoing ? "sent" : null,
        m.expiresIn,
        expiresAt,
      );
    if (res.changes === 0) return false;
    this.db
      .prepare("UPDATE conversations SET last_message_at = MAX(last_message_at, ?) WHERE id = ?")
      .run(m.sentAt, m.conversationId);
    return true;
  }

  private findMessageId(authorUuid: string | null, authorNumber: string | null, sentAt: number): number | undefined {
    const row = this.db
      .prepare("SELECT id FROM messages WHERE sent_at = ? AND (author_key = ? OR author_key = ?)")
      .get(sentAt, authorUuid ?? "", authorNumber ?? "") as { id: number } | undefined;
    return row?.id;
  }

  setReaction(
    target: { authorUuid: string | null; authorNumber: string | null; sentAt: number },
    reactorKey: string,
    emoji: string,
    remove: boolean,
  ): boolean {
    const id = this.findMessageId(target.authorUuid, target.authorNumber, target.sentAt);
    if (id === undefined) return false;
    if (remove) {
      this.db.prepare("DELETE FROM reactions WHERE message_id = ? AND author_key = ?").run(id, reactorKey);
    } else {
      this.db
        .prepare(
          `INSERT INTO reactions (message_id, author_key, emoji, at) VALUES (?, ?, ?, ?)
           ON CONFLICT(message_id, author_key) DO UPDATE SET emoji = excluded.emoji, at = excluded.at`,
        )
        .run(id, reactorKey, emoji, Date.now());
    }
    return true;
  }

  markDeleted(authorUuid: string | null, authorNumber: string | null, sentAt: number): void {
    const id = this.findMessageId(authorUuid, authorNumber, sentAt);
    if (id === undefined) return;
    const { error } = this.removeDownloads("id = ?", id);
    if (error) throw error; // the deletion is retried with the envelope
    this.db
      .prepare("UPDATE messages SET deleted = 1, body = NULL, attachments = NULL, quote = NULL WHERE id = ?")
      .run(id);
    this.db.prepare("DELETE FROM reactions WHERE message_id = ?").run(id);
  }

  applyEdit(
    authorUuid: string | null,
    authorNumber: string | null,
    targetSentAt: number,
    body: string | null,
    attachments: Attachment[],
  ): void {
    const id = this.findMessageId(authorUuid, authorNumber, targetSentAt);
    if (id === undefined) return;
    this.db
      // A late edit must not bring back a message that was deleted for everyone.
      .prepare(
        "UPDATE messages SET body = ?, attachments = COALESCE(?, attachments), edited_at = ? WHERE id = ? AND deleted = 0",
      )
      .run(body, attachments.length > 0 ? JSON.stringify(attachments) : null, Date.now(), id);
  }

  /**
   * Marks the given incoming message, and every earlier incoming message in its conversation, as read.
   * This mirrors what Signal clients do with read sync messages.
   */
  markReadUpTo(authorUuid: string | null, authorNumber: string | null, sentAt: number): void {
    const row = this.db
      .prepare("SELECT conversation_id FROM messages WHERE sent_at = ? AND (author_key = ? OR author_key = ?)")
      .get(sentAt, authorUuid ?? "", authorNumber ?? "") as { conversation_id: string } | undefined;
    if (!row) return;
    this.markConversationRead(row.conversation_id, sentAt);
  }

  /** Marks incoming unread messages read; returns them (for sending receipts). */
  markConversationRead(
    conversationId: string,
    upTo = Number.MAX_SAFE_INTEGER,
  ): { authorKey: string; sentAt: number }[] {
    const now = Date.now();
    const rows = this.db
      .prepare(
        `SELECT id, author_key, sent_at, expires_in FROM messages
         WHERE conversation_id = ? AND outgoing = 0 AND read_at IS NULL AND sent_at <= ?`,
      )
      .all(conversationId, upTo) as { id: number; author_key: string; sent_at: number; expires_in: number }[];
    const upd = this.db.prepare("UPDATE messages SET read_at = ?, expires_at = ? WHERE id = ?");
    for (const r of rows) {
      upd.run(now, r.expires_in > 0 ? now + r.expires_in * 1000 : null, r.id);
    }
    return rows.map((r) => ({ authorKey: r.author_key, sentAt: r.sent_at }));
  }

  /** Updates delivery/read status of our own outgoing messages from a receipt. */
  applyReceipt(timestamps: number[], status: "delivered" | "read" | "viewed"): void {
    const rank = { sent: 0, delivered: 1, read: 2, viewed: 3 } as const;
    const upd = this.db.prepare(
      `UPDATE messages SET status = ? WHERE outgoing = 1 AND sent_at = ?
       AND CASE COALESCE(status, 'sent') WHEN 'sent' THEN 0 WHEN 'delivered' THEN 1 WHEN 'read' THEN 2 ELSE 3 END < ?`,
    );
    for (const ts of timestamps) upd.run(status, ts, rank[status]);
  }

  /** Deletes disappearing messages whose timer ran out, with their downloaded files. */
  purgeExpired(): number {
    return this.purgeWhere("expires_at IS NOT NULL AND expires_at < ?", Date.now());
  }

  /** Deletes messages sent before `ts` (their reactions and downloaded files go with them). Conversations stay. */
  purgeOlderThan(ts: number): number {
    return this.purgeWhere("sent_at < ?", ts);
  }

  /** The timer of the newest message in a conversation, in seconds (0: no disappearing messages known). */
  lastExpiresIn(conversationId: string): number {
    const row = this.db
      .prepare("SELECT expires_in FROM messages WHERE conversation_id = ? ORDER BY sent_at DESC LIMIT 1")
      .get(conversationId) as { expires_in: number } | undefined;
    return row?.expires_in ?? 0;
  }

  // ---- read receipts still to send ------------------------------------------------------------

  queueReceipts(receipts: { authorKey: string; sentAt: number }[]): void {
    const ins = this.db.prepare("INSERT OR IGNORE INTO pending_receipts (author_key, sent_at) VALUES (?, ?)");
    for (const r of receipts) ins.run(r.authorKey, r.sentAt);
  }

  /** Queued receipts, grouped by the sender they go to. */
  pendingReceipts(): Map<string, number[]> {
    const rows = this.db
      .prepare("SELECT author_key, sent_at FROM pending_receipts ORDER BY author_key, sent_at")
      .all() as { author_key: string; sent_at: number }[];
    const byAuthor = new Map<string, number[]>();
    for (const r of rows) byAuthor.set(r.author_key, [...(byAuthor.get(r.author_key) ?? []), r.sent_at]);
    return byAuthor;
  }

  clearPendingReceipts(): void {
    this.db.exec("DELETE FROM pending_receipts");
  }

  /** Records the outcome of sending one sender's receipts: sent ones are dropped, failed ones retried later. */
  settleReceipts(authorKey: string, sentAts: number[], ok: boolean): void {
    const stmt = ok
      ? this.db.prepare("DELETE FROM pending_receipts WHERE author_key = ? AND sent_at = ?")
      : this.db.prepare("UPDATE pending_receipts SET attempts = attempts + 1 WHERE author_key = ? AND sent_at = ?");
    for (const t of sentAts) stmt.run(authorKey, t);
    if (!ok) {
      this.db.prepare("DELETE FROM pending_receipts WHERE attempts >= ?").run(MAX_RECEIPT_ATTEMPTS);
    }
  }

  /** Remembers a name seen on an envelope for senders that are not (yet) in the contact cache. */
  rememberName(uuid: string | null, number: string | null, name: string | null): void {
    if (!name || (!uuid && !number)) return;
    this.db
      .prepare(
        `INSERT INTO contacts (key, uuid, number, name) VALUES (?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET name = COALESCE(name, excluded.name), number = COALESCE(number, excluded.number)`,
      )
      .run(authorKey(uuid, number), uuid, number, name);
  }

  replaceContacts(contacts: (ContactRow & { isContact: boolean })[]): void {
    this.tx(() => {
      const up = this.db.prepare(
        `INSERT INTO contacts (key, uuid, number, username, name, is_contact) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET uuid = excluded.uuid, number = excluded.number,
           username = excluded.username, name = COALESCE(excluded.name, name), is_contact = excluded.is_contact`,
      );
      for (const c of contacts) up.run(c.key, c.uuid, c.number, c.username, c.name, c.isContact ? 1 : 0);
    });
  }

  replaceGroups(groups: GroupRow[]): void {
    this.tx(() => {
      const up = this.db.prepare(
        `INSERT INTO groups (id, name, is_member, members) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, is_member = excluded.is_member, members = excluded.members`,
      );
      for (const g of groups) up.run(g.id, g.name, g.isMember ? 1 : 0, JSON.stringify(g.members));
    });
  }

  rememberGroupName(groupId: string, name: string | null): void {
    if (!name) return;
    this.db
      .prepare("INSERT INTO groups (id, name) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name")
      .run(groupId, name);
  }

  // ---- reads --------------------------------------------------------------------------------

  getConversation(id: string): ConversationKey | undefined {
    const row = this.db.prepare("SELECT * FROM conversations WHERE id = ?").get(id) as Row | undefined;
    if (!row) return undefined;
    return {
      id: row.id as string,
      type: row.type as ConversationType,
      peerUuid: row.peer_uuid as string | null,
      peerNumber: row.peer_number as string | null,
      groupId: row.group_id as string | null,
    };
  }

  listConversations(opts: { unreadOnly?: boolean; limit?: number }): Row[] {
    const self = this.selfUuid ?? "";
    return this.db
      .prepare(
        `SELECT * FROM (
           SELECT c.id, c.type, c.peer_uuid AS peerUuid, c.peer_number AS peerNumber, c.group_id AS groupId,
                  c.last_message_at AS lastMessageAt,
                  CASE WHEN c.peer_uuid = :self THEN 'Note to Self'
                       ELSE COALESCE(ct.name, g.name, c.fallback_name, ct.number, c.peer_number, ct.username, 'Unknown') END AS name,
                  COALESCE(ct.number, c.peer_number) AS number,
                  ct.username AS username,
                  (SELECT COUNT(*) FROM messages m
                    WHERE m.conversation_id = c.id AND m.outgoing = 0 AND m.read_at IS NULL AND m.deleted = 0) AS unread,
                  lm.body AS lastBody, lm.outgoing AS lastOutgoing, lm.attachments AS lastAttachments,
                  lm.sticker AS lastSticker, lm.deleted AS lastDeleted,
                  CASE WHEN lm.outgoing = 1 THEN 'You' ELSE COALESCE(la.name, la.number, lm.author_number) END AS lastAuthor
             FROM conversations c
             -- At most one contact per chat: several rows can share a number (keyed by UUID and by number).
             LEFT JOIN contacts ct ON ct.key = (
               SELECT key FROM contacts
                WHERE (c.peer_uuid IS NOT NULL AND key = c.peer_uuid)
                   OR (c.peer_uuid IS NULL AND c.peer_number IS NOT NULL AND number = c.peer_number)
                ORDER BY is_contact DESC, key = c.peer_uuid DESC
                LIMIT 1)
             LEFT JOIN groups g ON g.id = c.group_id
             LEFT JOIN messages lm ON lm.id = (SELECT id FROM messages WHERE conversation_id = c.id ORDER BY sent_at DESC LIMIT 1)
             LEFT JOIN contacts la ON la.key = lm.author_key
         ) WHERE lastMessageAt > 0 AND (:unreadOnly = 0 OR unread > 0)
         ORDER BY lastMessageAt DESC
         LIMIT :limit`,
      )
      .all({ self, unreadOnly: opts.unreadOnly ? 1 : 0, limit: opts.limit ?? 200 }) as Row[];
  }

  listMessages(conversationId: string, opts: { before?: number; limit?: number }): Row[] {
    const rows = this.db
      .prepare(
        `${MESSAGE_SELECT}
          WHERE m.conversation_id = ? AND m.sent_at < ?
          ORDER BY m.sent_at DESC
          LIMIT ?`,
      )
      .all(conversationId, opts.before ?? Number.MAX_SAFE_INTEGER, opts.limit ?? 50) as Row[];
    return this.hydrateMessages(rows);
  }

  /**
   * The newest `limit` unread incoming messages across all conversations, returned oldest first, with their
   * conversation id. Beyond the limit, the oldest ones are left out rather than the newest.
   */
  listUnreadMessages(limit = 500): Row[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM (
           ${MESSAGE_SELECT}
            WHERE m.outgoing = 0 AND m.read_at IS NULL AND m.deleted = 0
            ORDER BY m.sent_at DESC
            LIMIT ?
         ) ORDER BY sentAt ASC`,
      )
      .all(limit) as Row[];
    return this.hydrateMessages(rows);
  }

  /** Adds reactions and parses the JSON columns of message rows. */
  private hydrateMessages(rows: Row[]): Row[] {
    if (rows.length === 0) return rows;
    const reactions = this.db
      .prepare(
        `SELECT r.message_id AS messageId, r.emoji,
                CASE WHEN r.author_key = :self OR r.author_key = :selfNumber THEN 'You' ELSE COALESCE(c.name, c.number, r.author_key) END AS author
           FROM reactions r LEFT JOIN contacts c ON c.key = r.author_key
          WHERE r.message_id IN (SELECT value FROM json_each(:ids))
          ORDER BY r.at`,
      )
      .all({
        self: this.selfUuid ?? "",
        selfNumber: this.selfNumber,
        ids: JSON.stringify(rows.map((r) => r.id)),
      }) as Row[];
    const byMessage = new Map<number, { emoji: string; author: string }[]>();
    for (const r of reactions) {
      const list = byMessage.get(r.messageId as number) ?? [];
      list.push({ emoji: r.emoji as string, author: r.author as string });
      byMessage.set(r.messageId as number, list);
    }
    return rows.map((r) => ({
      ...r,
      outgoing: r.outgoing === 1,
      sticker: r.sticker === 1,
      deleted: r.deleted === 1,
      quote: r.quote ? JSON.parse(r.quote as string) : null,
      attachments: r.attachments ? JSON.parse(r.attachments as string) : [],
      reactions: byMessage.get(r.id as number) ?? [],
    })) as unknown as Row[];
  }

  /** Contacts and groups for pickers, with their conversation id. */
  listRecipients(): Row[] {
    const self = this.selfUuid ?? "";
    const contacts = this.db
      .prepare(
        `SELECT 'direct' AS type, CASE WHEN uuid IS NOT NULL THEN 'u:' || uuid ELSE 'n:' || number END AS id,
                uuid, number, username,
                CASE WHEN uuid = :self THEN 'Note to Self' ELSE COALESCE(name, number, username) END AS name,
                is_contact AS isContact,
                (SELECT last_message_at FROM conversations c
                  WHERE c.id = (CASE WHEN contacts.uuid IS NOT NULL THEN 'u:' || contacts.uuid ELSE 'n:' || contacts.number END)) AS lastMessageAt
           FROM contacts
          WHERE (is_contact = 1 OR uuid = :self OR EXISTS (
                  SELECT 1 FROM conversations c WHERE c.peer_uuid = contacts.uuid OR c.peer_number = contacts.number))
            AND COALESCE(name, number, username) IS NOT NULL`,
      )
      .all({ self }) as Row[];
    const groups = this.db
      .prepare(
        `SELECT 'group' AS type, 'g:' || id AS id, id AS groupId, COALESCE(name, 'Unnamed group') AS name,
                (SELECT last_message_at FROM conversations c WHERE c.id = 'g:' || groups.id) AS lastMessageAt
           FROM groups WHERE is_member = 1`,
      )
      .all() as Row[];
    return [...contacts, ...groups].sort(
      (a, b) =>
        Number(b.lastMessageAt ?? 0) - Number(a.lastMessageAt ?? 0) || String(a.name).localeCompare(String(b.name)),
    );
  }

  unreadTotal(): number {
    const row = this.db
      .prepare("SELECT COUNT(*) AS n FROM messages WHERE outgoing = 0 AND read_at IS NULL AND deleted = 0")
      .get() as { n: number };
    return row.n;
  }
}
