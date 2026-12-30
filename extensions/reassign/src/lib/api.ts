import { randomUUID } from "node:crypto";
import { getAccessToken, NotAuthorizedError, SignedOutError } from "./oauth";
import type { AllDaySpan, BacklogItem, CalendarsResponse, ScheduleEvent, ScheduleResponse } from "./schedule-model";
import {
  parseCommandResponse,
  trimHistory,
  type CommandApplyBody,
  type CommandPreviewBody,
  type CommandResponse,
} from "./command";
import { batchFailure, BatchReceipt, BatchResultRow, toClientCode } from "./envelope";
import { addDaysISO, addMinutesLocal, clockPart, datePart, localMinutesBetween, sliceWhole } from "./format";
import {
  API_BASE,
  ErrorCode,
  MAX_SEARCH_QUERY_LENGTH,
  PATHS,
  type EventKind,
  type MirrorStyle,
  type ReflectStatus,
} from "./wire";

export type { BatchReceipt, BatchResultRow } from "./envelope";

// Typed client over /api/v1. It normalizes both refusal shapes to one result,
// refreshes once on 401, retries a safe call once on a 503, and never retries a 429.
// Only the `permission` code drives the subscription-required state — branch on `code`.

export type ClientCode = ErrorCode | "network" | "unauthenticated" | "signed_out";

export interface ApiError {
  ok: false;
  code: ClientCode;
  message: string;
  status?: number;
  // Only on a `conflict` row: the free spans near the taken time, in the length of the block.
  nearestSlots?: TimeSlot[];
  // Only on a 429: the seconds of the server `Retry-After` header.
  retryAfterSeconds?: number;
}

/** A bookable span. `start` / `end` are local datetimes. */
export interface TimeSlot {
  start: string;
  end: string;
  score?: number;
  reason?: string;
}

export type ApiResult<T> = { ok: true; data: T } | ApiError;

// `future` covers an occurrence (`seriesId@DATE`) and every later one. A bare
// occurrence id is that block only; a bare series id is the whole series.
export type Scope = "future";
export type { ReflectStatus };

/**
 * The editable event fields. Input shape = output shape, so a read field copies
 * over. `start` / `end` are local datetimes ("YYYY-MM-DDTHH:MM").
 */
interface EventFields {
  name?: string;
  start?: string;
  end?: string;
  notes?: string;
  areaId?: string | null; // null clears it
  activityTypeId?: string | null; // null clears it
  kind?: EventKind;
  // Home calendar (`null` = Reassign only; omitted = the default) and one-way copies.
  calendarId?: string | null;
  mirrorCalendarIds?: string[];
  // The style of each copy, by calendar id. An omitted key keeps the calendar default.
  mirrorStyles?: Record<string, MirrorStyle>;
  // A group: a layer of no time with no home calendar, but it can have copies
  // (reassign#1894, #2046, #2056). Whole series only on an update.
  isGroup?: boolean;
  // The time shield of a group; null on an update removes it, and {} accepts any block (reassign#2112).
  accepts?: GroupAccepts | null;
}

/** The time shield of a group: the area and activity ids that its tasks may have. An empty or absent list accepts any. */
export interface GroupAccepts {
  areaIds?: string[];
  activityTypeIds?: string[];
}

// `priority` is 0 none to 4 urgent. The server also takes both on an update.
// This client sends them only on a create.
export type CreateOp = {
  op: "create";
  // A retry with the same id within 60 s replays the first create and does not create again.
  requestId?: string;
  start: string;
  end: string;
  name: string;
  projectId?: string;
  priority?: number;
} & EventFields;
// `start` / `end` move the block, also to another day; a lone `start` keeps the duration.
export type UpdateOp = { op: "update"; id: string; scope?: Scope } & EventFields;

export type WriteOp =
  | CreateOp
  | UpdateOp
  | { op: "shift"; id: string; byMinutes: number; scope?: Scope }
  | { op: "reflect"; id: string; status: ReflectStatus; actualStart?: string; actualEnd?: string }
  // `mode: "delete"` also deletes the linked task in its app; without it, a delete completes the task.
  | { op: "delete"; id: string; scope?: Scope; mode?: "delete" };

export interface BacklogOp {
  op: "capture";
  name: string;
  notes?: string;
  durationMinutes?: number;
  areaId?: string;
  activityTypeId?: string;
  // A project with no areaId in the op gives the item the project area.
  projectId?: string;
  priority?: number; // 0 none to 4 urgent
  plannedDate?: string;
  kind?: EventKind; // omitted = "blocking"
}

/**
 * One AI Inbox capture. The server splits `text` into 1 to 10 items. Each set
 * field applies to every item and wins over the AI, so set a field only when the
 * user chose it. The row result is `{ created: BacklogItem[], source }`.
 */
export interface CaptureTextOp {
  op: "capture_text";
  text: string;
  notes?: string;
  durationMinutes?: number;
  kind?: EventKind;
  areaId?: string;
  activityTypeId?: string;
  projectId?: string;
  priority?: number; // 0 none to 4 urgent
  plannedDate?: string;
}

// The POST /inbox op union. `capture` is `BacklogOp`; `capture_text` is the AI capture.
// `schedule` places a parked item into the day; `delete` removes it (undoable).
export type BacklogManageOp =
  | BacklogOp
  | CaptureTextOp
  | {
      op: "update";
      id: string;
      name?: string;
      durationMinutes?: number;
      plannedDate?: string;
      notes?: string;
      // null clears the project and keeps the area. Priority 0 clears it; the server refuses null.
      projectId?: string | null;
      priority?: number;
    }
  | { op: "schedule"; id: string; start: string }
  | { op: "park"; id: string }
  | { op: "delete"; id: string };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// The server allows up to 60 s for a route (45 s for the AI /command preview).
// A stalled socket must still not hang the toast.
const REQUEST_TIMEOUT_MS = 65_000;
// A write retries a 503 only this soon after the first send: a requestId replays for 60 s.
const REPLAY_SAFE_MS = 45_000;

/**
 * Core request with token, 401-refresh-once, 503-retry-once, 429-no-retry.
 * A POST counts as a write unless the caller sets `writes: false` (a preview).
 */
async function request<T>(
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  { writes = method === "POST" }: { writes?: boolean } = {},
): Promise<ApiResult<T>> {
  let token: string;
  try {
    token = await getAccessToken();
  } catch (error) {
    return tokenFailure(error);
  }

  let refreshedOnce = false;
  let retriedInternal = false;
  const started = Date.now();

  for (;;) {
    let response: Response;
    try {
      response = await fetch(API_BASE + path, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(body ? { "content-type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      return fetchFailure(writes, error);
    }

    // 401 → refresh the token once, then retry once.
    if (response.status === 401 && !refreshedOnce) {
      refreshedOnce = true;
      try {
        token = await getAccessToken({ force: true });
        continue;
      } catch (error) {
        return tokenFailure(error);
      }
    }

    if (response.ok) {
      // The timeout also covers the body read. A write that fails here has landed.
      let text: string;
      try {
        text = await response.text();
      } catch (error) {
        return bodyReadFailure(writes, error);
      }
      const data = parseJson(text);
      // Only a 204 has no body. An empty or non-JSON 2xx (a proxy or a captive
      // portal) is not a receipt, so do not hand it to the caller as one.
      if (response.status !== 204 && (typeof data !== "object" || data === null)) {
        return {
          ok: false,
          code: "internal",
          message: "Reassign sent a reply that is not valid. Try again.",
          status: response.status,
        };
      }
      return { ok: true, data: data as T };
    }

    const failure = await normalizeError(response);

    // 503 internal → back off briefly and retry once, but only a safe call: a
    // 503 can come after a write landed, so a plain write must not run twice.
    if (
      response.status === 503 &&
      failure.code === "internal" &&
      !retriedInternal &&
      safeToRetry(method, body, Date.now() - started)
    ) {
      retriedInternal = true;
      await sleep(300);
      continue;
    }

    return failure;
  }
}

const MAY_HAVE_SAVED = " The change can have been saved. Check it before you try again.";

const isTimeout = (error: unknown) => error instanceof Error && error.name === "TimeoutError";

/** The initial fetch threw. The request may not have reached the server, so only a timed-out write warns. */
function fetchFailure(writes: boolean, error: unknown): ApiError {
  if (isTimeout(error)) {
    return {
      ok: false,
      code: "network",
      message: `Reassign did not answer in time.${writes ? MAY_HAVE_SAVED : " Try again."}`,
    };
  }
  return { ok: false, code: "network", message: asMessage(error) };
}

/** A body read on an OK response that failed. 2xx headers arrived, so a write has landed: always warn. */
function bodyReadFailure(writes: boolean, error: unknown): ApiError {
  if (!writes || isTimeout(error)) return fetchFailure(writes, error);
  return { ok: false, code: "network", message: asMessage(error) + MAY_HAVE_SAVED };
}

/** Map a getAccessToken failure. A busy session lock is local, not a network fault. */
function tokenFailure(error: unknown): ApiError {
  if (error instanceof NotAuthorizedError) {
    return {
      ok: false,
      code: error instanceof SignedOutError ? "signed_out" : "unauthenticated",
      message: error.message,
    };
  }
  // Match by name: an import of session-lock would load @raycast/api in every test.
  const local = error instanceof Error && error.name === "SessionLockTimeoutError";
  return { ok: false, code: local ? "internal" : "network", message: asMessage(error) };
}

/**
 * Read the `{ error: { code, message } }` envelope. A rejected atomic batch also
 * carries `results`; its first failed row names the op, so prefer that row.
 */
async function normalizeError(response: Response): Promise<ApiError> {
  const status = response.status;
  const payload = (await parseBody(response)) as
    { error?: { code?: string; message?: string }; results?: BatchResultRow[] } | undefined;
  const row = Array.isArray(payload?.results) ? batchFailure({ results: payload.results }) : undefined;
  const error = row?.error ?? payload?.error;
  // A code-less 403 comes from a firewall or a gateway, not from the API.
  const fallback =
    status === 403 && !error?.code
      ? "Reassign blocked the request (403). Try again later."
      : `Request failed (${status}).`;
  const message = error?.message ?? fallback;
  const nearestSlots = nearestSlotsOf(error);
  const retryAfterSeconds = status === 429 ? retryAfterOf(response.headers.get("Retry-After")) : undefined;
  return {
    ok: false,
    code: toClientCode(error?.code, status),
    message,
    status,
    ...(nearestSlots ? { nearestSlots } : {}),
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
  };
}

/** The seconds of a `Retry-After` header; the server sends a number of seconds (reassign `lib/api/http.ts`). */
export function retryAfterOf(header: string | null): number | undefined {
  if (!header || !/^\d+$/.test(header.trim())) return undefined;
  const seconds = Number(header.trim());
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : undefined;
}

/**
 * The `nearestSlots` of a row error, or undefined. The envelope type does not
 * name the field, so check each item before use.
 */
export function nearestSlotsOf(error: unknown): TimeSlot[] | undefined {
  const slots = (error as { nearestSlots?: unknown } | undefined)?.nearestSlots;
  if (!Array.isArray(slots)) return undefined;
  return slots.filter(
    (slot): slot is TimeSlot =>
      typeof slot?.start === "string" && typeof slot.end === "string" && slot.start < slot.end,
  );
}

/**
 * A read, or a write that the server deduplicates by its `requestId`: a feedback
 * report, or a batch of only `create` ops that each carry one, still in the replay window.
 */
function safeToRetry(method: "GET" | "POST", body: unknown, elapsedMs: number): boolean {
  if (method === "GET") return true;
  if (elapsedMs >= REPLAY_SAFE_MS) return false;
  const b = body as { requestId?: unknown; ops?: { op?: unknown; requestId?: unknown }[] } | undefined;
  if (typeof b?.requestId === "string") return true;
  return (
    Array.isArray(b?.ops) &&
    b.ops.length > 0 &&
    b.ops.every((op) => op?.op === "create" && typeof op.requestId === "string")
  );
}

/** The JSON body, or undefined. A non-JSON body (an HTML error page) is never a message. */
async function parseBody(response: Response): Promise<unknown> {
  return parseJson(await response.text().catch(() => ""));
}

function parseJson(text: string): unknown {
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function asMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// --- Typed endpoints ---------------------------------------------------------

interface ScheduleParams {
  from: string;
  to: string;
  includeSeries?: boolean;
  minDuration?: number;
}

/** Build the /schedule query string. `from` and `to` are required. */
function scheduleQuery(params: ScheduleParams): string {
  const q = new URLSearchParams({ from: params.from, to: params.to });
  if (params.includeSeries) q.set("includeSeries", "true");
  if (params.minDuration !== undefined) q.set("minDuration", String(params.minDuration));
  return `?${q.toString()}`;
}

/** Read one day (`from` = `to`). */
export function getSchedule(date: string): Promise<ApiResult<ScheduleResponse>> {
  return getScheduleRange(date, date);
}

/** Read a contiguous [from, to] date range in one call. Response groups days[]. */
export function getScheduleRange(from: string, to: string): Promise<ApiResult<ScheduleResponse>> {
  return request<ScheduleResponse>("GET", PATHS.schedule + scheduleQuery({ from, to }));
}

/** Read a [from, to] range with only the free slots of at least `minDuration` minutes, if set. */
export function getFreeSlots(from: string, to: string, minDuration?: number): Promise<ApiResult<ScheduleResponse>> {
  return request<ScheduleResponse>("GET", PATHS.schedule + scheduleQuery({ from, to, minDuration }));
}

// One GET /inbox page holds 1 to 500 items. The cap only stops a server that never ends.
const INBOX_PAGE_LIMIT = 500;
const MAX_INBOX_PAGES = 1000;

/** One GET /inbox page, in tray order. `cursor` is null on the last page. */
interface InboxPage {
  inbox?: BacklogItem[];
  cursor: string | null;
  hasMore: boolean;
}

/** The Inbox size for a badge. `more` is true when the Inbox has more items than `count`. */
interface InboxCount {
  count: number;
  more: boolean;
}

/** A day read and the whole Inbox, for the Inbox command. */
interface ScheduleWithInbox extends ScheduleResponse {
  inbox: BacklogItem[];
  // True only when the Inbox has no item at all, also when a filter is set.
  inboxEmpty: boolean;
}

function inboxQuery(params: { limit: number; minPriority?: number; cursor?: string }): string {
  const q = new URLSearchParams({ limit: String(params.limit) });
  // 0 filters nothing, so it is not sent.
  if (params.minPriority) q.set("minPriority", String(params.minPriority));
  if (params.cursor) q.set("cursor", params.cursor);
  return `?${q.toString()}`;
}

/** Read every Inbox page. `minPriority` (1 to 4) keeps only the items of that priority or higher. */
async function listInbox(minPriority = 0): Promise<ApiResult<BacklogItem[]>> {
  const items: BacklogItem[] = [];
  let cursor: string | undefined;
  const seen = new Set<string>();
  for (let page = 0; page < MAX_INBOX_PAGES; page++) {
    const read = await request<InboxPage>(
      "GET",
      PATHS.inbox + inboxQuery({ limit: INBOX_PAGE_LIMIT, minPriority, cursor }),
    );
    if (!read.ok) return read;
    items.push(...(read.data.inbox ?? []));
    if (!read.data.hasMore) return { ok: true, data: [...new Map(items.map((item) => [item.id, item])).values()] };
    // A cursor that comes again would loop.
    if (!read.data.cursor || seen.has(read.data.cursor)) break;
    seen.add(read.data.cursor);
    cursor = read.data.cursor;
  }
  return { ok: false, code: "internal", message: "Could not load the complete Inbox. Try again." };
}

// A badge reads one small page: a full Inbox shows "100+".
const INBOX_COUNT_LIMIT = 100;

/** Count the Inbox from one page of at most `limit` items. GET /inbox has no count field. */
export async function countInbox(limit = INBOX_COUNT_LIMIT): Promise<ApiResult<InboxCount>> {
  const read = await request<InboxPage>("GET", PATHS.inbox + inboxQuery({ limit }));
  if (!read.ok) return read;
  return { ok: true, data: { count: read.data.inbox?.length ?? 0, more: read.data.hasMore === true } };
}

/** The badge text of an Inbox count, for example "12" or "100+"; undefined for an empty Inbox. */
export function inboxCountLabel(count: InboxCount): string | undefined {
  if (count.count === 0) return undefined;
  return count.more ? `${count.count}+` : String(count.count);
}

/**
 * Read a day and the whole Inbox. `minPriority` (1 to 4) filters the Inbox.
 * With a filter, one more read of one item tells an empty Inbox from a filter miss.
 */
export async function getScheduleWithInbox(date: string, minPriority = 0): Promise<ApiResult<ScheduleWithInbox>> {
  const [schedule, inbox, whole] = await Promise.all([
    getSchedule(date),
    listInbox(minPriority),
    minPriority ? countInbox(1) : undefined,
  ]);
  if (!schedule.ok) return schedule;
  if (!inbox.ok) return inbox;
  const inboxEmpty = whole ? whole.ok && whole.data.count === 0 : inbox.data.length === 0;
  return { ok: true, data: { ...schedule.data, inbox: inbox.data, inboxEmpty } };
}

/**
 * Move a time change of one occurrence onto its series anchor. A bare series id
 * reads `start` / `end` on the anchor day, so an occurrence datetime would
 * re-anchor the series. A new start keeps its clock and moves the anchor by the
 * days from the occurrence's original date; a new end keeps the anchor start and
 * sets the new length. So a changed occurrence gives the series the chosen times.
 * `anchorStart` returns the series' current start so a caller can skip a no-op
 * write when the rebased `start` already matches it — the anchor already has the
 * chosen wall time, so the round-trip write would change nothing.
 */
export async function rebaseOnSeries(
  seriesId: string,
  occurrence: { date: string; start: string; end: string },
  change: { start?: string; end?: string },
  // A row that the caller already read, so one save sends one series read.
  series?: SeriesRow,
): Promise<ApiResult<{ start?: string; end?: string; anchorStart?: string }>> {
  // The original date of the occurrence (from its id), also when it was moved.
  const day = occurrence.date;
  const read = series ? { ok: true as const, data: series } : await readSeries(seriesId, day);
  if (!read.ok) return read;
  const anchor = read.data;
  const out: { start?: string; end?: string; anchorStart?: string } = { anchorStart: anchor.start };
  if (change.start) {
    const days = Math.round((localMinutesBetween(`${day}T00:00`, `${datePart(change.start)}T00:00`) ?? 0) / 1440);
    out.start = `${addDaysISO(datePart(anchor.start), days)}T${clockPart(change.start)}`;
  }
  if (change.end) out.end = addMinutesLocal(anchor.start, localMinutesBetween(occurrence.start, change.end) ?? 0);
  return { ok: true, data: out };
}

/** One recurring master from a schedule read with `includeSeries`. */
export type SeriesRow = NonNullable<ScheduleResponse["series"]>[number];

/** The series row of `seriesId` from a one-day read of `day` (an occurrence date). */
export async function readSeries(seriesId: string, day: string): Promise<ApiResult<SeriesRow>> {
  const read = await request<ScheduleResponse>(
    "GET",
    PATHS.schedule + scheduleQuery({ from: day, to: day, includeSeries: true }),
  );
  if (!read.ok) return read;
  const series = read.data.series?.find((s) => s.id === seriesId);
  if (!series) return { ok: false, code: "not_found", message: "The series was not found. Edit it in Reassign." };
  return { ok: true, data: series };
}

/** The connected calendars, in picker order, plus the account default. */
export function listCalendars(): Promise<ApiResult<CalendarsResponse>> {
  return request<CalendarsResponse>("GET", PATHS.calendars);
}

/** The one event write endpoint: create, update, shift, reflect, and delete ops. */
export function writeEvents(ops: WriteOp[]): Promise<ApiResult<BatchReceipt>> {
  return request<BatchReceipt>("POST", PATHS.events, { ops });
}

/** One exact booking. The calendar fields mean the same as on a `create` op. */
export interface PlanBooking extends Pick<
  EventFields,
  "notes" | "areaId" | "activityTypeId" | "kind" | "calendarId" | "mirrorCalendarIds" | "mirrorStyles"
> {
  name: string;
  start: string;
  durationMinutes: number;
  projectId?: string;
  priority?: number; // 0 none to 4 urgent
  // A retry with the same id within 60 s replays the first booking and does not book again.
  requestId: string;
}

/**
 * Book one block at an exact start, as a `create` op on POST /events. A taken
 * start is a `conflict` with `nearestSlots`. The `requestId` makes a retry replay.
 */
export function bookSlot(booking: PlanBooking): Promise<ApiResult<BatchReceipt>> {
  const { durationMinutes, ...fields } = booking;
  return writeEvents([{ op: "create", ...fields, end: addMinutesLocal(booking.start, durationMinutes) }]);
}

export function undo(tokens: string[]): Promise<ApiResult<BatchReceipt>> {
  return request<BatchReceipt>("POST", PATHS.actionsUndo, { tokens });
}

/** Send one AI Inbox capture. One undoToken covers all the created items. */
export function backlogCaptureText(op: CaptureTextOp): Promise<ApiResult<BatchReceipt>> {
  return request<BatchReceipt>("POST", PATHS.inbox, { ops: [op] });
}

/** Apply Inbox ops (capture/update/schedule/park/delete). Returns an undoToken. */
export function manageBacklog(ops: BacklogManageOp[]): Promise<ApiResult<BatchReceipt>> {
  return request<BatchReceipt>("POST", PATHS.inbox, { ops });
}

// GET /events/search row: a full event; the view reads only these fields.
export interface SearchEvent {
  id: string;
  start: string; // local datetime
  end: string; // local datetime
  name: string;
  allDaySpan?: AllDaySpan; // the hit is one day of the event
  isGroup?: boolean; // a group takes no time; its tasks do
}

export interface SearchResponse {
  ambiguous?: boolean;
  timezone?: string;
  events: SearchEvent[];
}

/** Find events by text across the schedule (an optional [from, to] window). */
export function searchEvents(
  query: string,
  opts?: { from?: string; to?: string; areaId?: string; activityTypeId?: string },
): Promise<ApiResult<SearchResponse>> {
  // A longer query is a 422. A lone surrogate half would go out as U+FFFD.
  const q = new URLSearchParams({ query: sliceWhole(query, MAX_SEARCH_QUERY_LENGTH) });
  if (opts?.from) q.set("from", opts.from);
  if (opts?.to) q.set("to", opts.to);
  if (opts?.areaId) q.set("areaId", opts.areaId);
  if (opts?.activityTypeId) q.set("activityTypeId", opts.activityTypeId);
  return request<SearchResponse>("GET", `${PATHS.eventsSearch}?${q.toString()}`);
}

export type FeedbackKind = "bug" | "idea" | "other";

/**
 * Send feedback. The server answers 200 `{ status: "accepted" }`. The `requestId`
 * stays the same on the 503 retry, so the server keeps one copy.
 */
export function sendFeedback(message: string, kind: FeedbackKind = "other"): Promise<ApiResult<{ status: string }>> {
  return request<{ status: string }>("POST", PATHS.feedback, { kind, message, requestId: randomUUID() });
}

/** Ask Reassign AI for a preview only. Saving uses the normal reviewed form. */
export function previewBlock(input: string): Promise<ApiResult<import("./ai-draft").AiPreview>> {
  return request("POST", PATHS.command, { input, mode: "line", apply: false }, { writes: false });
}

/** Normalize a command reply. A preview with no date keeps the date that the client asked for. */
function commandResult(result: ApiResult<unknown>, date?: string): ApiResult<CommandResponse> {
  if (!result.ok) return result;
  const data = parseCommandResponse(result.data);
  if (!data.date && date) data.date = date;
  return { ok: true, data };
}

/**
 * Ask Reassign AI for a plan. It writes nothing: an absent `apply` makes the
 * server write, so the body always sends `apply: false`.
 */
export async function previewCommand(body: Omit<CommandPreviewBody, "apply">): Promise<ApiResult<CommandResponse>> {
  // The server refuses an unknown key, so build the body key by key.
  const payload: Record<string, unknown> = { input: body.input };
  if (body.mode) payload.mode = body.mode;
  if (body.mode === "breakdown" && body.breakdown) payload.breakdown = body.breakdown;
  if (body.date) payload.date = body.date;
  const history = trimHistory(body.history ?? []);
  if (history.length) payload.history = history;
  payload.apply = false;
  return commandResult(await request("POST", PATHS.command, payload, { writes: false }), body.date);
}

/**
 * Write the intents that the user kept. The server has no idempotency key, so a
 * retry writes again: the body has no `requestId`, and a 503 is not retried.
 */
export async function applyCommand(body: CommandApplyBody): Promise<ApiResult<CommandResponse>> {
  const payload = { date: body.date, intents: body.intents };
  const result = await request<unknown>("POST", PATHS.commandApply, payload, { writes: true });
  // A 2xx with no receipt can come after a write. With no status, the caller says that it may have saved.
  if (result.ok && !isApplyReceipt(result.data)) {
    return { ok: false, code: "internal", message: "Reassign sent a reply that is not valid." };
  }
  return commandResult(result, body.date);
}

/** A real apply reply is an object with an "intents" array. A 204 or a proxy page is not. */
function isApplyReceipt(data: unknown): boolean {
  return (
    typeof data === "object" &&
    data !== null &&
    !Array.isArray(data) &&
    Array.isArray((data as { intents?: unknown }).intents)
  );
}

/** Read one event. An occurrence id "seriesId@YYYY-MM-DD" reads that day of the series. */
export function getEvent(id: string): Promise<ApiResult<{ event: ScheduleEvent; timezone: string }>> {
  return request("GET", `${PATHS.events}/${encodeURIComponent(id)}`);
}
