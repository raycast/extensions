import { getApplications, open, showToast, Toast } from "@raycast/api";
import { request, Todo } from "./api";
import { Row } from "./data";

export const APP_BUNDLE_ID = "app.init.tasks";
export const WEB_URL = "https://app.inittasks.com";

let appInstalled: Promise<boolean> | undefined;

/** Whether the init.Tasks app is on this Mac, checked once per run. */
export function hasApp(): Promise<boolean> {
  appInstalled ??= getApplications()
    .then((apps) => apps.some((app) => app.bundleId === APP_BUNDLE_ID))
    .catch(() => false);
  return appInstalled;
}

/** A repeating task's date is addressed as `<series id>@<date>`. */
function linkId(row: Row): string {
  return row.occurrenceDate ? `${row.todo.id}@${row.occurrenceDate}` : row.todo.id;
}

export function appUrl(row: Row): string {
  return `inittasks://task/${encodeURIComponent(row.todo.id)}${row.occurrenceDate ? `@${row.occurrenceDate}` : ""}`;
}

export function webUrl(row: Row): string {
  return `${WEB_URL}/today/t/${encodeURIComponent(linkId(row)).replace(/%40/g, "@")}`;
}

export async function openTask(row: Row) {
  await open((await hasApp()) ? appUrl(row) : webUrl(row));
}

/** Which date of a repeating task a write is about. */
function dateOf(row: Row): Record<string, string> {
  if (!row.todo.recurrenceRule) return {};
  return row.occurrenceDate ? { scope: "this", occurrenceDate: row.occurrenceDate } : { scope: "this" };
}

async function run(title: string, done: string, write: () => Promise<unknown>, onChange?: () => void) {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    await write();
    toast.style = Toast.Style.Success;
    toast.title = done;
    onChange?.();
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Couldn't do that";
    toast.message = error instanceof Error ? error.message : String(error);
  }
}

const path = (todo: Todo, action = "") => `/todos/${encodeURIComponent(todo.id)}${action}`;

export function complete(row: Row, onChange?: () => void) {
  const body = row.occurrenceDate ? { occurrenceDate: row.occurrenceDate } : {};
  return run("Completing…", "Completed", () => request("POST", path(row.todo, "/complete"), { body }), onChange);
}

export function reopen(row: Row, onChange?: () => void) {
  return run("Reopening…", "Reopened", () => request("POST", path(row.todo, "/uncomplete"), { body: {} }), onChange);
}

export function schedule(row: Row, whenDate: string | null, label: string, onChange?: () => void) {
  return run(
    "Moving…",
    `Moved to ${label}`,
    () => request("PATCH", path(row.todo), { body: { whenDate, ...dateOf(row) } }),
    onChange,
  );
}

export function setDeadline(row: Row, deadline: string | null, onChange?: () => void) {
  return run(
    "Saving…",
    deadline ? "Deadline set" : "Deadline removed",
    () => request("PATCH", path(row.todo), { body: { deadline, ...dateOf(row) } }),
    onChange,
  );
}

export function someday(row: Row, onChange?: () => void) {
  return run(
    "Moving…",
    "Moved to Someday",
    () => request("POST", path(row.todo, "/someday"), { body: dateOf(row) }),
    onChange,
  );
}

export function anytime(row: Row, onChange?: () => void) {
  return run(
    "Moving…",
    "Moved to Anytime",
    () => request("POST", path(row.todo, "/anytime"), { body: dateOf(row) }),
    onChange,
  );
}

export function trash(row: Row, onChange?: () => void) {
  return run(
    "Moving to Trash…",
    "Moved to Trash",
    () => request("POST", path(row.todo, "/trash"), { body: dateOf(row) }),
    onChange,
  );
}
