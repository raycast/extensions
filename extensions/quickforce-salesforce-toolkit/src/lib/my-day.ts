import { LocalStorage } from "@raycast/api";
import { escapeSoqlString, getConnection, isSalesforceId } from "./sfdx";
import { getCurrentUserId } from "./widget-org";
import { withTimeout } from "./utils";

/**
 * My Day: the signed-in user's open Tasks due today or earlier, and their Events running today.
 * Loading is read-only (apart from the user ID cache in widget-org.ts). The one write is
 * markTaskComplete, which runs only from a user action after a confirmation.
 */

// Widget runs must finish well under 30 s: connect (<= 8 s), user ID (<= 6 s), then the
// tasks and events queries in parallel (<= 8 s each), so at most about 22 s in the worst case
// and usually a second or two.
const CONNECT_TIMEOUT_MS = 8000;
const USER_ID_TIMEOUT_MS = 6000;
const QUERY_TIMEOUT_MS = 8000;
const TASK_LIMIT = 50;
const EVENT_LIMIT = 50;

const CLOSED_STATUS_CACHE_PREFIX = "my-day:closed-status:";
const CLOSED_STATUS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface MyDayTask {
  kind: "task";
  id: string;
  subject: string;
  /** Due date as Salesforce returns it: YYYY-MM-DD, no time zone. */
  activityDate: string;
  priority?: string;
  isHighPriority: boolean;
  status?: string;
  /** Related record (What) name, else the contact or lead (Who) name. */
  relatedName?: string;
}

export interface MyDayEvent {
  kind: "event";
  id: string;
  subject: string;
  isAllDay: boolean;
  /** ISO datetimes. For all-day events these are midnight GMT and shouldn't be shown as times. */
  start: string;
  end: string;
  /** For all-day events: first and last day, YYYY-MM-DD. */
  startDate?: string;
  endDate?: string;
  location?: string;
  relatedName?: string;
}

export interface MyDay {
  tasks: MyDayTask[];
  events: MyDayEvent[];
  /** True when the tasks query hit its limit, so there may be more than `tasks.length`. */
  tasksTruncated: boolean;
  eventsTruncated: boolean;
  /** The error message when one of the two queries failed but the other worked. Text, so it survives caching. */
  tasksError?: string;
  eventsError?: string;
}

function connect(target: string) {
  return withTimeout(getConnection(target), CONNECT_TIMEOUT_MS, "Connecting to the org");
}

function soqlId(id: string): string {
  if (!isSalesforceId(id)) throw new Error(`Invalid Salesforce ID: ${id}`);
  return `'${escapeSoqlString(id)}'`;
}

export function buildTasksQuery(userId: string, limit = TASK_LIMIT): string {
  return (
    "SELECT Id, Subject, ActivityDate, Priority, IsHighPriority, Status, What.Name, Who.Name " +
    "FROM Task " +
    `WHERE OwnerId = ${soqlId(userId)} AND IsClosed = false AND ActivityDate <= TODAY ` +
    `ORDER BY ActivityDate ASC LIMIT ${limit}`
  );
}

/**
 * Events running at any point today, in the Salesforce user's time zone:
 * - timed events that start before tomorrow and end today or later (so multi-day events that began earlier count);
 * - all-day events by their date fields, because their StartDateTime is midnight GMT, which falls on the
 *   previous day for users west of GMT.
 */
export function buildEventsQuery(userId: string, limit = EVENT_LIMIT): string {
  return (
    "SELECT Id, Subject, StartDateTime, EndDateTime, ActivityDate, EndDate, IsAllDayEvent, Location, " +
    "What.Name, Who.Name " +
    "FROM Event " +
    `WHERE OwnerId = ${soqlId(userId)} AND (` +
    "(IsAllDayEvent = false AND StartDateTime < TOMORROW AND EndDateTime >= TODAY) OR " +
    "(IsAllDayEvent = true AND ActivityDate <= TODAY AND EndDate >= TODAY)) " +
    `ORDER BY StartDateTime ASC LIMIT ${limit}`
  );
}

interface NamedRef {
  Name?: string | null;
}

interface TaskRecord {
  Id: string;
  Subject?: string | null;
  ActivityDate: string;
  Priority?: string | null;
  IsHighPriority?: boolean | null;
  Status?: string | null;
  What?: NamedRef | null;
  Who?: NamedRef | null;
}

interface EventRecord {
  Id: string;
  Subject?: string | null;
  StartDateTime: string;
  EndDateTime: string;
  ActivityDate?: string | null;
  EndDate?: string | null;
  IsAllDayEvent?: boolean | null;
  Location?: string | null;
  What?: NamedRef | null;
  Who?: NamedRef | null;
}

function relatedName(r: { What?: NamedRef | null; Who?: NamedRef | null }): string | undefined {
  return r.What?.Name || r.Who?.Name || undefined;
}

export function toTask(r: TaskRecord): MyDayTask {
  return {
    kind: "task",
    id: r.Id,
    subject: r.Subject?.trim() || "(No subject)",
    activityDate: r.ActivityDate,
    priority: r.Priority || undefined,
    isHighPriority: r.IsHighPriority === true || r.Priority === "High",
    status: r.Status || undefined,
    relatedName: relatedName(r),
  };
}

export function toEvent(r: EventRecord): MyDayEvent {
  return {
    kind: "event",
    id: r.Id,
    subject: r.Subject?.trim() || "(No subject)",
    isAllDay: r.IsAllDayEvent === true,
    start: r.StartDateTime,
    end: r.EndDateTime,
    startDate: r.ActivityDate || undefined,
    endDate: r.EndDate || undefined,
    location: r.Location?.trim() || undefined,
    relatedName: relatedName(r),
  };
}

/** Load the user's day. Throws only if both queries fail (or connecting fails). */
export async function getMyDay(target: string, username: string): Promise<MyDay> {
  const conn = await connect(target);
  const userId = await withTimeout(getCurrentUserId(target, username), USER_ID_TIMEOUT_MS, "Looking up your user");

  const [tasksResult, eventsResult] = await Promise.allSettled([
    withTimeout(conn.query<TaskRecord>(buildTasksQuery(userId)), QUERY_TIMEOUT_MS, "Tasks query"),
    withTimeout(conn.query<EventRecord>(buildEventsQuery(userId)), QUERY_TIMEOUT_MS, "Events query"),
  ]);

  if (tasksResult.status === "rejected" && eventsResult.status === "rejected") {
    throw tasksResult.reason;
  }

  const taskRecords = tasksResult.status === "fulfilled" ? tasksResult.value.records : [];
  const eventRecords = eventsResult.status === "fulfilled" ? eventsResult.value.records : [];
  return {
    tasks: taskRecords.map(toTask),
    events: eventRecords.map(toEvent),
    tasksTruncated: taskRecords.length >= TASK_LIMIT,
    eventsTruncated: eventRecords.length >= EVENT_LIMIT,
    tasksError: tasksResult.status === "rejected" ? errorText(tasksResult.reason) : undefined,
    eventsError: eventsResult.status === "rejected" ? errorText(eventsResult.reason) : undefined,
  };
}

// ---------- Dates ----------

/** Day number (days since 1970-01-01) of a YYYY-MM-DD string, with no time zone shift. */
export function dayNumberFromIsoDate(date: string): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return undefined;
  return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000);
}

/** Day number of the local calendar date of `now`. */
export function localDayNumber(now: Date = new Date()): number {
  return Math.round(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
}

/**
 * Whole days a task is overdue, compared with today's local date. 0 for due today, and also 0 when the
 * due date is "ahead" of local today (Salesforce's TODAY is in the user's Salesforce time zone, which can be a day
 * ahead of this machine's).
 */
export function daysOverdue(activityDate: string, now: Date = new Date()): number {
  const due = dayNumberFromIsoDate(activityDate);
  if (due === undefined) return 0;
  return Math.max(0, localDayNumber(now) - due);
}

// ---------- Ordering ----------

export interface MyDayGroups {
  overdue: MyDayTask[];
  events: MyDayEvent[];
  dueToday: MyDayTask[];
}

function byPriorityThenSubject(a: MyDayTask, b: MyDayTask): number {
  if (a.isHighPriority !== b.isHighPriority) return a.isHighPriority ? -1 : 1;
  return a.subject.localeCompare(b.subject);
}

/**
 * Overdue tasks (oldest first, high priority first within a day), then events (all-day first, then by start
 * time), then tasks due today (high priority first).
 */
export function groupMyDay(day: Pick<MyDay, "tasks" | "events">, now: Date = new Date()): MyDayGroups {
  const overdue = day.tasks
    .filter((t) => daysOverdue(t.activityDate, now) > 0)
    .sort((a, b) => a.activityDate.localeCompare(b.activityDate) || byPriorityThenSubject(a, b));
  const dueToday = day.tasks.filter((t) => daysOverdue(t.activityDate, now) === 0).sort(byPriorityThenSubject);
  const events = [...day.events].sort((a, b) => {
    if (a.isAllDay !== b.isAllDay) return a.isAllDay ? -1 : 1;
    return Date.parse(a.start) - Date.parse(b.start);
  });
  return { overdue, events, dueToday };
}

// ---------- Mark Complete (the one write) ----------

interface ClosedStatusCache {
  value: string;
  fetchedAt: number;
}

interface TaskStatusRecord {
  ApiName?: string | null;
  MasterLabel?: string | null;
  IsDefault?: boolean | null;
  SortOrder?: number | null;
}

/** Pick the org's closed Task status: the default one if it's closed, else the first by sort order. */
export function pickClosedStatus(records: TaskStatusRecord[]): string | undefined {
  const chosen = records.find((r) => r.IsDefault) ?? records[0];
  return chosen?.ApiName || chosen?.MasterLabel || undefined;
}

/**
 * The API value to set Task.Status to when closing a task. Cached per username for 7 days
 * (`my-day:closed-status:<username>`). Only called from an action, never while loading.
 */
export async function getClosedTaskStatus(target: string, username: string): Promise<string> {
  const key = `${CLOSED_STATUS_CACHE_PREFIX}${username}`;
  const raw = await LocalStorage.getItem<string>(key);
  if (raw) {
    try {
      const cached = JSON.parse(raw) as ClosedStatusCache;
      if (cached.value && Date.now() - cached.fetchedAt < CLOSED_STATUS_TTL_MS) return cached.value;
    } catch {
      // Ignore a bad cache entry and fetch again.
    }
  }

  const conn = await connect(target);
  const result = await withTimeout(
    conn.query<TaskStatusRecord>(
      "SELECT ApiName, MasterLabel, IsDefault, SortOrder FROM TaskStatus WHERE IsClosed = true ORDER BY SortOrder",
    ),
    QUERY_TIMEOUT_MS,
    "Task status lookup",
  );
  const value = pickClosedStatus(result.records);
  if (!value) throw new Error("This org has no closed Task status");
  await LocalStorage.setItem(key, JSON.stringify({ value, fetchedAt: Date.now() } satisfies ClosedStatusCache));
  return value;
}

/** Close a task by setting its Status to the org's closed status. */
export async function markTaskComplete(target: string, username: string, taskId: string): Promise<void> {
  if (!isSalesforceId(taskId)) throw new Error("Invalid task ID");
  const status = await getClosedTaskStatus(target, username);
  const conn = await connect(target);
  const result = await withTimeout(
    conn.sobject("Task").update({ Id: taskId, Status: status }),
    QUERY_TIMEOUT_MS,
    "Updating the task",
  );
  const outcome = Array.isArray(result) ? result[0] : result;
  if (!outcome?.success) {
    const errors = (outcome as { errors?: Array<{ message?: string } | string> } | undefined)?.errors ?? [];
    const message = errors
      .map((e) => (typeof e === "string" ? e : e.message))
      .filter(Boolean)
      .join("; ");
    throw new Error(message || "Salesforce didn't accept the update");
  }
}
