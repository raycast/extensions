/**
 * Sunsama operations over the official MCP server (tools + resources).
 * Auth/transport live in `mcp.ts`; this module maps MCP JSON to UI types.
 */
import { LocalStorage } from "@raycast/api";
import {
  CHANNELS_KEY,
  DEFAULT_CHANNEL_KEY,
  LAST_CHANNEL_KEY,
} from "./account-data";
import { AuthRequiredError, RateLimitError } from "./errors";
import {
  callTool,
  callToolJson,
  clearIfSignedOut,
  connectedSession,
  isCurrentSession,
  readResourceJson,
  readSignedIn,
} from "./mcp";
import { parseDuration } from "./time";
import { htmlToMarkdown } from "./notes";
import {
  Channel,
  CreateTaskInput,
  DailyPriority,
  Objective,
  Subtask,
  SubtaskInput,
  Task,
} from "./types";
import { isAfterDay, todayString } from "./date";
import { isPriority } from "./priority";
import { webUrl } from "./urls";
import { dedupeWeek, weekDays } from "./week";

// ---------------------------------------------------------------------------
// MCP wire shapes
// ---------------------------------------------------------------------------

interface McpSubtask {
  _id: string;
  title: string;
  completed: boolean;
  timeEstimate?: string; // human string, e.g. "1 hours and 30 minutes"
}

/** A calendar slot the task is projected onto, as Sunsama formats it. */
interface McpTimeEntry {
  startTime?: string; // e.g. "9:30 AM"
  endTime?: string;
  startDate?: string; // e.g. "2026-09-21 9:30 AM"
}

interface McpTask {
  _id: string;
  title: string;
  notes?: string; // HTML
  completed: boolean;
  timeEstimate?: string; // human string
  sortOrder?: number;
  /** The day the task is scheduled to, YYYY-MM-DD. */
  scheduledDate?: string;
  channel?: string;
  category?: string;
  subtasks?: McpSubtask[];
  integrationDetails?: {
    service?: string;
    url?: string;
    externalId?: string;
    /** Account the item lives under (e.g. a Google Tasks email). */
    displayIdentifier?: string;
  };
  /** Calendar-imported tasks name their source here instead. */
  importedFrom?: { service?: string };
  actualTimeSpent?: { total?: string };
  projectedTimeEntries?: McpTimeEntry[];
  createdAt?: string;
  lastModified?: string;
  /** Present on calendar-imported tasks; false = anchored to another day. */
  isScheduledOnPanelDate?: boolean;
  /** true = Parallel, false = Focused. */
  parallel?: boolean;
  dailyPriority?: string;
  dueDate?: string;
  objectiveId?: string;
}

interface ActiveTimer {
  taskId: string;
  subtaskId?: string;
  /** ISO start of the running session, when the server exposes one. */
  start?: string;
  /** How many timers split the time; 1 when this one runs alone. */
  share: number;
}

// ---------------------------------------------------------------------------
// Channels
// ---------------------------------------------------------------------------

async function searchChannelsRaw(
  searchText: string,
  extra: Record<string, unknown> = {},
): Promise<Channel[]> {
  const data = await callToolJson<{ channels?: Channel[] }>("search_channels", {
    searchText,
    numResults: 25,
    ...extra,
  });
  return data.channels ?? [];
}

const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");

/**
 * Run tasks a few at a time so a full sweep doesn't fire dozens at once.
 * `failure` is the last error when some failed, meaning `results` has gaps.
 */
async function inBatches<T>(
  tasks: Array<() => Promise<T[]>>,
  size = 6,
): Promise<{ results: T[][]; failure?: unknown }> {
  const results: T[][] = [];
  let failure: unknown;
  for (let i = 0; i < tasks.length; i += size) {
    // A single failed lookup shouldn't empty the picker, but being signed out
    // ends the sweep: carrying on would open the sign-in page.
    const batch = tasks.slice(i, i + size).map((run) =>
      run().catch((error): T[] => {
        if (error instanceof AuthRequiredError) throw error;
        failure = error;
        return [];
      }),
    );
    results.push(...(await Promise.all(batch)));
    // The rest would only be turned away too.
    if (failure instanceof RateLimitError) break;
  }
  return { results, failure };
}

/**
 * Store something about the account it came from, given the sign-in it was read
 * or chosen under. Refused once that sign-in is over, even if someone is signed
 * in again. Returns whether it was stored.
 */
async function saveForAccount(
  key: string,
  session: string | undefined,
  value: unknown,
): Promise<boolean> {
  const text = JSON.stringify({ session, value });
  if (!(await isCurrentSession(session))) return false;
  await LocalStorage.setItem(key, text);
  return true;
}

/** Read what `saveForAccount` stored, unless it is from another sign-in. */
async function readForAccount<T>(key: string): Promise<T | null> {
  const raw = await LocalStorage.getItem<string>(key);
  if (!raw) return null;
  try {
    // Earlier versions stored the value alone and kept it through a sign-out,
    // so there is no telling whose it is.
    const stored = JSON.parse(raw) as { session?: string; value?: T };
    if (stored.value === undefined) return null;
    return (await isCurrentSession(stored.session)) ? stored.value : null;
  } catch {
    return null;
  }
}

/**
 * Every channel and category, sorted by name.
 *
 * There is no list-all endpoint — `search_channels` is the only way in, it
 * ranks semantically, and it caps every answer at 25. No single query can
 * return a longer list, so this sweeps one query per letter: each returns a
 * different 25-item window, and merging them covers the whole set. Categories
 * are swept separately, and included in the result — Sunsama lets a task be
 * assigned straight to one ("Work", "My Stuff"), which is verified behaviour.
 * `failure` is set when some lookups failed, so channels may be missing.
 */
async function sweepAllChannels(): Promise<{
  channels: Channel[];
  failure?: unknown;
}> {
  const categories = await searchChannelsRaw("category", { isCategory: true });

  // Never send `isCategory: false` — pairing it with categoryStreamId makes
  // the server return an empty set for a query that otherwise matches fine.
  const { results, failure } = await inBatches([
    // Unscoped, so each window can span every category.
    ...LETTERS.map((letter) => () => searchChannelsRaw(letter)),
    // Scoped as well, so a large category still gets windows of its own
    // rather than competing with the rest for the same 25 slots.
    ...categories.flatMap((c) =>
      LETTERS.filter((_, i) => i % 3 === 0).map(
        (letter) => () => searchChannelsRaw(letter, { categoryStreamId: c.id }),
      ),
    ),
  ]);

  const byId = new Map<string, Channel>();
  for (const channel of [...categories, ...results.flat()]) {
    byId.set(channel.id, channel);
  }
  const channels = [...byId.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  return { channels, failure };
}

/**
 * The channel list.
 *
 * Building it costs dozens of requests, and channels rarely change, so the
 * sweep runs once and the result is stored. Every later read comes from
 * storage until `refreshChannels` is called. `allowPartial` settles for what
 * was found when some lookups fail. The pickers use it, since they also search
 * for what is typed, and repeating the sweep on every form would be worse.
 */
export async function loadChannels(allowPartial = false): Promise<Channel[]> {
  // Storage answers without connecting, which is where a logout from Raycast's
  // settings is otherwise noticed.
  await clearIfSignedOut();
  const stored = await readForAccount<Channel[]>(CHANNELS_KEY);
  return stored?.length ? stored : refreshChannels(allowPartial);
}

/** The sweep under way, shared by everything that asks under one sign-in. */
let sweeping:
  | {
      session: string | undefined;
      result: ReturnType<typeof sweepAllChannels>;
    }
  | undefined;

/**
 * Re-sweep the server and replace the stored list. Without `allowPartial`, a
 * sweep with failed lookups leaves it alone rather than drop channels.
 */
export async function refreshChannels(
  allowPartial = false,
): Promise<Channel[]> {
  const session = await connectedSession();
  // Checked as a whole, so a sign-out partway can't mix two accounts' channels.
  if (!sweeping || sweeping.session !== session) {
    sweeping = { session, result: readSignedIn(sweepAllChannels) };
  }
  const current = sweeping;
  const { channels, failure } = await current.result.finally(() => {
    if (sweeping === current) sweeping = undefined;
  });
  if (failure && !(allowPartial && channels.length > 0)) throw failure;
  if (!(await saveForAccount(CHANNELS_KEY, session, channels))) {
    throw new AuthRequiredError();
  }
  return channels;
}

/**
 * Ask the server about a specific query.
 *
 * The sweep is best-effort by nature: the search ranks semantically and only
 * ever returns 25, so a channel can fail to appear in any of the windows it
 * builds from. Searching what the user actually typed is the reliable way to
 * reach one — an exact name ranks first — so the pickers call this as you type
 * and merge whatever comes back.
 */
export async function searchChannels(
  query: string,
): Promise<{ channels: Channel[]; session: string | undefined }> {
  const text = query.trim();
  const session = await connectedSession();
  return {
    channels: text.length < 2 ? [] : await searchChannelsRaw(text),
    session,
  };
}

/** Add channels found under `session` to the stored list, so they stay. */
export async function rememberChannels(
  found: Channel[],
  session: string | undefined,
): Promise<void> {
  if (found.length === 0) return;
  const stored = await readForAccount<Channel[]>(CHANNELS_KEY);
  if (!stored) return; // Nothing swept yet; the first sweep will cover it.

  const byId = new Map(stored.map((c) => [c.id, c]));
  const before = byId.size;
  for (const channel of found) byId.set(channel.id, channel);
  if (byId.size === before) return; // Nothing new — leave storage alone.

  const merged = [...byId.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  await saveForAccount(CHANNELS_KEY, session, merged);
}

export interface DefaultChannel {
  id: string;
  name: string;
}

/**
 * The channel new tasks default to, chosen via the Set Default Channel command.
 *
 * This lives in LocalStorage rather than an extension preference because
 * Raycast preference dropdowns are declared statically in the manifest and
 * can't be populated from the channel list at runtime.
 */
export async function getDefaultChannel(): Promise<DefaultChannel | null> {
  return readForAccount<DefaultChannel>(DEFAULT_CHANNEL_KEY);
}

/** `session` is the sign-in whose channels the pick was made from. */
export async function setDefaultChannel(
  channel: DefaultChannel | null,
  session: string | undefined,
): Promise<void> {
  if (!(await saveForAccount(DEFAULT_CHANNEL_KEY, session, channel))) {
    throw new AuthRequiredError();
  }
}

/**
 * Record the channel a task was just created in, with when it happened.
 * `session` is the sign-in the channel was picked under.
 */
export async function rememberLastChannel(
  name: string,
  session: string | undefined,
): Promise<void> {
  if (!name) return;
  await saveForAccount(LAST_CHANNEL_KEY, session, { name, at: Date.now() });
}

/**
 * The channel last used to create a task, if that was within `withinMinutes`.
 * A window of 0 disables it entirely.
 */
export async function getRecentChannel(
  withinMinutes: number,
): Promise<string | null> {
  if (withinMinutes <= 0) return null;
  const last = await readForAccount<{ name: string; at: number }>(
    LAST_CHANNEL_KEY,
  );
  return last && Date.now() - last.at < withinMinutes * 60_000
    ? last.name
    : null;
}

// ---------------------------------------------------------------------------
// Projection
// ---------------------------------------------------------------------------

function minutes(human: string | undefined): number | undefined {
  const parsed = human ? parseDuration(human) : null;
  return parsed && parsed > 0 ? parsed : undefined;
}

/**
 * Extract the running timer from the active-timer resource. Observed shape:
 *
 *   {"hasActiveTimer": true, "activeTimer": {
 *      "taskId": "...", "taskTitle": "...", "startTime": "<ISO>",
 *      "subtaskId": "...", "subtaskTitle": "...",
 *      "theSubtaskNotTheTaskIsBeingTimed": true }}
 *
 * `subtaskId` is present only while a subtask is the thing being timed.
 * `sharedWithTimers` counts the timers splitting the time, this one included.
 */
function normalizeActiveTimer(raw: unknown): ActiveTimer | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const str = (k: string) =>
    typeof r[k] === "string" ? (r[k] as string) : undefined;
  const taskId = str("taskId");
  if (!taskId) return null;
  const startTime = str("startTime");
  return {
    taskId,
    subtaskId: str("subtaskId"),
    start:
      startTime && Number.isFinite(Date.parse(startTime))
        ? startTime
        : undefined,
    share: Math.max(1, Number(r.sharedWithTimers) || 1),
  };
}

/**
 * Every running timer. Parallel tasks can be timed together, so there may be
 * several. Fetched separately from the day's tasks so the list never waits on
 * it: it only decorates rows, and the day resource is by far the slower of the
 * two calls.
 */
export async function getActiveTimers(): Promise<ActiveTimer[]> {
  const data = await readResourceJson<{
    activeTimer?: unknown;
    activeTimers?: unknown[];
  }>("sunsama://active-timer");
  const raw = data.activeTimers ?? [data.activeTimer];
  return raw
    .map(normalizeActiveTimer)
    .filter((timer): timer is ActiveTimer => timer !== null);
}

/**
 * Fold the running timers into already-projected tasks. Kept out of the fetch
 * so the two requests can land independently.
 */
export function withActiveTimers(tasks: Task[], timers: ActiveTimer[]) {
  if (timers.length === 0) return tasks;
  return tasks.map((task) => {
    const running = timers.filter((timer) => timer.taskId === task.id);
    if (running.length === 0) return task;
    // Only tick when the server actually reports a session start, so the
    // elapsed display is never invented.
    return {
      ...task,
      isRunning: true,
      timerStart: running[0].start,
      timerShare: running[0].share,
      ownTimerRunning: running.some((timer) => !timer.subtaskId),
      subtasks: task.subtasks.map((s) => {
        const timer = running.find((t) => t.subtaskId === s.id);
        return timer ? { ...s, isRunning: true, timerStart: timer.start } : s;
      }),
    };
  });
}

function projectTask(t: McpTask): Task {
  const totalSeconds =
    (parseDuration(t.actualTimeSpent?.total ?? "") ?? 0) * 60;

  // Calendar slots in day order, shown as Sunsama formats them (e.g. "9:30 AM").
  const entries = (t.projectedTimeEntries ?? [])
    .filter((e): e is McpTimeEntry & { startTime: string } =>
      Boolean(e.startTime),
    )
    // An entry without a parsable date sorts first rather than poisoning the
    // comparison with NaN.
    .sort(
      (a, b) =>
        (Date.parse(a.startDate ?? "") || 0) -
        (Date.parse(b.startDate ?? "") || 0),
    );
  const startTime = entries[0]?.startTime;
  const timeSlots = entries.map((e) =>
    e.endTime ? `${e.startTime} – ${e.endTime}` : e.startTime,
  );

  const integration = t.integrationDetails;

  // Timer state is folded in later by `withActiveTimer`, once that separate
  // request lands.
  const subtasks: Subtask[] = (t.subtasks ?? []).map((s) => ({
    id: s._id,
    title: s.title,
    completed: s.completed,
    timeEstimate: minutes(s.timeEstimate),
    isRunning: false,
  }));

  return {
    id: t._id,
    title: t.title,
    notes: htmlToMarkdown(t.notes) || undefined,
    completed: t.completed,
    timeEstimate: minutes(t.timeEstimate),
    channelName: t.channel || undefined,
    category: t.category || undefined,
    integrationUrl: webUrl(integration?.url)?.href,
    integrationService: integration?.service,
    integrationId: integration?.externalId || undefined,
    integrationAccount: integration?.displayIdentifier || undefined,
    importedFrom: t.importedFrom?.service,
    subtasks,
    isRunning: false,
    trackedSeconds: totalSeconds,
    trackedAt: Date.now(),
    scheduledDate: t.scheduledDate,
    parallel: t.parallel === true,
    priority: isPriority(t.dailyPriority) ? t.dailyPriority : undefined,
    dueDate: t.dueDate?.match(/^\d{4}-\d{2}-\d{2}/)?.[0],
    objectiveId: t.objectiveId || undefined,
    ownTimerRunning: false,
    startTime,
    timeSlots,
    createdAt: t.createdAt,
    lastModified: t.lastModified,
  };
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export interface DayTasks {
  day: string; // YYYY-MM-DD
  /** The tasks to display, in the day's order. */
  tasks: Task[];
  /**
   * Every task id on the day in order, including the ones filtered out of
   * `tasks`. Reordering has to send the complete set or the omitted tasks get
   * relocated — see `reorderDay`.
   */
  allIds: string[];
}

export async function getTasksForDay(day: string): Promise<DayTasks> {
  const data = await readResourceJson<{ tasks?: McpTask[] }>(
    `sunsama://tasks/${day}`,
  );
  const ordered = (data.tasks ?? [])
    .slice()
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  return {
    day,
    // Two kinds of task come back that don't belong on this day, and both are
    // hidden rather than dropped — they stay in `allIds` so reordering doesn't
    // relocate them:
    //   - Calendar imports anchored elsewhere (the server rolls incomplete past
    //     events forward, but Sunsama keeps an event on its own day). An
    //     event's `scheduledDate` is its own day, so anything else is a
    //     rollover — `isScheduledOnPanelDate` alone missed events that arrived
    //     without the flag.
    //   - Tasks already moved to a later day. The day resource keeps returning
    //     those, so without this a task snoozed to tomorrow stays on today.
    //     Earlier days are kept on purpose: that's a rolled-over task.
    tasks: ordered
      .filter((t) => t.isScheduledOnPanelDate !== false)
      .filter(
        (t) =>
          !(
            t.importedFrom?.service &&
            t.scheduledDate &&
            t.scheduledDate !== day
          ),
      )
      .filter((t) => !(t.scheduledDate && isAfterDay(t.scheduledDate, day)))
      .map(projectTask),
    allIds: ordered.map((t) => t._id),
  };
}

/** The seven days from `start`, each task listed under one day only. */
export async function getTasksForWeek(start: string): Promise<DayTasks[]> {
  const days = await Promise.all(weekDays(start).map(getTasksForDay));
  return dedupeWeek(days, todayString());
}

/** Fetch a single task fresh (used by the subtasks view to stay in sync). */
export async function getTask(taskId: string): Promise<Task | null> {
  const data = await callToolJson<{ task?: McpTask } & McpTask>(
    "get_task_by_id",
    { taskId },
  );
  const t = data.task ?? (data._id ? data : undefined);
  return t ? projectTask(t) : null;
}

export interface CreatedTask {
  id?: string;
  title: string;
  /** Set when the server assigned a channel we didn't pass — the linked
   * item's board already maps to one, and channel prediction filled it in. */
  channel?: string;
}

/** Creates the task and returns its final title (the server sets one from a
 * linked item when no title was given) and, for a linked task created with no
 * channel, whichever channel Sunsama's own prediction assigned. */
export async function createTask(input: CreateTaskInput): Promise<CreatedTask> {
  const args: Record<string, unknown> = {
    day: input.day,
    position: input.position ?? "top",
  };
  // With a URL and no explicit title, Sunsama titles the task from the item.
  if (input.title?.trim()) args.title = input.title.trim();
  if (input.url) args.integrationUrl = input.url;
  if (input.notes) args.notes = input.notes;
  if (input.channel) args.channel = input.channel;
  if (typeof input.timeEstimate === "number")
    args.timeEstimate = input.timeEstimate;
  if (input.subtasks?.length)
    args.subtasks = input.subtasks.map((s) => ({ title: s.title }));
  if (input.parallel) args.parallel = true;
  if (input.priority) args.dailyPriority = input.priority;
  if (input.dueDate) args.dueDate = input.dueDate;
  if (input.objectiveId) args.objectiveId = input.objectiveId;

  const text = await callTool("create_task", args);
  // Best-effort: pull the created title/channel out of the JSON reply.
  try {
    const parsed = JSON.parse(text) as {
      task?: { _id?: string; title?: string; channel?: string };
      _id?: string;
      title?: string;
      channel?: string;
    };
    const id = parsed.task?._id ?? parsed._id;
    const title = parsed.task?.title ?? parsed.title;
    const channel = parsed.task?.channel ?? parsed.channel;
    if (title)
      return { id, title, channel: input.channel ? undefined : channel };
  } catch {
    // non-JSON reply — fall through
  }
  return { title: input.title?.trim() || input.url || "New task" };
}

export async function completeTask(taskId: string): Promise<void> {
  await callTool("mark_task_as_completed", {
    taskId,
    finishedDay: todayString(),
  });
}

export async function uncompleteTask(taskId: string): Promise<void> {
  await callTool("mark_task_as_incomplete", { taskId });
}

export async function deleteTask(taskId: string): Promise<void> {
  await callTool("delete_task", { taskId });
}

/** Move a task to another day (YYYY-MM-DD), or to the backlog when null. */
export async function rescheduleTask(
  taskId: string,
  day: string | null,
): Promise<void> {
  if (day) await callTool("move_task_to_day", { taskId, calendarDay: day });
  else await callTool("move_task_to_backlog", { taskId });
}

/**
 * Apply a day's order.
 *
 * `taskIds` must list **every** task on the day, not just the visible ones.
 * The server rewrites the whole day's sort orders from this list: ids that are
 * passed are laid out in the given order, and any task left out is pushed after
 * them. Sending a partial list therefore relocates the tasks it omits — a
 * one-id call was observed moving an unrelated task from first to last.
 */
export async function reorderDay(
  day: string,
  taskIds: string[],
): Promise<void> {
  await callTool("reorder_tasks", { calendarDay: day, taskIds });
}

// ---------------------------------------------------------------------------
// Edits
// ---------------------------------------------------------------------------

export async function editTitle(taskId: string, title: string): Promise<void> {
  await callTool("edit_task_title", { taskId, title });
}

/** Edit a task's notes/description as Markdown (replaces the whole body). */
export async function editNotes(
  taskId: string,
  markdown: string,
): Promise<void> {
  await callTool("edit_task_notes", { taskId, notes: markdown });
}

/** Set planned time in minutes for a task, or one of its subtasks. */
export async function setPlannedTime(
  taskId: string,
  minutes: number,
  subtaskId?: string,
): Promise<void> {
  const args: Record<string, unknown> = { taskId, timeEstimate: minutes };
  if (subtaskId) args.subtaskId = subtaskId;
  await callTool("edit_task_time_estimate", args);
}

/**
 * The requests that set a task's own planned time, in order. Sunsama derives
 * the task total from its subtasks whenever any of them carry an estimate, and
 * rejects a task-level estimate in that case, so those are cleared first.
 *
 * Returned as separate steps rather than run together: each is its own request
 * that persists on its own, and callers need to know how many landed if a
 * later one fails.
 */
export function plannedTimeSteps(
  taskId: string,
  minutes: number,
  subtaskIdsToClear: string[] = [],
): PlannedTimeStep[] {
  return [
    ...subtaskIdsToClear.map((id) => ({
      run: () => setPlannedTime(taskId, 0, id),
      clears: id,
    })),
    { run: () => setPlannedTime(taskId, minutes) },
  ];
}

/**
 * One request in a planned-time update. `clears` names the subtask this step
 * clears, so a caller tracking what has been applied can say which ones
 * actually went through rather than inferring it from position.
 */
export interface PlannedTimeStep {
  run: () => Promise<void>;
  clears?: string;
}

/** Subtask ids that carry their own planned time (these block a task-level estimate). */
export function subtasksWithPlannedTime(task: Task): string[] {
  return task.subtasks
    .filter((s) => (s.timeEstimate ?? 0) > 0)
    .map((s) => s.id);
}

/** Assign the task to a channel by name (closest match wins). */
export async function setChannel(
  taskId: string,
  channelName: string,
): Promise<void> {
  await callTool("add_task_to_channel", { taskId, channel: channelName });
}

/** Run a task alongside its Parallel neighbours, or Focused on its own. */
export async function setParallel(
  taskId: string,
  parallel: boolean,
): Promise<void> {
  await callTool("set_task_parallel", { taskId, parallel });
}

/** Set the priority for the task's day, or clear it with null. */
export async function setDailyPriority(
  taskId: string,
  dailyPriority: DailyPriority | null,
): Promise<void> {
  await callTool("set_daily_priority", { taskId, dailyPriority });
}

/** Set the deadline (YYYY-MM-DD), or clear it with null. */
export async function setDueDate(
  taskId: string,
  dueDate: string | null,
): Promise<void> {
  await callTool("edit_task_due_date", { taskId, dueDate });
}

/**
 * Log minutes already worked on a day, on top of what is tracked there.
 *
 * Returns Sunsama's reply. Time past the present moment is trimmed, and the
 * reply is the only place that says how much was kept.
 */
export async function addTrackedTime(
  taskId: string,
  day: string,
  minutes: number,
  subtaskId?: string,
): Promise<string> {
  const args: Record<string, unknown> = {
    taskId,
    action: "add_duration",
    day,
    minutes,
  };
  if (subtaskId) args.subtaskId = subtaskId;
  return callTool("edit_task_actual_time", args);
}

// ---------------------------------------------------------------------------
// Objectives
// ---------------------------------------------------------------------------

/** The objectives for the week holding `day`, in Sunsama's order. */
export async function getObjectives(day: string): Promise<Objective[]> {
  const data = await readResourceJson<{
    objectives?: Array<{
      _id: string;
      title: string;
      completed: boolean;
      position?: number;
      notes?: string;
    }>;
  }>(`sunsama://objectives/${day}`);
  return (data.objectives ?? [])
    .slice()
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((o) => ({
      id: o._id,
      title: o.title,
      completed: o.completed,
      // Task notes arrive as HTML; leave these alone if they're Markdown.
      notes:
        (/^\s*</.test(o.notes ?? "") ? htmlToMarkdown(o.notes) : o.notes) ||
        undefined,
    }));
}

/**
 * An objective's title from any week, for asking the user to confirm. Undefined
 * when it can't be read, so callers can fall back to what they were given.
 */
export async function getObjectiveTitle(
  objectiveId: string,
): Promise<string | undefined> {
  try {
    const data = await callToolJson<{
      objective?: { title?: string };
      title?: string;
    }>("get_objective", { objectiveId });
    return data.objective?.title ?? data.title;
  } catch {
    return undefined;
  }
}

export async function createObjective(input: {
  title: string;
  weekStartDay: string;
  notes?: string;
  channel?: string;
}): Promise<void> {
  const args: Record<string, unknown> = {
    title: input.title,
    weekStartDay: input.weekStartDay,
  };
  if (input.notes) args.notes = input.notes;
  if (input.channel) args.channel = input.channel;
  await callTool("create_weekly_objective", args);
}

export async function setObjectiveCompleted(
  objectiveId: string,
  completed: boolean,
): Promise<void> {
  await callTool(
    completed ? "mark_objective_as_completed" : "mark_objective_as_incomplete",
    { objectiveId },
  );
}

/** Link a task to an objective, or unlink it with null. */
export async function alignWithObjective(
  taskId: string,
  objectiveId: string | null,
): Promise<void> {
  await callTool("align_task_with_objective", { taskId, objectiveId });
}

// ---------------------------------------------------------------------------
// Timers
// ---------------------------------------------------------------------------

export async function startTimer(
  taskId: string,
  subtaskId?: string,
): Promise<void> {
  const args: Record<string, unknown> = { taskId };
  if (subtaskId) args.subtaskId = subtaskId;
  await callTool("start_task_timer", args);
}

export async function stopTimer(
  taskId: string,
  subtaskId?: string,
): Promise<void> {
  const args: Record<string, unknown> = { taskId };
  if (subtaskId) args.subtaskId = subtaskId;
  await callTool("stop_task_timer", args);
}

// ---------------------------------------------------------------------------
// Subtasks
// ---------------------------------------------------------------------------

export async function addSubtasks(
  taskId: string,
  subtasks: SubtaskInput[],
): Promise<void> {
  await callTool("add_subtasks_to_task", {
    taskId,
    subtasks: subtasks.map((s) => ({ title: s.title })),
  });
}

export async function editSubtaskTitle(
  taskId: string,
  subtaskId: string,
  title: string,
): Promise<void> {
  await callTool("edit_subtask_title", { taskId, subtaskId, newTitle: title });
}

export async function completeSubtask(
  taskId: string,
  subtaskId: string,
): Promise<void> {
  await callTool("mark_subtask_as_completed", { taskId, subtaskId });
}

export async function uncompleteSubtask(
  taskId: string,
  subtaskId: string,
): Promise<void> {
  await callTool("mark_subtask_as_incomplete", { taskId, subtaskId });
}

export async function deleteSubtask(
  taskId: string,
  subtaskId: string,
): Promise<void> {
  await callTool("delete_subtask_from_task", { taskId, subtaskId });
}

/** Turn a subtask into a task of its own, keeping its tracked time. */
export async function convertSubtaskToTask(
  taskId: string,
  subtaskId: string,
): Promise<void> {
  await callTool("convert_subtask_to_task", { taskId, subtaskId });
}
