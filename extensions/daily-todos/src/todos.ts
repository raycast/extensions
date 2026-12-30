/** Pure todo logic: no Raycast imports, so it can be unit tested with plain Node. */

export type Comment = {
  id: string;
  text: string;
  createdAt: string; // ISO timestamp
};

export type Todo = {
  id: string;
  title: string;
  day: string; // local day it was added, YYYY-MM-DD. Never changes when the todo rolls over.
  createdAt: string; // ISO timestamp
  completedAt?: string; // ISO timestamp, missing while the todo is open
  comments: Comment[];
};

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Whole calendar days between two day keys. Uses UTC so clock changes can't skew it. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** How many days an open todo has been carried forward. */
export function rolledOverDays(todo: Todo, today: string): number {
  return todo.completedAt ? 0 : Math.max(0, daysBetween(todo.day, today));
}

function completedDay(todo: Todo): string | undefined {
  return todo.completedAt ? dayKey(new Date(todo.completedAt)) : undefined;
}

/**
 * Rollover happens here: every open todo belongs to today, whichever day it was added.
 * Nothing has to run at midnight, so days when Raycast or the computer was off are handled too.
 */
export function todayView(todos: Todo[], today: string) {
  const open = todos.filter((t) => !t.completedAt).toSorted((a, b) => a.createdAt.localeCompare(b.createdAt));
  return {
    rolledOver: open.filter((t) => rolledOverDays(t, today) > 0),
    added: open.filter((t) => rolledOverDays(t, today) === 0),
    done: todos.filter((t) => completedDay(t) === today).toSorted(newestCompletedFirst),
  };
}

/** Todos completed before today, grouped by the day they were completed, newest first. */
export function historyView(todos: Todo[], today: string): { day: string; todos: Todo[] }[] {
  const groups = new Map<string, Todo[]>();
  for (const todo of todos.toSorted(newestCompletedFirst)) {
    const day = completedDay(todo);
    if (!day || day >= today) continue;
    groups.set(day, [...(groups.get(day) ?? []), todo]);
  }
  return [...groups].map(([day, items]) => ({ day, todos: items }));
}

function newestCompletedFirst(a: Todo, b: Todo): number {
  return (b.completedAt ?? "").localeCompare(a.completedAt ?? "");
}
