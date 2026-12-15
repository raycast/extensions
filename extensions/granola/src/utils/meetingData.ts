// Loads the data behind the widgets and the Meeting Prep command, without toasts, so it can run
// while a widget loads. Results are saved to disk and shared: widgets usually refresh together, and
// one process loading while the others wait keeps Granola from being called once per widget.
import { environment } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import getAccessToken from "./getAccessToken";
import getUserInfo from "./getUserInfo";
import { requestDocumentsPage, requestTranscriptSegments } from "./fetchData";
import { granolaFetch, GranolaRequestError, SignInRefreshed } from "./granolaFetch";
import type { CalendarEvent } from "./granolaApi";
import {
  callUrl,
  eventTime,
  lastSpokenAt,
  MeetingRecord,
  talkTime,
  TalkTime,
  talkTimeSettled,
  toMeetingRecord,
} from "./meetings";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const PAGE_SIZE = 100;
/**
 * A lock older than this was left by a process that stopped; take it over. Longer than the longest
 * load under a lock, a command's notes: up to 45 s of pages, then a last page of up to 30 s.
 */
const LOCK_STALE_MS = 90_000;
/** How long to wait for another process's result before loading anyway. */
const LOCK_WAIT_MS = 6_000;

const cacheRoot = path.join(environment.supportPath, "widget-cache");

/**
 * The folder for the signed-in account's saved results, one per account key. Each load reads it once,
 * after checking the sign-in, and keeps it: a load that started before signing in as someone else can
 * then only write to the last account's folder, which nothing reads again, never to the new one's.
 */
function accountDirectory(): string {
  return path.join(cacheRoot, widgetAccountKey().replace(/[^\w-]/g, "") || "default");
}

interface Saved<T> {
  savedAt: number;
  value: T;
}

async function readSaved<T>(directory: string, name: string): Promise<Saved<T> | undefined> {
  try {
    const saved = JSON.parse(await readFile(path.join(directory, `${name}.json`), "utf8")) as Saved<T>;
    return typeof saved?.savedAt === "number" ? saved : undefined;
  } catch {
    return undefined;
  }
}

async function writeSaved<T>(directory: string, name: string, value: T) {
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, `${name}.json`);
  // Write then rename, so a process reading at the same time never sees half a file.
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporary, JSON.stringify({ savedAt: Date.now(), value } satisfies Saved<T>));
  await rename(temporary, file);
}

/** Holds a key that changes on every sign-in. Outside `cacheRoot`, so clearing that keeps it. */
const accountFile = path.join(environment.supportPath, "widget-account");

/**
 * Forgets every saved result after signing in, possibly as someone else, and changes the account
 * key, so the cards widgets keep through useCachedPromise aren't shown to the new account either.
 */
export async function clearWidgetCache() {
  await mkdir(environment.supportPath, { recursive: true });
  // Both, even if one fails: either one alone could show the last account's meetings.
  await Promise.all([writeFile(accountFile, randomUUID()), rm(cacheRoot, { recursive: true, force: true })]);
}

/** The key for the session signed in now, empty before the first sign-in with widgets. */
export function widgetAccountKey(): string {
  try {
    return readFileSync(accountFile, "utf8").trim();
  } catch {
    return "";
  }
}

/**
 * Returns the saved value if it's younger than `maxAgeMs` (and `accept` agrees), or else loads,
 * saves and returns a new one. While another process is loading the same value, waits for it.
 */
async function shared<T>(
  name: string,
  maxAgeMs: number,
  load: () => Promise<T>,
  options: { signal?: AbortSignal; accept?: (value: T) => boolean; directory?: string } = {},
): Promise<T> {
  // Signed out means no data, even if some was saved before signing out.
  await getAccessToken();
  const directory = options.directory ?? accountDirectory();
  const usable = (saved?: Saved<T>): saved is Saved<T> =>
    !!saved && Date.now() - saved.savedAt < maxAgeMs && (options.accept?.(saved.value) ?? true);
  const saved = await readSaved<T>(directory, name);
  if (usable(saved)) return saved.value;

  await mkdir(directory, { recursive: true });
  const lock = path.join(directory, `${name}.lock`);
  const token = randomUUID();
  let acquired = false;
  // Bounded, so a lock that keeps changing hands can't keep this from loading.
  for (let waited = 0; waited <= 2 * LOCK_WAIT_MS; waited += 500) {
    try {
      await mkdir(lock);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const lockedAt = await stat(lock).then(
        (info) => info.mtimeMs,
        () => undefined,
      );
      // Released since mkdir: try for it again rather than take it for stale.
      if (lockedAt === undefined) continue;
      if (Date.now() - lockedAt > LOCK_STALE_MS) {
        await rm(lock, { recursive: true, force: true });
        continue;
      }
      // Load without the lock rather than let the widget run out of time.
      if (waited >= LOCK_WAIT_MS) break;
      await delay(500, undefined, { signal: options.signal });
      const updated = await readSaved<T>(directory, name);
      if (usable(updated)) return updated.value;
      continue;
    }
    try {
      // Mark the lock as ours, so releasing it can't remove a lock another process took over.
      await writeFile(path.join(lock, "owner"), token);
      acquired = true;
      break;
    } catch (error) {
      // Another process took the new lock for a stale one and removed it: try for it again.
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  try {
    const value = await load();
    await writeSaved(directory, name, value);
    return value;
  } finally {
    if (acquired) await releaseLock(lock, token);
  }
}

/** Removes a lock only while it's still ours: once stale, another process may have taken it over. */
async function releaseLock(lock: string, token: string) {
  const owner = await readFile(path.join(lock, "owner"), "utf8").catch(() => undefined);
  if (owner === token) await rm(lock, { recursive: true, force: true });
}

// --- Notes -------------------------------------------------------------------------------------

interface SavedNotes {
  records: MeetingRecord[];
  /** Every note was loaded. */
  complete: boolean;
  /** How many days back the loaded notes reach. */
  coveredDays: number;
  /** How many pages were loaded, when the load stopped at its page or time limit. */
  limitedTo?: number;
  /** The load stopped at its time limit, before its page limit. */
  outOfTime?: boolean;
  /**
   * What the load was asked for, so the next load within the hour asks for at least as much. `at`
   * is when a caller last asked for that much itself, rather than a load carrying it forward.
   */
  requested: { lookbackDays: number; maxPages: number; at?: number };
}

export interface NotesOptions {
  /** How far back to load notes. */
  lookbackDays: number;
  /** The most pages of 100 notes to load. */
  maxPages: number;
  /** Stop starting new pages after this long, so a widget finishes within Raycast's 30 seconds. */
  budgetMs: number;
  /** Give up on a page after this long. */
  pageTimeoutMs: number;
  /**
   * When a caller has more to do after the notes, the time (epoch ms) they must be loaded by. A page
   * is only started if it can finish by then, except the first, which is cut short instead.
   */
  deadline?: number;
  signal?: AbortSignal;
}

const WIDGET_CACHE = "notes-v1";
const DEEP_CACHE = "notes-deep-v1";

// Widget runs fail after 30 seconds. Worst case: 6 s waiting for another widget's load, then pages
// started within the budget, the last of which may take up to its timeout.

/** Enough to find this week's notes and the note for an upcoming meeting. */
export const RECENT_NOTES: Omit<NotesOptions, "signal"> = {
  lookbackDays: 7,
  maxPages: 1,
  budgetMs: 0,
  pageTimeoutMs: 12_000,
};
/** Widgets that need history load more, within a widget run's time limit. */
export const WIDGET_NOTES: Omit<NotesOptions, "signal"> = {
  lookbackDays: 180,
  maxPages: 3,
  budgetMs: 10_000,
  pageTimeoutMs: 12_000,
};
/** Commands can take longer and look further back. */
export const COMMAND_NOTES: Omit<NotesOptions, "signal"> = {
  lookbackDays: 365,
  maxPages: 10,
  budgetMs: 45_000,
  pageTimeoutMs: 30_000,
};

/** Your notes, newest first, as small records. Kept for 10 minutes and shared by all widgets. */
export async function loadMeetingRecords(options: NotesOptions): Promise<MeetingRecord[]> {
  return (await loadNotes(options)).records;
}

export interface MeetingHistory {
  records: MeetingRecord[];
  /**
   * When not every note was loaded, the time of the oldest one that was. Every note since then is
   * in `records`; anything older isn't known.
   */
  since?: number;
}

/** Your notes, as loadMeetingRecords loads them, with how far back they reach. */
export async function loadMeetingHistory(options: NotesOptions): Promise<MeetingHistory> {
  const notes = await loadNotes(options);
  const oldest = notes.records.length ? Date.parse(notes.records[notes.records.length - 1].createdAt) : NaN;
  return { records: notes.records, since: notes.complete || !Number.isFinite(oldest) ? undefined : oldest };
}

async function loadNotes(options: NotesOptions): Promise<SavedNotes> {
  const enough = (notes: SavedNotes) =>
    notes.complete ||
    notes.coveredDays >= options.lookbackDays ||
    (notes.limitedTo !== undefined && notes.limitedTo >= options.maxPages) ||
    // When Granola is slow, loading again now would stop in the same place, and each widget
    // refresh would load the notes again. Use what one load could get until it's too old.
    (!!notes.outOfTime &&
      notes.requested.maxPages >= options.maxPages &&
      notes.requested.lookbackDays >= options.lookbackDays);
  await getAccessToken();
  const directory = accountDirectory();
  const widgetNotes = await readSaved<SavedNotes>(directory, WIDGET_CACHE);
  const deep = options.maxPages > WIDGET_NOTES.maxPages;
  if (deep) {
    // Commands look further back than widgets. Use the widgets' notes when they already reach far
    // enough; otherwise keep the deeper load separate, so widgets don't take on its size.
    if (widgetNotes && Date.now() - widgetNotes.savedAt < 10 * MINUTE && enough(widgetNotes.value)) {
      return widgetNotes.value;
    }
    return shared<SavedNotes>(DEEP_CACHE, 10 * MINUTE, () => fetchMeetingRecords(options), {
      signal: options.signal,
      accept: enough,
      directory,
    });
  }
  // Widgets ask for different amounts. Within the hour of a widget asking for more, reload at least
  // that much, so one that needs little doesn't replace the notes one that needs more just loaded.
  // The hour runs from when a widget asked, not from the last reload, or it would never end.
  const last = widgetNotes?.value.requested;
  const askedAt = last?.at ?? widgetNotes?.savedAt ?? 0;
  const recent = last && Date.now() - askedAt < 60 * MINUTE ? last : undefined;
  const widened = !!recent && (recent.maxPages > options.maxPages || recent.lookbackDays > options.lookbackDays);
  const maxPages = Math.max(options.maxPages, recent?.maxPages ?? 0);
  const load = {
    ...options,
    lookbackDays: Math.max(options.lookbackDays, recent?.lookbackDays ?? 0),
    maxPages,
    // Taking on more pages needs the time to load them, or this would stop after the first.
    budgetMs: maxPages > options.maxPages ? Math.max(options.budgetMs, WIDGET_NOTES.budgetMs) : options.budgetMs,
  };
  const requestedAt = widened ? askedAt : Date.now();
  return shared<SavedNotes>(WIDGET_CACHE, 10 * MINUTE, () => fetchMeetingRecords(load, requestedAt), {
    signal: options.signal,
    accept: enough,
    directory,
  });
}

async function fetchMeetingRecords(
  { lookbackDays, maxPages, budgetMs, pageTimeoutMs, deadline = Infinity, signal }: NotesOptions,
  /** When a caller asked for this much; see SavedNotes.requested. */
  requestedAt = Date.now(),
): Promise<SavedNotes> {
  const started = Date.now();
  const cutoff = started - lookbackDays * DAY;
  const records = new Map<string, MeetingRecord>();
  let complete = false;
  let reachedCutoff = false;
  let outOfTime = false;
  let pages = 0;
  while (pages < maxPages) {
    if (pages > 0) {
      if (Date.now() - started > budgetMs) {
        outOfTime = true;
        break;
      }
      // Another page might not finish before the caller's deadline. Not outOfTime: that's this
      // caller's limit, and the others, which accept an out-of-time load, could load more.
      if (deadline - Date.now() < pageTimeoutMs + 300) break;
      // Be gentle: Granola has rate-limited this extension before.
      await delay(300, undefined, { signal });
    }
    const timeout = AbortSignal.timeout(Math.max(1_000, Math.min(pageTimeoutMs, deadline - Date.now())));
    let docs: Awaited<ReturnType<typeof requestDocumentsPage>>;
    try {
      docs = await requestDocumentsPage({
        limit: PAGE_SIZE,
        offset: pages * PAGE_SIZE,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (error) {
      // A later page failing keeps the pages already loaded, so cards that have the notes they need
      // still show; saved as limitedTo, the next load that wants more tries again. Signing out, or
      // the caller giving up, still fails the load.
      if (pages === 0 || signal?.aborted || (error as Error | undefined)?.name === "SignInRequired") throw error;
      break;
    }
    pages += 1;
    // A note added while paging shifts the offsets, so the same note can come back twice.
    for (const doc of docs) if (doc?.id && !doc.deleted_at) records.set(doc.id, toMeetingRecord(doc));
    if (docs.length < PAGE_SIZE) {
      complete = true;
      break;
    }
    const created = docs.map((doc) => Date.parse(doc.created_at)).filter(Number.isFinite);
    if (created.length && Math.min(...created) < cutoff) {
      reachedCutoff = true;
      break;
    }
  }
  const all = Array.from(records.values()).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const oldest = all.length ? Date.parse(all[all.length - 1].createdAt) : started;
  const coveredDays = complete || reachedCutoff ? lookbackDays : Math.max(0, (started - oldest) / DAY);
  return {
    records: all,
    complete,
    coveredDays,
    limitedTo: complete || reachedCutoff ? undefined : pages,
    outOfTime,
    requested: { lookbackDays, maxPages, at: requestedAt },
  };
}

// --- Calendar ----------------------------------------------------------------------------------

/**
 * Your calendar events from two weeks back to two weeks ahead. Granola's refresh-google-events syncs
 * the calendars selected in Granola and returns their events. Kept for 5 minutes.
 */
export async function loadCalendarEvents(signal?: AbortSignal): Promise<CalendarEvent[]> {
  return shared(
    "calendar-v1",
    5 * MINUTE,
    async () => {
      const request = async () =>
        granolaFetch("https://api.granola.ai/v1/refresh-google-events", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${await getAccessToken()}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ selected_calendars_only: true }),
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
        });
      let response: Response;
      try {
        response = await request();
      } catch (error) {
        // Granola didn't act on a request it rejected, and this one only syncs the calendars
        // already selected, so it's safe to send again once the sign-in is refreshed. The
        // transport doesn't, as it's catalogued with the writes.
        if (!(error instanceof SignInRefreshed)) throw error;
        response = await request();
      }
      const data = (await response.json()) as { results?: Array<{ events?: CalendarEvent[] }> } | null;
      const events = (Array.isArray(data?.results) ? data.results : []).flatMap((result) =>
        Array.isArray(result?.events) ? result.events : [],
      );
      const now = Date.now();
      return events
        .filter((event) => {
          const start = eventTime(event?.start);
          return start !== undefined && start > now - 14 * DAY && start < now + 14 * DAY;
        })
        .map(trimEvent);
    },
    { signal },
  );
}

/** Keeps what the widgets read. Descriptions can be long, so only the call link found in one is kept. */
function trimEvent(event: CalendarEvent): CalendarEvent {
  const url = callUrl(event);
  return {
    id: event.id,
    summary: event.summary,
    status: event.status,
    eventType: event.eventType,
    htmlLink: event.htmlLink,
    recurringEventId: event.recurringEventId,
    start: event.start,
    end: event.end,
    attendees: Array.isArray(event.attendees)
      ? event.attendees
          // One malformed attendee shouldn't fail the whole calendar.
          .filter((attendee) => !!attendee && typeof attendee === "object")
          .map(({ email, displayName, responseStatus, self, resource }) => ({
            email,
            displayName,
            responseStatus,
            self,
            resource,
          }))
      : undefined,
    conferenceData: url ? { entryPoints: [{ entryPointType: "video", uri: url }] } : undefined,
  };
}

// --- You ---------------------------------------------------------------------------------------

/** Your Granola email, to leave you out of attendee lists and find your teammates. Kept for a day. */
export async function loadSelfEmail(signal?: AbortSignal): Promise<string | undefined> {
  const self = await shared(
    "self-v1",
    DAY,
    async () => {
      const info = await getUserInfo();
      return { email: info.email };
    },
    { signal },
  );
  return self.email;
}

// --- Talk time ---------------------------------------------------------------------------------

export interface TalkTimeResult {
  /** Talk time by note id; null when the note has no transcript. */
  byNote: Record<string, TalkTime | null>;
  /** How many transcripts weren't loaded this time: they failed, or the time ran out first. */
  failed: number;
  error?: Error;
}

const TRANSCRIPTS_BUDGET_MS = 12_000;
// v2: v1 could keep talk time from a meeting that was still going.
const TALK_TIME_CACHE = "talk-time-v2";

/**
 * Talk time for each note, loading at most three transcripts at a time and keeping settled ones.
 * Transcripts stop starting after 12 seconds, or at `deadline` if that's sooner.
 */
export async function loadTalkTimes(
  records: MeetingRecord[],
  options: { signal?: AbortSignal; deadline?: number } = {},
): Promise<TalkTimeResult> {
  const { signal } = options;
  await getAccessToken();
  const directory = accountDirectory();
  const now = Date.now();
  const kept = (await readSaved<Record<string, TalkTime | null>>(directory, TALK_TIME_CACHE))?.value ?? {};
  const byNote: Record<string, TalkTime | null> = {};
  const missing: MeetingRecord[] = [];
  for (const record of records) {
    if (record.id in kept) byNote[record.id] = kept[record.id];
    else missing.push(record);
  }
  /** Notes whose meeting is over and quiet, so their talk time can be kept. */
  const settled: string[] = [];
  let firstError: Error | undefined;
  const queue = [...missing];
  // Stop starting transcripts after this, so the widget finishes in time. Notes not reached
  // this run load on the next one.
  const deadline = Math.min(Date.now() + TRANSCRIPTS_BUDGET_MS, options.deadline ?? Infinity);
  await Promise.all(
    Array.from({ length: Math.min(3, queue.length) }, async () => {
      for (let record = queue.shift(); record && Date.now() < deadline; record = queue.shift()) {
        try {
          const timeout = AbortSignal.timeout(Math.max(1_000, deadline - Date.now()));
          const segments = await requestTranscriptSegments(
            record.id,
            signal ? AbortSignal.any([signal, timeout]) : timeout,
          );
          byNote[record.id] = segments.length ? talkTime(segments) : null;
          if (talkTimeSettled(record, lastSpokenAt(segments), now)) settled.push(record.id);
        } catch (error) {
          if (error instanceof GranolaRequestError && error.status === 404) {
            byNote[record.id] = null;
            if (talkTimeSettled(record, undefined, now)) settled.push(record.id);
          } else {
            firstError ??= error instanceof Error ? error : new Error(String(error));
          }
        }
      }
    }),
  );
  if (settled.length) {
    const keep: Record<string, TalkTime | null> = { ...kept };
    for (const id of settled) keep[id] = byNote[id];
    // Only recent meetings are shown, so drop the oldest entries past a few hundred.
    const ids = Object.keys(keep);
    for (const id of ids.slice(0, Math.max(0, ids.length - 300))) delete keep[id];
    await writeSaved(directory, TALK_TIME_CACHE, keep);
  }
  const failed = missing.filter((record) => !(record.id in byNote)).length;
  return { byNote, failed, error: firstError };
}
