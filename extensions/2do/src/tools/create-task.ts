import { actionValueError, List, newTaskValues, repeatValueError, saveTask, Task, toDate, twoDo, ymd } from "../2do";
import { taskSummary } from "../task-summary";

type Input = {
  /** The task's title. */
  title: string;
  /** Plain-text notes. */
  notes?: string;
  /** The `listId` of the list to add to, from get-lists-and-tags. Defaults to Inbox. */
  listId?: string;
  /**
   * The ID of the project or checklist to add this task to, as an item. Get it from get-tasks, or from
   * create-task's result when you just created it. Takes the place of `listId`.
   */
  parentTaskId?: string;
  /** "project" or "checklist" to create one, then add its items with `parentTaskId`. Defaults to "normal". */
  type?: "normal" | "project" | "checklist";
  /** Local start date as yyyy-MM-dd. Checklist items can't have one. */
  startDate?: string;
  /** Local 24-hour start time as HH:mm. Needs `startDate`. */
  startTime?: string;
  /** Local due date as yyyy-MM-dd. Checklist items can't have one. */
  dueDate?: string;
  /** Local 24-hour due time as HH:mm. Needs `dueDate`. */
  dueTime?: string;
  /** Only set this when the user mentions priority or urgency. */
  priority?: "low" | "medium" | "high";
  /** Only set this when the user asks to star the task. */
  starred?: boolean;
  /** The `tagId`s of existing tags, from get-lists-and-tags. */
  tagIds?: string[];
  /** Names of tags to create. Only for tags the user asked for that get-lists-and-tags doesn't return. */
  newTags?: string[];
  /** The task's one-tap action. Only set this when the user gives a link, phone number, email, or place. */
  action?: {
    /** "url" opens a link, "visit" opens a place in Maps, and "google" searches the web. */
    type: "url" | "call" | "message" | "mail" | "visit" | "google";
    /** The full URL, phone number, email address, place, or search terms. */
    value: string;
  };
  /**
   * Only set this when the user asks for a repeating task. It starts today if it has no start or due date,
   * so for a repeat on certain days, also set `startDate` to the first matching day.
   */
  repeat?: {
    /** Use "custom" with `interval` and `unit` for rules like every 3 days. */
    frequency: "daily" | "weekdays" | "weekly" | "monthly" | "yearly" | "custom";
    /** For "custom": how many units between repeats, 1 to 999. */
    interval?: number;
    /** For "custom": the unit `interval` counts. */
    unit?: "day" | "week" | "month" | "year";
    /** For "weekly": the days it repeats on. */
    weekdays?: ("monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday")[];
    /** For "monthly" on a certain weekday, like the second Tuesday: 1 to 5, or -1 for the last. Needs `weekday`. */
    ordinal?: number;
    /** For "monthly" with `ordinal`: the weekday. */
    weekday?: "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";
    /** "completion" counts from when the task is completed. Defaults to "due_date". */
    basedOn?: "due_date" | "completion";
    /** Stop after this many times, 1 to 99. */
    endAfterCount?: number;
    /** Stop on this local date, as yyyy-MM-dd. */
    endDate?: string;
  };
};

// AI can send dates that don't exist, which JavaScript would roll over or turn into NaN.
function parseDate(name: string, date?: string, time?: string) {
  if (!date) {
    if (time) throw new Error(`${name} time needs a ${name} date.`);
    return null;
  }
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(date) ? toDate(date) : null;
  if (!parsed || ymd(parsed) !== date)
    throw new Error(`${name} date "${date}" isn't a real date in yyyy-MM-dd format.`);
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    throw new Error(`${name} time "${time}" isn't a 24-hour HH:mm time.`);
  return toDate(date, time);
}

function repeatFields(r: Input["repeat"]) {
  if (!r) return {};
  const interval = String(r.interval ?? "");
  const count = String(r.endAfterCount ?? "");
  const intervalError = r.frequency === "custom" && repeatValueError("interval", interval);
  if (intervalError) throw new Error(`Repeat interval: ${intervalError}.`);
  if (r.frequency === "custom" && !r.unit) throw new Error("A custom repeat needs a unit.");
  if (r.frequency === "monthly" && (r.ordinal === undefined) !== (r.weekday === undefined))
    throw new Error("A monthly repeat on a weekday needs both ordinal and weekday.");
  if (r.ordinal !== undefined && ![1, 2, 3, 4, 5, -1].includes(r.ordinal))
    throw new Error("Repeat ordinal must be 1 to 5, or -1 for the last.");
  if (r.endAfterCount !== undefined && r.endDate)
    throw new Error("A repeat can end after a count or on a date, not both.");
  const countError = r.endAfterCount !== undefined && repeatValueError("count", count);
  if (countError) throw new Error(`Repeat count: ${countError}.`);
  return {
    is_repeating: true,
    repeat: r.frequency,
    repeat_interval: interval,
    repeat_unit: r.unit,
    repeat_days: r.weekdays,
    repeat_ordinal: r.ordinal === undefined ? "" : String(r.ordinal),
    repeat_weekday: r.weekday,
    repeat_from: r.basedOn ?? "due_date",
    repeat_end: r.endDate ? "on_date" : r.endAfterCount !== undefined ? "after_count" : "never",
    repeat_count: count,
    repeat_until: parseDate("Repeat end", r.endDate),
  };
}

async function inboxId() {
  const { list } = await twoDo<{ list: List[] }>("list_lists");
  const inbox = list.find((l) => !l.archived && l.title.toLowerCase() === "inbox");
  if (!inbox) throw new Error("No list named Inbox. Pass the listId of a list from get-lists-and-tags.");
  return inbox.list_id;
}

/**
 * Create one task, project, or checklist in 2Do, or one item inside a project or checklist.
 */
export default async function (input: Input) {
  const title = input.title?.trim();
  if (!title) throw new Error("A task needs a title.");
  const start = parseDate("Start", input.startDate, input.startTime);
  const due = parseDate("Due", input.dueDate, input.dueTime);
  const repeat = repeatFields(input.repeat);
  const actionError = actionValueError(input.action?.type, input.action?.value);
  if (actionError) throw new Error(`Action value: ${actionError}.`);

  if (input.parentTaskId) {
    if (input.type && input.type !== "normal")
      throw new Error("A project or checklist can't go inside another one. Add it to a list instead.");
    // 2Do turns a normal task into a project when it's given an item, so that is refused here.
    const { task: parent } = await twoDo<{ task: Task }>("get_task", { task_id: input.parentTaskId });
    if (parent.task_type === "normal") throw new Error(`"${parent.title}" isn't a project or checklist.`);
    if (parent.task_type === "checklist" && (start || due || input.repeat))
      throw new Error(
        "Checklist items can't have dates or repeat. Leave those out, or put the dates on the checklist.",
      );
  }

  const created = await saveTask({
    ...newTaskValues(),
    title,
    notes: input.notes ?? "",
    list_id: input.parentTaskId ? "" : input.listId || (await inboxId()),
    parent_id: input.parentTaskId ?? "",
    task_type: input.type ?? "normal",
    start,
    due,
    priority: input.priority ?? "none",
    starred: input.starred ?? false,
    tag_ids: input.tagIds ?? [],
    new_tags: input.newTags?.join(","),
    action_type: input.action?.type ?? "none",
    action_value: input.action?.value,
    ...repeat,
  });
  return created ? taskSummary(created) : { title };
}
