/**
 * Reads recent Apple Mail messages from Mail's own storage instead of scripting Mail
 *
 * Mail keeps an SQLite index of every message (`~/Library/Mail/V*\/MailData/Envelope Index`) and
 * stores each message as an `.emlx` file. Querying the index takes milliseconds, while asking Mail
 * through AppleScript takes seconds per message in a large mailbox and only reached one account.
 * Reading both needs Full Disk Access, which the iMessage source needs already.
 */

import { execFile } from "child_process";
import { existsSync, readdirSync } from "fs";
import { readdir, readFile, stat } from "fs/promises";
import { homedir } from "os";
import { join } from "path";
import { promisify } from "util";
import PostalMime from "postal-mime";

const execFileAsync = promisify(execFile);

// Most recent inbox messages to look at in one poll
const QUERY_LIMIT = 50;
// Larger message files hold attachments, not short verification mails
const MAX_MESSAGE_BYTES = 5 * 1024 * 1024;
// How long to wait for Mail to write a message file before using only the subject
const FILE_WAIT_SECONDS = 30;

export interface IndexedMail {
  id: number;
  /** Seconds since the epoch */
  received: number;
  mailbox: string;
  subject: string;
  sender: string;
}

export interface ParsedMail {
  id: string;
  subject: string;
  sender: string;
  date: Date;
  html: string | null;
  text: string | null;
}

/**
 * Finds Mail's data folder, `~/Library/Mail/V<n>`, preferring the newest version that has an index
 */
export function findMailDirectory(home = homedir()): string | undefined {
  const mailRoot = join(home, "Library", "Mail");
  let versions: number[];
  try {
    versions = readdirSync(mailRoot)
      .map((name) => /^V(\d+)$/.exec(name)?.[1])
      .filter((version): version is string => version !== undefined)
      .map(Number)
      .sort((a, b) => b - a);
  } catch {
    return undefined;
  }
  return versions
    .map((version) => join(mailRoot, `V${version}`))
    .find((directory) => existsSync(envelopeIndexPath(directory)));
}

export function envelopeIndexPath(mailDirectory: string): string {
  return join(mailDirectory, "MailData", "Envelope Index");
}

/**
 * Builds the query for inbox messages received at or after the cutoff, newest first
 * A message counts as inbox mail when it is stored in an inbox, or when a label puts it there (Gmail)
 * Messages in `excludeIds` are left out in the query, so known messages don't use up the limit
 * Only numbers are interpolated
 */
export function buildRecentInboxQuery(
  cutoffSeconds: number,
  limit = QUERY_LIMIT,
  excludeIds: readonly number[] = [],
  unreadOnly = false
): string {
  const cutoff = Math.floor(cutoffSeconds);
  const rows = Math.floor(limit);
  if (!Number.isFinite(cutoff) || !Number.isFinite(rows)) throw new Error("Invalid query bounds");
  const excluded = excludeIds.filter((id) => Number.isSafeInteger(id));

  return `
    select
      m.ROWID as id,
      m.date_received as received,
      mb.url as mailbox,
      ifnull(s.subject, '') as subject,
      case
        when ifnull(a.comment, '') = '' then ifnull(a.address, '')
        else a.comment || ' <' || ifnull(a.address, '') || '>'
      end as sender
    from messages m
      join mailboxes mb on mb.ROWID = m.mailbox
      left join subjects s on s.ROWID = m.subject
      left join addresses a on a.ROWID = m.sender
    where m.date_received >= ${cutoff}
      and m.deleted = 0
      and (
        lower(mb.url) like '%/inbox'
        -- Gmail keeps inbox mail under All Mail and marks inbox membership with a label
        or exists (
          select 1 from labels l join mailboxes lb on lb.ROWID = l.mailbox_id
          where l.message_id = m.ROWID and lower(lb.url) like '%/inbox'
        )
      )${unreadOnly ? " and m.read = 0" : ""}${
    excluded.length > 0
      ? `
      and m.ROWID not in (${excluded.join(", ")})`
      : ""
  }
    order by m.date_received desc
    limit ${rows}
  `;
}

/**
 * Runs a read-only query on the index
 * Waits up to a second while Mail holds a write lock, instead of copying the large database
 */
export async function queryIndex<T>(mailDirectory: string, query: string): Promise<T[]> {
  const { stdout } = await execFileAsync(
    "sqlite3",
    ["-readonly", "-json", "-cmd", ".timeout 1000", envelopeIndexPath(mailDirectory), query],
    { timeout: 5000, maxBuffer: 10 * 1024 * 1024 }
  );
  const output = stdout.trim();
  return output ? (JSON.parse(output) as T[]) : [];
}

/**
 * Maps a mailbox URL from the index, such as `imap://<account id>/INBOX`, to its folder on disk
 */
export function mailboxDirectory(mailDirectory: string, mailboxUrl: string): string | undefined {
  const match = /^[a-z]+:\/\/([^/]+)\/(.+)$/i.exec(mailboxUrl);
  if (!match) return undefined;

  const [, account, path] = match;
  const segments = path.split("/").map(decodeSegment);
  if (
    [account, ...segments].some((segment) => !segment || segment === "." || segment === ".." || segment.includes("/"))
  )
    return undefined;

  return join(mailDirectory, account, ...segments.map((segment) => `${segment}.mbox`));
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * Mail spreads message files over folders named after the digits of `id / 1000`, last digit first:
 * message 162111 lives in `Data/2/6/1/Messages`, message 999 in `Data/Messages`
 */
export function messagesSubdirectory(id: number): string {
  const thousands = Math.floor(id / 1000);
  const digits = thousands > 0 ? String(thousands).split("").reverse() : [];
  return join("Data", ...digits, "Messages");
}

const storeDirectoryCache = new Map<string, string[]>();

/**
 * Finds the `.emlx` file of a message; Mail writes `<id>.partial.emlx` when attachments stay on the server
 * The list of store folders is cached and read again at most once per mailbox and poll
 *
 * @param refreshed - Mailbox folders whose store list was already read again in this poll
 */
export async function findMessageFile(
  mailboxDir: string,
  id: number,
  refreshed: Set<string> = new Set()
): Promise<string | undefined> {
  const find = (stores: string[]) =>
    stores
      .flatMap((store) =>
        [`${id}.emlx`, `${id}.partial.emlx`].map((name) => join(store, messagesSubdirectory(id), name))
      )
      .find((file) => existsSync(file));

  const cached = storeDirectoryCache.get(mailboxDir);
  const found = cached && find(cached);
  if (found || refreshed.has(mailboxDir)) return found;

  refreshed.add(mailboxDir);
  const stores = await readStoreDirectories(mailboxDir);
  storeDirectoryCache.set(mailboxDir, stores);
  return find(stores);
}

async function readStoreDirectories(mailboxDir: string): Promise<string[]> {
  try {
    const entries = await readdir(mailboxDir, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory() && !entry.name.endsWith(".mbox"))
      .map((entry) => join(mailboxDir, entry.name))
      .filter((directory) => existsSync(join(directory, "Data")));
  } catch {
    return [];
  }
}

/**
 * Returns the RFC 822 message inside an `.emlx` file
 * The file starts with the message length on its own line, and ends with a property list
 */
export function messageFromEmlx(data: Buffer): Buffer {
  const newline = data.indexOf(0x0a);
  if (newline === -1) return data;

  const length = Number(data.subarray(0, newline).toString("ascii").trim());
  const start = newline + 1;
  if (!Number.isInteger(length) || length <= 0) return data.subarray(start);
  return data.subarray(start, Math.min(start + length, data.length));
}

/**
 * Reads and parses a message file
 * Returns only the subject when the file is too large or can't be parsed, so a code in the subject still shows
 */
export async function parseMessageFile(file: string, mail: IndexedMail): Promise<ParsedMail> {
  try {
    const { size } = await stat(file);
    if (size > MAX_MESSAGE_BYTES) return subjectOnly(mail);

    const email = await PostalMime.parse(messageFromEmlx(await readFile(file)));
    return {
      ...subjectOnly(mail),
      subject: mail.subject || email.subject || "",
      html: email.html ?? null,
      text: email.text ?? null,
    };
  } catch (error) {
    console.error("Failed to read an Apple Mail message file:", error instanceof Error ? error.message : error);
    return subjectOnly(mail);
  }
}

function subjectOnly(mail: IndexedMail): ParsedMail {
  return {
    id: String(mail.id),
    subject: mail.subject,
    sender: mail.sender,
    date: new Date(mail.received * 1000),
    html: null,
    text: null,
  };
}

/**
 * Whether an index query failed for a reason that passes, such as Mail holding a write lock
 */
export function isTransientIndexError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const { killed, signal } = error as Error & { killed?: boolean; signal?: string };
  return (
    killed === true || signal === "SIGTERM" || /database is locked|database table is locked|busy/i.test(error.message)
  );
}

// The Mail folder once the index has answered the real query, or null once it can't be used
let indexDirectory: string | null | undefined;

/**
 * Resolves to Mail's data folder when its index can be read, or undefined to use AppleScript instead
 * Throws on a passing error, such as a lock, so the caller can skip one poll and try again
 */
export async function appleMailIndexDirectory(): Promise<string | undefined> {
  if (indexDirectory !== undefined) return indexDirectory ?? undefined;

  const directory = findMailDirectory();
  if (!directory) {
    indexDirectory = null;
    return undefined;
  }

  try {
    // Run the real query, so a schema it doesn't fit falls back to AppleScript right away
    await queryIndex(directory, buildRecentInboxQuery(Date.now() / 1000, 1));
    indexDirectory = directory;
    return directory;
  } catch (error) {
    if (isTransientIndexError(error)) throw error;
    indexDirectory = null;
    return undefined;
  }
}

// When each message without a file was first seen, in milliseconds since the epoch
const firstSeenWithoutFile = new Map<number, number>();

/**
 * Reads inbox messages received at or after the cutoff that are not known yet, newest first
 * A message whose file Mail hasn't written yet is left out for up to `FILE_WAIT_SECONDS` after it was
 * first seen, so a later poll reads its body; after that only its subject is returned, so it isn't
 * looked for again on every poll. The wait counts from the first sighting, not from the received date,
 * because Mail can index mail that arrived minutes ago (after sleep) before it downloads the file
 */
export async function readRecentInboxMail(
  mailDirectory: string,
  cutoff: Date,
  knownIds: ReadonlySet<string>,
  { now = Date.now(), unreadOnly = false }: { now?: number; unreadOnly?: boolean } = {}
): Promise<ParsedMail[]> {
  const knownNumericIds = [...knownIds].map(Number).filter((id) => Number.isSafeInteger(id));
  const rows = await queryIndex<IndexedMail>(
    mailDirectory,
    buildRecentInboxQuery(cutoff.getTime() / 1000, QUERY_LIMIT, knownNumericIds, unreadOnly)
  );
  const refreshed = new Set<string>();
  const parsed: ParsedMail[] = [];

  for (const row of rows) {
    if (knownIds.has(String(row.id))) continue;

    const directory = mailboxDirectory(mailDirectory, row.mailbox);
    const file = directory && (await findMessageFile(directory, row.id, refreshed));
    if (file) {
      firstSeenWithoutFile.delete(row.id);
      parsed.push(await parseMessageFile(file, row));
      continue;
    }

    const firstSeen = firstSeenWithoutFile.get(row.id) ?? now;
    firstSeenWithoutFile.set(row.id, firstSeen);
    if (now - firstSeen > FILE_WAIT_SECONDS * 1000) {
      firstSeenWithoutFile.delete(row.id);
      parsed.push(subjectOnly(row));
    }
  }

  return parsed;
}
