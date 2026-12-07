import { Action, type Tool } from "@raycast/api";
import { describeRecurrence, shownDate, toRemctlDue } from "./dates";
import { errorFrom, RemctlError, runRemctl } from "./remctl";
import { cachedSnapshot, fetchSnapshot, refreshMenuBar } from "./store";
import type { Reminder, ReminderList, Snapshot } from "./types";

type Confirmation = Awaited<ReturnType<Tool.Confirmation<unknown>>>;
type Info = { name: string; value?: string }[];

/**
 * Every write asks through Raycast's own confirmation, which offers "Always allow"
 * per tool. Deletions use the destructive style.
 */
export function confirmWrite(message: string, info: Info = []): Confirmation {
  return { message, info: info.filter((row) => row.value !== undefined && row.value !== "") };
}

export function confirmDestructive(message: string, info: Info = []): Confirmation {
  return {
    style: Action.Style.Destructive,
    message,
    info: info.filter((row) => row.value !== undefined && row.value !== ""),
  };
}

/** A small, model-friendly reminder: ids, dates as local `YYYY-MM-DD HH:MM`, no internals. */
export function compact(reminder: Reminder) {
  const date = shownDate(reminder);
  return {
    id: reminder.id,
    title: reminder.title,
    list: reminder.list,
    listId: reminder.listId,
    section: reminder.section,
    due: date ? toRemctlDue(date, reminder.allDay) : undefined,
    completed: reminder.completed || undefined,
    flagged: reminder.flagged || undefined,
    urgent: reminder.urgent || undefined,
    priority: reminder.priority === "none" ? undefined : reminder.priority,
    repeats: describeRecurrence(reminder.recurrence),
    notes: reminder.notes ? reminder.notes.slice(0, 600) : undefined,
    tags: reminder.tags?.length ? reminder.tags : undefined,
    links: reminder.links?.map((link) => link.url) ?? (reminder.url ? [reminder.url] : undefined),
    subtasks: reminder.subtaskCount || undefined,
    parentId: reminder.parentID,
    link: reminder.deepLink,
  };
}

/** Fresh data for the AI: never answer from a stale cache. */
export async function freshSnapshot(): Promise<Snapshot> {
  return fetchSnapshot();
}

const fold = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .toLowerCase();

/** Resolve a list the way RemCTL does: exact, case-insensitive, then ignoring emoji and punctuation. */
export function findList(lists: ReminderList[], target: { list?: string; listId?: number }) {
  if (target.listId !== undefined) return lists.find((list) => list.id === target.listId);
  if (!target.list) return undefined;
  const name = target.list.trim();
  for (const match of [
    (list: ReminderList) => list.title === name,
    (list: ReminderList) => list.title.toLowerCase() === name.toLowerCase(),
    (list: ReminderList) => fold(list.title) === fold(name),
  ]) {
    const found = lists.filter(match);
    if (found.length === 1) return found[0];
    if (found.length > 1)
      throw new RemctlError(
        `Several lists are named “${name}”: ids ${found.map((list) => list.id).join(", ")}. Pass listId.`,
      );
  }
  return undefined;
}

/** Titles for a confirmation, from the cache when possible. */
export function titlesFor(ids: number[]) {
  const items = cachedSnapshot()?.items ?? [];
  return ids.map((id) => {
    const found = items.find((item) => item.id === id);
    return found ? `${found.title}${found.list ? ` (${found.list})` : ""}` : `#${id}`;
  });
}

/**
 * Run a RemCTL write and hand its JSON to the model, errors included, so the
 * model can read codes like `invalid_due_date` and recover.
 */
export async function write(args: string[], input?: string): Promise<unknown> {
  const result = await runRemctl(args, { input });
  refreshMenuBar();
  if (result.exitCode === 0) return result.json ?? { status: "ok" };
  const error = (() => {
    try {
      return JSON.parse(result.stderr.trim().split("\n").pop() ?? "");
    } catch {
      return { message: result.stderr.trim() };
    }
  })();
  return { status: "error", ...(typeof result.json === "object" ? { result: result.json } : {}), error };
}

export async function read(args: string[]): Promise<unknown> {
  const result = await runRemctl(args);
  if (result.exitCode !== 0) throw errorFrom(result);
  return result.json;
}
