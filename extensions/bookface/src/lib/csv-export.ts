import { getErrorMessage } from "@chrismessina/raycast-kit/errors";
import { logger } from "@chrismessina/raycast-logger";
import { guardCsvFormulas } from "./csv";
import { CSV_PAGE_SIZE, runTypedCsvPage, type CsvSpec } from "./typed-search";
import type { Me } from "./types";
import { cliState, runYc, sameCliState, sleep, type CliState } from "./yc";

const log = logger.child("[csv-export]");

// Rows per exported file. A multiple of CSV_PAGE_SIZE, so each file is built
// from whole pages and a row is never split: quoted CSV fields can contain
// newlines, so cutting a page's text at a line count is unsafe.
export const ROWS_PER_FILE = 1000;
const PAGES_PER_FILE = ROWS_PER_FILE / CSV_PAGE_SIZE;

// A 429 waits out the server's Retry-After, at most this long, this many times
// per page, before the export gives up.
const MAX_RATE_LIMIT_WAIT_SECONDS = 120;
const MAX_RATE_LIMIT_RETRIES = 3;

export type CsvChunk = {
  csv: string; // header + rows
  rows: number;
  index: number; // 1-based
  // The server's total as of this chunk. It can change mid-export, so it is
  // not a reliable final chunk count.
  total: number;
};

export type CsvExportHandlers = {
  // Rows fetched so far, and the total the server reported.
  onProgress: (fetched: number, total: number) => void;
  // Called before waiting out a 429.
  onRateLimited: (seconds: number) => void;
  // Called once per completed chunk of up to ROWS_PER_FILE rows. Return false to stop.
  onChunk: (chunk: CsvChunk) => Promise<boolean | void>;
};

export class CsvExportError extends Error {
  // Chunks already handed to onChunk before the failure.
  readonly chunksDone: number;
  constructor(message: string, chunksDone: number) {
    super(message);
    this.name = "CsvExportError";
    this.chunksDone = chunksDone;
  }
}

const LOGIN_CHANGED = "Your YC login or CLI changed during the export. Start it again.";

// One export reads every page as the user and CLI it started with: a login
// switch while a 429 is waited out would otherwise mix two accounts' rows into
// one file. The credentials file alone can't tell: yc rewrites it on every
// token refresh. So a change to it is checked against `yc me` (one call, only
// when the file changed), and the export continues if the user is the same.
// A different yc binary (`yc update`) always stops it.
type ExportIdentity = { state: CliState; userId: number | undefined };

async function currentUserId(): Promise<number | undefined> {
  const me = await runYc<Me>(["me", "--json"]);
  return me.ok ? me.data.id : undefined;
}

// undefined when the CLI state can't be read: the export then runs unchecked,
// as runYc does for sharing and retries.
async function startIdentity(): Promise<ExportIdentity | undefined> {
  const state = cliState();
  if (state === undefined) return undefined;
  return { state, userId: await currentUserId() };
}

async function assertSameIdentity(identity: ExportIdentity | undefined): Promise<void> {
  if (!identity) return;
  const now = cliState();
  if (sameCliState(now, identity.state)) return;
  if (now === undefined || now.binary !== identity.state.binary || identity.userId === undefined) {
    throw new Error(LOGIN_CHANGED);
  }
  if ((await currentUserId()) !== identity.userId) throw new Error(LOGIN_CHANGED);
  log.debug("Credentials refreshed during export; same user, continuing");
  identity.state = now;
}

async function fetchPage(
  spec: CsvSpec,
  query: string,
  page: number,
  handlers: CsvExportHandlers,
  identity: ExportIdentity | undefined,
) {
  for (let attempt = 0; ; attempt++) {
    await assertSameIdentity(identity);
    const result = await runTypedCsvPage(spec, query, page);
    await assertSameIdentity(identity);
    if (result.ok) return result.data;
    const wait = result.kind === "error" ? result.retryAfter : undefined;
    if (wait === undefined || attempt >= MAX_RATE_LIMIT_RETRIES) {
      throw new Error(result.message);
    }
    const seconds = Math.min(wait, MAX_RATE_LIMIT_WAIT_SECONDS);
    log.info("Rate limited during export; waiting", { page, seconds, attempt });
    handlers.onRateLimited(seconds);
    await sleep(seconds * 1000);
  }
}

// Split a page's CSV into its header line and its row text (ending in "\n").
function splitHeader(csv: string): { header: string; body: string } {
  const nl = csv.indexOf("\n");
  if (nl === -1) return { header: csv, body: "" };
  const body = csv.slice(nl + 1);
  return { header: csv.slice(0, nl), body: body && !body.endsWith("\n") ? body + "\n" : body };
}

// Page through `yc tools run <spec.tool>` for <query> and hand the rows to
// onChunk in chunks of up to ROWS_PER_FILE, each with its own header row.
// Returns the rows fetched and the server's total.
export async function exportTypedSearchCsv(
  query: string,
  spec: CsvSpec,
  handlers: CsvExportHandlers,
): Promise<{ rows: number; total: number; chunks: number }> {
  let total = 0;
  let fetched = 0;
  let header = "";
  let chunkBody = "";
  let chunkRows = 0;
  let chunkPages = 0;
  let chunks = 0;

  const flush = async (): Promise<boolean> => {
    if (chunkRows === 0) return true;
    chunks++;
    const keepGoing = await handlers.onChunk({
      csv: guardCsvFormulas(`${header}\n${chunkBody}`),
      rows: chunkRows,
      index: chunks,
      total,
    });
    chunkBody = "";
    chunkRows = 0;
    chunkPages = 0;
    return keepGoing !== false;
  };

  let identity: ExportIdentity | undefined;
  try {
    identity = await startIdentity();
  } catch (error) {
    throw new CsvExportError(getErrorMessage(error), 0);
  }

  for (let page = 0; ; page++) {
    let data;
    try {
      data = await fetchPage(spec, query, page, handlers, identity);
    } catch (error) {
      throw new CsvExportError(getErrorMessage(error), chunks);
    }
    // Track the latest total: matches can change while we page.
    total = data.total;
    if (page === 0 && data.count === 0) return { rows: 0, total, chunks: 0 };
    if (data.count === 0) break;

    const { header: h, body } = splitHeader(data.csv);
    header = header || h;
    chunkBody += body;
    chunkRows += data.count;
    chunkPages++;
    fetched += data.count;
    handlers.onProgress(fetched, total);

    // A short page is the server running out of rows. A full page whose rows
    // reach the latest total ends it too, saving one empty request.
    const done = data.count < CSV_PAGE_SIZE || fetched >= total;
    if (chunkPages === PAGES_PER_FILE || done) {
      if (!(await flush())) break;
    }
    if (done) break;
  }
  await flush();
  return { rows: fetched, total, chunks };
}

// A filename that never collides with an earlier export: the run's local
// timestamp keeps a re-export from overwriting, or mixing with, an older set.
// `part` is set when the export spans more than one file.
export function csvFileName(query: string, fileSlug: string, runStamp: string, part?: number): string {
  const slug =
    query
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "search";
  return `yc-${slug}-${fileSlug}-${runStamp}${part ? `-part-${part}` : ""}.csv`;
}

// "2026-12-08-143205", local time.
export function runStamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
