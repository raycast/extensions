import { Container, InboxItem, listAll, profile, request, Tag, Todo } from "./api";

/** A local calendar day as yyyy-MM-dd. */
export function isoDay(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return isoDay(new Date(y, m - 1, d + days));
}

export function timeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** "Today", "Tomorrow", a weekday this week, or a short date. */
export function dayLabel(day: string, today = isoDay()): string {
  if (day === today) return "Today";
  if (day === addDays(today, 1)) return "Tomorrow";
  if (day === addDays(today, -1)) return "Yesterday";
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const inAWeek = day > today && day <= addDays(today, 6);
  if (inAWeek) return date.toLocaleDateString(undefined, { weekday: "long" });
  const sameYear = y === new Date().getFullYear();
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: sameYear ? undefined : "numeric" });
}

function viewQuery() {
  return { today: isoDay(), tz: timeZone(), profile: profile() };
}

/** A task as a list shows it. A repeating task's later date has no row of its own, so it carries its series' row. */
export type Row = { key: string; todo: Todo; occurrenceDate?: string };

export type Section = { title: string; rows: Row[] };

function byId(todos: Todo[]): Map<string, Todo> {
  return new Map(todos.map((todo) => [todo.id, todo]));
}

function pick(ids: string[], todos: Map<string, Todo>): Row[] {
  return ids.flatMap((id) => {
    const todo = todos.get(id);
    return todo ? [{ key: id, todo }] : [];
  });
}

/** Reads rows that weren't in the lists already fetched, one at a time. */
async function fill(ids: string[], todos: Map<string, Todo>) {
  for (const id of ids) {
    if (todos.has(id)) continue;
    try {
      todos.set(id, await request<Todo>("GET", `/todos/${encodeURIComponent(id)}`));
    } catch {
      // Gone since the view was read.
    }
  }
}

type TodayView = { overdue: string[]; fromEarlier: string[]; todayItems: string[]; doneToday: string[] };

export async function loadToday(): Promise<Section[]> {
  const today = isoDay();
  const view = await request<TodayView>("GET", "/views/today", { query: viewQuery() });
  const p = profile();
  const scheduled = await listAll<Todo>("/todos", { status: "open", when_to: today, profile: p });
  const due = await listAll<Todo>("/todos", { status: "open", deadline_to: today, profile: p });
  const todos = byId([...scheduled, ...due]);
  await fill([...view.overdue, ...view.fromEarlier, ...view.todayItems], todos);
  return [
    { title: "Overdue", rows: pick(view.overdue, todos) },
    { title: "From Earlier", rows: pick(view.fromEarlier, todos) },
    { title: "Today", rows: pick(view.todayItems, todos) },
  ].filter((section) => section.rows.length > 0);
}

type PlannedView = {
  plannedDays: { date: string; items: string[] }[];
  plannedLater: { date: string; items: string[] }[];
  plannedOccurrences: { date: string; seriesId: string }[];
};

export async function loadUpcoming(): Promise<Section[]> {
  const today = isoDay();
  const view = await request<PlannedView>("GET", "/views/upcoming", { query: viewQuery() });
  const todos = byId(
    await listAll<Todo>("/todos", { status: "open", when_from: addDays(today, 1), profile: profile() }),
  );
  const buckets = [...view.plannedDays, ...view.plannedLater];
  await fill(
    [...buckets.flatMap((bucket) => bucket.items), ...new Set(view.plannedOccurrences.map((o) => o.seriesId))],
    todos,
  );

  const days = new Map<string, Row[]>();
  for (const bucket of buckets) days.set(bucket.date, pick(bucket.items, todos));
  for (const occurrence of view.plannedOccurrences) {
    const series = todos.get(occurrence.seriesId);
    if (!series) continue;
    const rows = days.get(occurrence.date) ?? [];
    rows.push({ key: `${series.id}@${occurrence.date}`, todo: series, occurrenceDate: occurrence.date });
    days.set(occurrence.date, rows);
  }
  return [...days.entries()]
    .filter(([, rows]) => rows.length > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, rows]) => ({ title: dayLabel(day, today), rows }));
}

type InboxView = { unsortedTodos: string[]; inboxCaptures: string[] };

export type Inbox = { captures: InboxItem[]; todos: Row[] };

export async function loadInbox(): Promise<Inbox> {
  const view = await request<InboxView>("GET", "/views/inbox", { query: viewQuery() });
  const captures = new Map((await listAll<InboxItem>("/inbox", { profile: profile() })).map((item) => [item.id, item]));
  const todos = new Map<string, Todo>();
  await fill(view.unsortedTodos, todos);
  return {
    captures: view.inboxCaptures.flatMap((id) => (captures.has(id) ? [captures.get(id)!] : [])),
    todos: pick(view.unsortedTodos, todos),
  };
}

// The containers and tags lists include rows in the trash.
export async function loadContainers(): Promise<Container[]> {
  const containers = await listAll<Container>("/containers", { profile: profile() });
  return containers.filter((c) => !c.trashedAt);
}

export async function loadTags(): Promise<Tag[]> {
  const tags = await listAll<Tag>("/tags", { profile: profile() });
  return tags.filter((t) => !t.trashedAt);
}

export async function loadProjectTodos(projectId: string): Promise<Todo[]> {
  return listAll<Todo>("/todos", { parent_id: projectId, status: "open", group_by: "heading" });
}

/** "Area / Project" for a container, for showing where a task lives. */
export function containerPath(id: string | null, containers: Map<string, Container>): string | undefined {
  const names: string[] = [];
  let current = id ? containers.get(id) : undefined;
  while (current && names.length < 4) {
    names.unshift(current.name);
    current = current.parentId ? containers.get(current.parentId) : undefined;
  }
  return names.length > 0 ? names.join(" / ") : undefined;
}

export function containersById(containers: Container[] | undefined): Map<string, Container> {
  return new Map((containers ?? []).map((c) => [c.id, c]));
}

/** Active projects, subprojects and areas, in a stable order for a dropdown. */
export function openContainers(containers: Container[] | undefined): Container[] {
  const map = containersById(containers);
  return (containers ?? [])
    .filter((c) => c.status === "active")
    .sort((a, b) => (containerPath(a.id, map) ?? "").localeCompare(containerPath(b.id, map) ?? ""));
}
