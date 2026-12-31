export type Task = {
  id: string;
  name: string;
  type: string;
  list?: string | null;
  status?: string;
  done: boolean;
  cancelled?: boolean;
  due?: string | null;
  start?: string | null;
  overdue?: boolean;
  in_focus: boolean;
  focus_reason?: string | null;
  areas: string[];
  contexts?: string[];
  people?: string[];
  waiting_for?: string | null;
  inherited?: string[];
  reminder?: string | null;
  completed_at?: string | null;
  project?: { id?: string; name?: string | null } | null;
  note?: { present: boolean; length: number; text?: string };
};
export type Tag = { name: string; count?: number };
export type Page = {
  ok: boolean;
  total: number;
  returned: number;
  has_more: boolean;
  next_cursor?: string | null;
  today?: string;
  groups: { label?: string; tasks: Task[] }[];
};
export type Snapshot = {
  preview?: boolean;
  canEdit?: boolean;
  tasks: Task[];
  areas: Tag[];
  contexts: Tag[];
  people: Tag[];
  today: string;
};
export const ALL = "__all__",
  UNASSIGNED = "__unassigned__";
export const lists = [
  "focus",
  "next",
  "waiting",
  "inbox",
  "scheduled",
  "later",
  "someday",
  "projects",
  "reference",
  "all",
  "search",
  "deadlines",
  "overdue",
  "completed",
  "trash",
] as const;
export type View = (typeof lists)[number];
export type Config = { view: View; area: string; tagKind: "context" | "person" | "none"; tag: string };
export type Display = {
  openWith?: "raycast" | "app" | "web";
  showSummary?: boolean;
  showArea?: boolean;
  showTags?: boolean;
  showProject?: boolean;
  showDates?: boolean;
  showWaiting?: boolean;
  maxItems?: string;
  sort?: string;
};
export const defaults = (view: View = "focus"): Config => ({ view, area: ALL, tagKind: "none", tag: "" });
export function validConfig(input: unknown, fallback: Config): Config {
  if (!input || typeof input !== "object") return fallback;
  const c = input as Partial<Config>;
  return {
    view: lists.includes(c.view as View) ? c.view! : fallback.view,
    area: typeof c.area === "string" ? c.area : fallback.area,
    tagKind: c.tagKind === "context" || c.tagKind === "person" ? c.tagKind : "none",
    tag: typeof c.tag === "string" ? c.tag : "",
  };
}
export const label = (s: string) =>
  s === ALL
    ? "All Areas"
    : s === UNASSIGNED
      ? "Unassigned"
      : s === "search"
        ? "Quick Find"
        : s === "completed"
          ? "Completed · 90 Days"
          : s === "all"
            ? "All Open Tasks"
            : s.charAt(0).toUpperCase() + s.slice(1);
const equal = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export function taskArgs(view: View): Record<string, unknown> {
  const queries: Partial<Record<View, string>> = {
    all: "is:task is:open",
    search: "is:open OR is:inactive",
    completed: "is:task is:completed",
    deadlines: "is:task is:open has:due sort:due",
    overdue: "is:task is:open is:overdue sort:due",
    trash: "in:trash is:task",
  };
  const query = queries[view];
  return query ? { query, limit: 200 } : { view, limit: 200 };
}
export function filterTasks(tasks: Task[], c: Config, inclusive = false) {
  return tasks.filter((t) => {
    const trashed = t.list === "trash" || t.status === "trash";
    if (c.view === "trash") {
      if (!trashed || t.type !== "task") return false;
    } else if (trashed || t.cancelled || (c.view === "completed" ? !t.done : t.done)) return false;
    if (c.view === "focus" && !t.in_focus) return false;
    if (c.area !== ALL) {
      const matches =
        c.area === UNASSIGNED
          ? !t.areas.length
          : t.areas.some((a) => equal(a, c.area)) || (inclusive && !t.areas.length);
      if (!matches) return false;
    }
    if (c.tagKind === "none") return true;
    const tags = c.tagKind === "context" ? t.contexts : t.people;
    return !!tags?.some((x) => equal(x, c.tag));
  });
}
export function sortTasks(tasks: Task[], sort?: string) {
  return sort === "due"
    ? [...tasks].sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"))
    : sort === "name"
      ? [...tasks].sort((a, b) => a.name.localeCompare(b.name))
      : tasks;
}
export function dueLabel(t: Task, today: string) {
  if (t.overdue || (t.due && today && t.due < today)) return "Overdue";
  if (t.due && t.due === today) return "Today";
  return t.due || "";
}
export function dateLabel(t: Task, today: string) {
  if (t.done) return t.completed_at?.slice(0, 10) || "";
  return dueLabel(t, today) || (t.start ? `Starts ${t.start === today ? "today" : t.start}` : "");
}
export function subtitle(t: Task, c: Config, d: Display) {
  const parts: string[] = [];
  if (d.showArea !== false && (c.area === ALL || (!t.areas.length && c.area !== UNASSIGNED)))
    parts.push(t.areas.map(label).join(", ") || "Unassigned");
  if (d.showProject !== false && t.project?.name) parts.push(t.project.name);
  if (d.showWaiting !== false && t.waiting_for) parts.push(`Waiting: ${t.waiting_for}`);
  if (d.showTags === true) {
    const tags = [
      ...(t.contexts || []).filter((x) => !(c.tagKind === "context" && equal(x, c.tag))),
      ...(t.people || []).filter((x) => !(c.tagKind === "person" && equal(x, c.tag))),
    ];
    if (tags.length) parts.push(tags.join(", "));
  }
  return parts.join(" · ");
}
export function configLabel(c: Config) {
  return [label(c.view), c.area === ALL ? "" : label(c.area), c.tagKind === "none" ? "" : c.tag]
    .filter(Boolean)
    .join(" · ");
}
export function mergePages(pages: Page[]): Task[] {
  const seen = new Set<string>();
  return pages
    .flatMap((p) => p.groups.flatMap((g) => g.tasks))
    .filter((t) => {
      if (seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
}

export function widgetPreview(tasks: Task[], display: Display) {
  const rows = [3, 6, 9, 12].includes(Number(display.maxItems)) ? Number(display.maxItems) : 12;
  const hasSummary = Boolean(display.showSummary && tasks.length);
  const capacity = rows - Number(hasSummary);
  const visibleTasks = tasks.slice(0, capacity - Number(tasks.length > capacity));
  return { hasSummary, visibleTasks, remaining: tasks.length - visibleTasks.length };
}

export function dateString(date?: Date | null) {
  if (!date) return "";
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function localDate(value?: string | null) {
  return value ? new Date(value + "T12:00:00") : null;
}

export function ownTags(task: Task) {
  const inherited = new Set(task.inherited || []);
  return [...task.areas, ...(task.contexts || []), ...(task.people || [])].filter(
    (tag) => !inherited.has(tag),
  );
}

export function captureArea(config: Config, defaultArea?: string) {
  if (config.area === UNASSIGNED) return "";
  return config.area === ALL ? defaultArea?.trim() || "" : config.area;
}

export function quickCapture(input: string, area?: string) {
  const name = input.trim();
  if (!name) throw new Error("Enter a task name.");
  return { name, state: "inbox" as const, ...(area?.trim() ? { tags: [area.trim()] } : {}) };
}

export type Destination = "inbox" | "next" | "later" | "someday" | "waiting" | "scheduled";
export type Changes = {
  name?: string;
  note?: string;
  tags?: string[];
  parentid?: string;
  state?: Destination | "active" | "trash";
  duedate?: string;
  startdate?: string;
  reminder?: string;
  waitingfor?: string;
  starred?: boolean;
  completed?: boolean;
};
export type Draft = {
  title: string;
  note?: string;
  tags: string[];
  project: string;
  list: Destination;
  start?: Date | null;
  due?: Date | null;
  reminder?: Date | null;
  waiting?: string;
  focus: boolean;
};

export function buildChanges(form: Draft, original?: Task, isProject = false): Changes {
  const changes: Changes = {};
  const name = form.title.trim();
  if (!name) throw new Error("Enter a title.");
  if (name !== original?.name) changes.name = name;
  if (form.note !== undefined && form.note !== (original?.note?.text || "")) changes.note = form.note;
  const tags = [...new Set(form.tags)];
  const previous = original ? ownTags(original) : [];
  if (tags.length !== previous.length || tags.some((tag) => !previous.includes(tag))) changes.tags = tags;
  const deadline = dateString(form.due);
  if (deadline !== (original?.due || "")) changes.duedate = deadline;
  if (isProject) return changes;
  if (form.project !== (original?.project?.id || "")) changes.parentid = form.project;
  const list = form.project && form.list === "inbox" ? "next" : form.list;
  if (list !== original?.list) changes.state = list;
  if (list === "scheduled") {
    const start = dateString(form.start);
    if (!start) throw new Error("Choose a start date.");
    if (start !== original?.start || changes.state) changes.startdate = start;
    if (changes.state || changes.startdate) changes.starred = false;
  } else if (form.focus !== (original?.focus_reason === "starred")) changes.starred = form.focus;
  if (list === "waiting" && (form.waiting || "").trim() !== (original?.waiting_for || ""))
    changes.waitingfor = (form.waiting || "").trim();
  const reminder = form.reminder?.toISOString() || "";
  if (reminder !== (original?.reminder ? new Date(original.reminder).toISOString() : "")) {
    if (form.reminder && form.reminder.getTime() <= Date.now()) throw new Error("Choose a future reminder.");
    changes.reminder = reminder;
  }
  return changes;
}
