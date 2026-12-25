import { environment, getPreferenceValues } from "@raycast/api";
import { existsSync, mkdirSync, promises as fs } from "node:fs";
import { DatabaseSync, SQLInputValue } from "node:sqlite";
import { homedir } from "node:os";
import path from "node:path";
import { Headers, parseHeaders, readHeaders } from "./headers";
import { normalize, parseQuery, TextField } from "./query";

/** A message in the index. `id` is MailMate's own number (the file name); `mailbox` is the IMAP path. */
export type Message = Headers & { path: string; id: string; account: string; mailbox: string; mtimeMs: number };
/** All mail, one account, one mailbox of one account, or the inboxes (of one account). */
export type Scope = { account?: string; mailbox?: string; inboxes?: boolean };
export type SortOrder = "newest" | "oldest" | "sender" | "subject";
export const SORT_ORDERS: SortOrder[] = ["newest", "oldest", "sender", "subject"];
type Progress = (done: number, total: number) => void;

export const isInbox = (mailbox: string) => mailbox.toUpperCase() === "INBOX";

/** The account address from a folder name such as `name%40example.com@imap.example.com`. */
export function accountFromFolderName(name: string): string {
  const user = name.slice(0, Math.max(0, name.lastIndexOf("@")) || name.length);
  try {
    return decodeURIComponent(user);
  } catch {
    return user;
  }
}

/** The folder with one folder per IMAP account: the preference, else MailMate's current or old folder. */
export function resolveMessagesFolder(preference?: string, home = homedir(), exists = existsSync): string | undefined {
  const chosen = preference?.trim().replace(/^~\//, `${home}/`);
  if (chosen) return [path.join(chosen, "IMAP"), chosen].find((p) => !p.endsWith("IMAP/IMAP") && exists(p));
  const base = path.join(home, "Library", "Application Support", "MailMate");
  return ["Messages", "Messages.noindex"].map((m) => path.join(base, m, "IMAP")).find((p) => exists(p));
}

/** The subject without up to two "Re:", "Fwd:" and similar prefixes, so that a thread sorts together. */
const BARE_SUBJECT = [0, 1].reduce(
  (e) => `(CASE WHEN lower(substr(${e},1,3)) IN ('re:','fw:','aw:','wg:','rv:','tr:') THEN trim(substr(${e},4))
    WHEN lower(substr(${e},1,4)) = 'fwd:' THEN trim(substr(${e},5)) ELSE ${e} END)`,
  "trim(subject)",
);
const ORDER_BY: Record<SortOrder, string> = {
  newest: "coalesce(date, m.mtime) DESC",
  oldest: "coalesce(date, m.mtime) ASC",
  sender: "lower(coalesce(nullif(trim(from_name), ''), from_address)), coalesce(date, m.mtime) DESC",
  subject: `lower(${BARE_SUBJECT}), coalesce(date, m.mtime) DESC`,
};
const VERSION = 5;
/** The normalized columns that search reads, by keyword. */
const COLUMNS: Record<TextField, string[]> = {
  any: ["n_subject", "n_from", "n_to", "n_cc", "n_mailbox"],
  from: ["n_from"],
  to: ["n_to"],
  cc: ["n_cc"],
  subject: ["n_subject"],
};
const SEARCHED = COLUMNS.any.join(", ");
const SORT_INDEXES = `
CREATE INDEX IF NOT EXISTS messages_sender ON messages(${ORDER_BY.sender.replace("m.mtime", "mtime")});
CREATE INDEX IF NOT EXISTS messages_subject ON messages(${ORDER_BY.subject.replace("m.mtime", "mtime")});`;
// A folder's time is -1 until all its files are read, so that an update that stops reads it again. While `bulk` is in
// meta, the triggers do not update the search index and the sort indexes are dropped; all are made again at the end,
// which is 4 times faster.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS folders(path TEXT PRIMARY KEY, account TEXT, mailbox TEXT, mtime REAL);
CREATE TABLE IF NOT EXISTS messages(rowid INTEGER PRIMARY KEY, path TEXT UNIQUE, folder TEXT, mtime REAL, size INTEGER,
  date REAL, message_id TEXT, from_name TEXT, from_address TEXT, recipients TEXT, cc TEXT,
  subject TEXT, attachment INTEGER, n_subject TEXT, n_from TEXT, n_to TEXT, n_cc TEXT, n_mailbox TEXT);
CREATE INDEX IF NOT EXISTS messages_time ON messages(coalesce(date, mtime));
CREATE INDEX IF NOT EXISTS messages_folder ON messages(folder);
${SORT_INDEXES}
CREATE VIRTUAL TABLE IF NOT EXISTS fts USING fts5(${SEARCHED}, content='messages', content_rowid='rowid', tokenize='trigram');
CREATE TRIGGER IF NOT EXISTS messages_ai AFTER INSERT ON messages WHEN NOT EXISTS (SELECT 1 FROM meta WHERE key = 'bulk') BEGIN
  INSERT INTO fts(rowid, ${SEARCHED}) VALUES (new.rowid, ${SEARCHED.replace(/n_/g, "new.n_")}); END;
CREATE TRIGGER IF NOT EXISTS messages_ad AFTER DELETE ON messages WHEN NOT EXISTS (SELECT 1 FROM meta WHERE key = 'bulk') BEGIN
  INSERT INTO fts(fts, rowid, ${SEARCHED}) VALUES ('delete', old.rowid, ${SEARCHED.replace(/n_/g, "old.n_")}); END;`;

/** Opens (and creates) the index for `root`. An index for another folder or version is emptied. */
export function openIndex(file: string, root: string): DatabaseSync {
  mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  // With recursive triggers, INSERT OR REPLACE runs the delete trigger, which keeps the search index right.
  db.exec(
    "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=10000; PRAGMA recursive_triggers=ON;",
  );
  if (db.prepare("PRAGMA user_version").get()?.user_version !== VERSION) {
    db.exec(
      "DROP TABLE IF EXISTS messages; DROP TABLE IF EXISTS fts; DROP TABLE IF EXISTS folders; DROP TABLE IF EXISTS meta;",
    );
  }
  db.exec(`${SCHEMA} PRAGMA user_version=${VERSION};`);
  if (db.prepare("SELECT value FROM meta WHERE key = 'root'").get()?.value !== root) {
    db.exec("DELETE FROM messages; DELETE FROM folders;");
    db.prepare("INSERT OR REPLACE INTO meta VALUES ('root', ?)").run(root);
  }
  return db;
}

/** The entries of `dir`, or `undefined` when it cannot be read: a folder that cannot be read is not an empty folder. */
const readDir = (dir: string) => fs.readdir(dir, { withFileTypes: true }).catch(() => undefined);
const statOf = (p: string) => fs.stat(p).catch(() => undefined);
type Folder = { path: string; account: string; mailbox: string; mtime: number };

/**
 * Every `<account>/<Mailbox>.mailbox[/<Sub>.mailbox…]/Messages` folder under `root`, with its time, and the folders
 * that could not be read.
 */
async function listFolders(root: string): Promise<{ folders: Folder[]; unread: string[] }> {
  const folders: Folder[] = [];
  const unread: string[] = [];
  const walk = async (dir: string, account: string, chain: string[]): Promise<void> => {
    const entries = await readDir(dir);
    if (!entries) unread.push(dir);
    for (const entry of entries ?? []) {
      const child = path.join(dir, entry.name);
      const stat = entry.name === "Messages" && (await statOf(child));
      if (stat) folders.push({ path: child, account, mailbox: chain.join("/"), mtime: stat.mtimeMs });
      else if (entry.name.endsWith(".mailbox")) await walk(child, account, [...chain, entry.name.slice(0, -8)]);
    }
  };
  const accounts = await readDir(root);
  if (!accounts) unread.push(root);
  for (const e of accounts ?? []) await walk(path.join(root, e.name), accountFromFolderName(e.name), []);
  return { folders, unread };
}

/**
 * Brings the index up to date. Folders whose time has not changed are skipped: MailMate adds and removes whole files,
 * which changes the folder's time. `full` checks every file, for files changed in place. The inboxes and the newest
 * messages are read first, so that a first update shows mail early; `onProgress` runs after every 500 files.
 */
export async function updateIndex(
  db: DatabaseSync,
  root: string,
  { full = false, onProgress, bulkAbove = 2000 }: { full?: boolean; onProgress?: Progress; bulkAbove?: number } = {},
) {
  const known = new Map(
    db
      .prepare("SELECT path, mtime FROM folders")
      .all()
      .map((f) => [f.path, f.mtime]),
  );
  const { folders, unread } = await listFolders(root);
  const present = new Set(folders.map((f) => f.path));
  // Rows of a folder under a folder that could not be read stay, until a later update can read it.
  const kept = (p: string) => unread.some((dir) => p.startsWith(dir + path.sep));
  let [done, added, removed, reported] = [0, 0, 0, 0];
  const remove = (sql: string, value: string) => (removed += Number(db.prepare(sql).run(value).changes));
  for (const p of known.keys()) {
    if (present.has(p as string) || kept(p as string)) continue;
    remove("DELETE FROM messages WHERE folder = ?", p as string);
    db.prepare("DELETE FROM folders WHERE path = ?").run(p);
  }
  const listed = await Promise.all(
    folders
      .filter((f) => full || known.get(f.path) !== f.mtime)
      .map(async (f) => ({ ...f, entries: await readDir(f.path) })),
  );
  // A Messages folder that cannot be read is left as it is, and read again by the next update.
  const changed = listed
    .flatMap(({ entries, ...f }) =>
      entries ? [{ ...f, names: entries.map((e) => e.name).filter((n) => n.endsWith(".eml")) }] : [],
    )
    .sort((a, b) => Number(isInbox(b.mailbox)) - Number(isInbox(a.mailbox)) || b.mtime - a.mtime);
  const total = changed.reduce((n, f) => n + f.names.length, 0);
  const bulk = total > bulkAbove || isBulk(db);
  // `IF EXISTS`: an update that stopped during a bulk update left the indexes dropped and `bulk` set.
  if (bulk)
    db.exec(
      "DROP INDEX IF EXISTS messages_sender; DROP INDEX IF EXISTS messages_subject; INSERT OR REPLACE INTO meta VALUES ('bulk', 1)",
    );
  try {
    await readFolders();
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK");
    // Also after an error, so that the sort indexes and the text index are complete again.
    if (bulk) db.exec(`${SORT_INDEXES} INSERT INTO fts(fts) VALUES ('rebuild'); DELETE FROM meta WHERE key = 'bulk';`);
  }
  return { total: Number(db.prepare("SELECT count(*) AS n FROM messages").get()?.n), added, removed };

  async function readFolders() {
    const insert = db.prepare(`INSERT OR REPLACE INTO messages VALUES (NULL${", ?".repeat(17)})`);
    for (const folder of changed) {
      db.prepare("INSERT OR REPLACE INTO folders VALUES (?, ?, ?, -1)").run(
        folder.path,
        folder.account,
        folder.mailbox,
      );
      const old = new Map(
        db
          .prepare("SELECT path, mtime, size FROM messages WHERE folder = ?")
          .all(folder.path)
          .map((r) => [r.path, r]),
      );
      const files = folder.names.sort((a, b) => parseInt(b) - parseInt(a)).map((name) => path.join(folder.path, name));
      const current = new Set(files);
      for (const p of old.keys())
        if (!current.has(p as string)) remove("DELETE FROM messages WHERE path = ?", p as string);
      for (let start = 0; start < files.length; start += 200) {
        const batch = await Promise.all(
          files.slice(start, start + 200).map(async (file) => {
            const stat = await statOf(file);
            const row = old.get(file);
            if (!stat || (row?.mtime === stat.mtimeMs && row?.size === stat.size)) return undefined;
            // A file that cannot be read gets a row without headers; a rewrite changes its time and it is read again.
            return { file, stat, h: await readHeaders(file).catch(() => parseHeaders(Buffer.alloc(0))) };
          }),
        );
        db.exec("BEGIN");
        for (const { file, stat, h } of batch.filter((b) => b !== undefined)) {
          const [to, cc] = [h.to, h.cc].map((t) => (t.length > 1000 ? `${t.slice(0, 1000)}…` : t));
          const row = [file, folder.path, stat.mtimeMs, stat.size, h.date ?? null, h.messageId ?? null, h.fromName];
          const searched = [h.subject, `${h.fromName} ${h.fromAddress}`, to, cc, folder.mailbox].map(normalize);
          insert.run(...row, h.fromAddress, to, cc, h.subject, Number(h.attachment), ...searched);
          added++;
        }
        db.exec("COMMIT");
        done += batch.length;
        if (done - reported >= 500 || done === total) onProgress?.((reported = done), total);
        await new Promise((resolve) => setImmediate(resolve));
      }
      db.prepare("UPDATE folders SET mtime = ? WHERE path = ?").run(folder.mtime, folder.path);
    }
  }
}

const FROM = "FROM messages m JOIN folders f ON f.path = m.folder";

const isBulk = (db: DatabaseSync) => db.prepare("SELECT 1 FROM meta WHERE key = 'bulk'").get() !== undefined;

/**
 * WHERE text and values for the scope and the terms of `text` (see `parseQuery`). Text of 3+ characters uses the trigram
 * index; shorter text, and all text during a bulk update, a LIKE. `in:` and `account:` become a list of folders.
 */
function where(db: DatabaseSync, text: string, scope: Scope): [string, SQLInputValue[]] {
  const parts: string[] = [];
  const values: SQLInputValue[] = [];
  const add = (sql: string, ...value: SQLInputValue[]) => parts.push(sql) && values.push(...value);
  if (scope.account) add("f.account = ? COLLATE NOCASE", scope.account);
  if (scope.mailbox !== undefined) add("f.mailbox = ?", scope.mailbox);
  if (scope.inboxes) add("f.mailbox = 'INBOX' COLLATE NOCASE");
  const bulk = isBulk(db);
  let folders: { path: string; account: string; mailbox: string }[] | undefined;
  for (const term of parseQuery(text)) {
    const not = term.negate ? "NOT " : "";
    if (term.field === "has") add(`m.attachment = ${term.negate ? 0 : 1}`);
    else if ("time" in term) {
      add(`${not}(coalesce(date, m.mtime) ${term.field === "after" ? ">=" : "<"} ?)`, term.time);
    } else if (term.field === "in" || term.field === "account") {
      folders ??= db.prepare("SELECT path, account, mailbox FROM folders").all() as typeof folders & object;
      const { field, value } = term;
      const matches = (f: { account: string; mailbox: string }) =>
        field === "account"
          ? normalize(f.account).includes(value)
          : [normalize(f.mailbox), ...normalize(f.mailbox).split("/")].some((part) => part.startsWith(value));
      const paths = folders.filter(matches).map((f) => f.path);
      add(`m.folder ${not}IN (${paths.map(() => "?").join(", ")})`, ...paths);
    } else if (term.value.length >= 3 && !bulk) {
      const match = `${term.field === "any" ? "" : `{${COLUMNS[term.field][0]}} : `}"${term.value.replace(/"/g, '""')}"`;
      add(`m.rowid ${not}IN (SELECT rowid FROM fts WHERE fts MATCH ?)`, match);
    } else {
      const columns = COLUMNS[term.field];
      const like = `%${term.value.replace(/[\\%_]/g, "\\$&")}%`;
      add(`${not}(${columns.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(" OR ")})`, ...columns.map(() => like));
    }
  }
  return [parts.length > 0 ? `WHERE ${parts.join(" AND ")}` : "", values];
}

/** Messages in the scope that match every term of `text`, in the sort order, at most `limit`. */
export function searchMessages(
  db: DatabaseSync,
  text: string,
  scope: Scope = {},
  limit = 200,
  sort: SortOrder = "newest",
) {
  const [clause, values] = where(db, text, scope);
  const columns = `m.path, f.account, f.mailbox, m.mtime, date, message_id, from_name, from_address, recipients, cc, subject,
    attachment`;
  const sql = `SELECT ${columns} ${FROM} ${clause} ORDER BY ${ORDER_BY[sort] ?? ORDER_BY.newest} LIMIT ${Math.max(1, limit | 0)}`;
  return db
    .prepare(sql)
    .all(...values)
    .map((r): Message => ({
      path: String(r.path),
      id: path.basename(String(r.path), ".eml"),
      account: String(r.account),
      mailbox: String(r.mailbox),
      mtimeMs: Number(r.mtime),
      date: r.date === null ? undefined : Number(r.date),
      messageId: r.message_id === null ? undefined : String(r.message_id),
      fromName: String(r.from_name),
      fromAddress: String(r.from_address),
      to: String(r.recipients),
      cc: String(r.cc),
      subject: String(r.subject),
      attachment: r.attachment === 1,
    }));
}

/** How many messages `searchMessages` would find without a limit. */
export function countMessages(db: DatabaseSync, text: string, scope: Scope = {}): number {
  const [clause, values] = where(db, text, scope);
  return Number(db.prepare(`SELECT count(*) AS n ${FROM} ${clause}`).get(...values)?.n);
}

/** Every account and mailbox that has messages. */
export const listMailboxes = (db: DatabaseSync) =>
  db.prepare("SELECT DISTINCT account, mailbox FROM folders WHERE path IN (SELECT folder FROM messages)").all() as {
    account: string;
    mailbox: string;
  }[];

export class MessagesFolderNotFoundError extends Error {}
let shared: { db: DatabaseSync; root: string } | undefined;
let running: Promise<Awaited<ReturnType<typeof updateIndex>>> | undefined;

/** The index of the folder in the preferences, opened once per process. */
export function mailIndex(): { db: DatabaseSync; root: string } {
  const { messagesFolder } = getPreferenceValues<Preferences>();
  const root = resolveMessagesFolder(messagesFolder);
  if (!root) {
    const where = messagesFolder
      ? `The folder "${messagesFolder}" does not exist.`
      : "MailMate's messages folder was not found.";
    throw new MessagesFolderNotFoundError(
      `${where} Open MailMate once, or set the folder in the extension preferences.`,
    );
  }
  if (shared?.root !== root) {
    shared?.db.close();
    // Older versions kept the index in other files.
    for (const old of ["mail-index-v1.json", "mail-index.sqlite", "mail-index.sqlite-wal", "mail-index.sqlite-shm"]) {
      fs.rm(path.join(environment.supportPath, old), { force: true }).catch(() => undefined);
    }
    shared = { db: openIndex(path.join(environment.supportPath, "index-v3.sqlite"), root), root };
  }
  return shared;
}

/** Updates the index; a call while an update runs joins it. */
export function refreshIndex(options: { full?: boolean; onProgress?: Progress } = {}) {
  const { db, root } = mailIndex();
  running ??= updateIndex(db, root, options).finally(() => (running = undefined));
  return running;
}
