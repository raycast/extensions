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
 * Only numbers are interpolated
 */
export function buildRecentInboxQuery(cutoffSeconds: number, limit = QUERY_LIMIT): string {
  const cutoff = Math.floor(cutoffSeconds);
  const rows = Math.floor(limit);
  if (!Number.isFinite(cutoff) || !Number.isFinite(rows)) throw new Error("Invalid query bounds");

  return `
    select
      m.ROWID as id,
      m.date_received as received,
      mb.url as mailbox,
      ifnull(s.subject, '') as subject,
      case
        when ifnull(a.comment, '') = '' then ifnull(a.address, '')
        else a.comment || ' <' || a.address || '>'
      end as sender
    from messages m
      join mailboxes mb on mb.ROWID = m.mailbox
      left join subjects s on s.ROWID = m.subject
      left join addresses a on a.ROWID = m.sender
    where m.date_received >= ${cutoff}
      and m.deleted = 0
      and lower(mb.url) like '%/inbox'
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
 */
export async function findMessageFile(mailboxDir: string, id: number): Promise<string | undefined> {
  for (const refresh of [false, true]) {
    for (const store of await storeDirectories(mailboxDir, refresh)) {
      for (const name of [`${id}.emlx`, `${id}.partial.emlx`]) {
        const file = join(store, messagesSubdirectory(id), name);
        if (existsSync(file)) return file;
      }
    }
  }
  return undefined;
}

async function storeDirectories(mailboxDir: string, refresh: boolean): Promise<string[]> {
  const cached = storeDirectoryCache.get(mailboxDir);
  if (cached && !refresh) return cached;

  let stores: string[] = [];
  try {
    const entries = await readdir(mailboxDir, { withFileTypes: true });
    stores = entries
      .filter((entry) => entry.isDirectory() && !entry.name.endsWith(".mbox"))
      .map((entry) => join(mailboxDir, entry.name))
      .filter((directory) => existsSync(join(directory, "Data")));
  } catch {
    stores = [];
  }
  storeDirectoryCache.set(mailboxDir, stores);
  return stores;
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

export async function parseMessageFile(file: string, mail: IndexedMail): Promise<ParsedMail | undefined> {
  const { size } = await stat(file);
  if (size > MAX_MESSAGE_BYTES) return undefined;

  const email = await PostalMime.parse(messageFromEmlx(await readFile(file)));
  return {
    id: String(mail.id),
    subject: mail.subject || email.subject || "",
    sender: mail.sender,
    date: new Date(mail.received * 1000),
    html: email.html ?? null,
    text: email.text ?? null,
  };
}

// Messages that are too large or could not be parsed, so they are not read again on every poll
const unreadableIds = new Set<number>();

let availability: Promise<string | undefined> | undefined;

/**
 * Resolves to Mail's data folder when its index can be read, once per command run
 */
export function appleMailIndexDirectory(): Promise<string | undefined> {
  availability ??= (async () => {
    const directory = findMailDirectory();
    if (!directory) return undefined;
    try {
      await queryIndex(directory, "select ROWID from mailboxes limit 1");
      return directory;
    } catch {
      return undefined;
    }
  })();
  return availability;
}

/**
 * Reads inbox messages received at or after the cutoff that are not known yet, newest first
 * A message whose file Mail hasn't written yet is left out, so the next poll picks it up
 */
export async function readRecentInboxMail(
  mailDirectory: string,
  cutoff: Date,
  knownIds: ReadonlySet<string>
): Promise<ParsedMail[]> {
  const rows = await queryIndex<IndexedMail>(mailDirectory, buildRecentInboxQuery(cutoff.getTime() / 1000));
  const parsed: ParsedMail[] = [];

  for (const row of rows) {
    if (knownIds.has(String(row.id)) || unreadableIds.has(row.id)) continue;

    const directory = mailboxDirectory(mailDirectory, row.mailbox);
    const file = directory && (await findMessageFile(directory, row.id));
    if (!file) continue;

    try {
      const mail = await parseMessageFile(file, row);
      if (mail) parsed.push(mail);
      else unreadableIds.add(row.id);
    } catch (error) {
      unreadableIds.add(row.id);
      console.error("Failed to read an Apple Mail message:", error);
    }
  }

  return parsed;
}
