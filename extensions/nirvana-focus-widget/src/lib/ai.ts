import type { Changes, Task } from "./model";

export type Capture = {
  title: string;
  area?: string;
  list?: "inbox" | "next" | "later" | "someday";
  note?: string;
  start?: string;
  deadline?: string;
  reminder?: string;
  focus?: boolean;
};

function day(value?: string) {
  if (
    !value ||
    !/^\d{4}-\d\d-\d\d$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    throw new Error("Use a valid YYYY-MM-DD date.");
  return value;
}

function reminderTime(value?: string) {
  if (
    !value ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(value) ||
    !(Date.parse(value) > Date.now())
  )
    throw new Error("Use a future ISO reminder with a UTC offset.");
  day(value.slice(0, 10));
  return value;
}

export function capture(input: Capture, defaultArea?: string) {
  const name = input.title.trim();
  if (!name) throw new Error("Enter a task title.");
  if (input.list !== undefined && !["inbox", "next", "later", "someday"].includes(input.list))
    throw new Error("Unsupported list.");
  if (input.start !== undefined && (input.focus || input.list))
    throw new Error("Scheduling sets the list and removes manual Focus. Omit list and focus.");
  const area = input.area === undefined ? defaultArea?.trim() : input.area.trim();
  const changes: Changes = { name, state: input.list ?? (input.focus ? "next" : "inbox") };
  if (area) changes.tags = [area];
  if (input.note?.trim()) changes.note = input.note;
  if (input.start !== undefined) {
    changes.state = "scheduled";
    changes.startdate = day(input.start);
  }
  if (input.deadline !== undefined) changes.duedate = day(input.deadline);
  if (input.reminder !== undefined) changes.reminder = reminderTime(input.reminder);
  if (input.focus) changes.starred = true;
  return { area, changes };
}

export function taskChange(action: string, value?: string): Changes {
  switch (action) {
    case "complete":
      return { completed: true };
    case "reopen":
      return { completed: false };
    case "focus":
      return { starred: true };
    case "unfocus":
      return { starred: false };
    case "schedule":
      return { state: "scheduled", startdate: day(value), starred: false };
    case "deadline":
      return { duedate: day(value) };
    case "remind":
      return { reminder: reminderTime(value) };
    case "rename":
      if (!value?.trim()) throw new Error("A new title is required.");
      return { name: value.trim() };
    case "trash":
    case "next":
    case "later":
    case "someday":
      return { state: action };
    default:
      throw new Error("Unsupported change.");
  }
}

export function target(tasks: Task[], id: string, title: string, reopen: boolean) {
  const task = tasks.find(
    (t) =>
      t.id === id &&
      t.name === title &&
      t.type === "task" &&
      t.done === reopen &&
      !t.cancelled &&
      t.list !== "trash" &&
      t.status !== "trash" &&
      t.list !== "recurring",
  );
  if (!task) throw new Error("Task changed or unavailable. Search again before updating.");
  return task;
}

export function changeInfo(changes: Changes) {
  return [
    { name: "Title", value: changes.name },
    { name: "Area", value: changes.tags?.join(", ") },
    { name: "List", value: changes.state },
    { name: "Start", value: changes.startdate },
    { name: "Deadline", value: changes.duedate },
    { name: "Reminder", value: changes.reminder },
    { name: "Starred", value: changes.starred === undefined ? undefined : changes.starred ? "Yes" : "No" },
    {
      name: "Completed",
      value: changes.completed === undefined ? undefined : changes.completed ? "Yes" : "No",
    },
    { name: "Note", value: changes.note },
  ].filter((row) => row.value !== undefined);
}
