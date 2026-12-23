import { validDate, type Task } from "./markdown.ts";
import { basename } from "node:path";
import { descriptionView } from "./description.ts";

export const pageSize = 25;
export const periods = [
  "All Dates",
  "Today",
  "This Week",
  "Last Week",
  "This Month",
  "Last Month",
  "No Date",
  "Custom Range",
] as const;
export const states = ["Open", "Closed", "Canceled", "All"] as const;
export type Period = (typeof periods)[number];
export type Filters = {
  period: Period;
  status: (typeof states)[number];
  from?: string;
  to?: string;
};
export const defaults: Filters = { period: "All Dates", status: "Open" };

export function localDate(date = new Date()) {
  return [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export function asDate(s?: string) {
  return s ? new Date(s + "T12:00:00") : null;
}
export function periodRange(filters: Filters, today: string) {
  const { period, from, to } = filters;
  if (period === "All Dates" || period === "No Date") return null;
  if (period === "Custom Range") {
    if (!from || !to || !validDate(from) || !validDate(to) || from > to)
      throw new Error("Select a valid date range.");
    return [from, to];
  }
  if (period === "Today") return [today, today];
  const d = asDate(today)!;
  const previous = period.startsWith("Last") ? 1 : 0;
  if (period.endsWith("Week")) {
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7 * previous);
    const monday = localDate(d);
    d.setDate(d.getDate() + 6);
    return [monday, localDate(d)];
  }
  d.setMonth(d.getMonth() - previous, 1);
  const start = localDate(d);
  d.setMonth(d.getMonth() + 1, 0);
  return [start, localDate(d)];
}

export function filterSummary(filters: Filters, today: string) {
  const range = periodRange(filters, today);
  const status = filters.status === "All" ? "All statuses" : filters.status;
  const label = `${status} · ${filters.period}`;
  if (!range) return label;
  const [from, to] = range;
  const formatter = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year:
      from.slice(0, 4) !== today.slice(0, 4) ||
      to.slice(0, 4) !== today.slice(0, 4)
        ? "numeric"
        : undefined,
  });
  const dates = formatter
    .formatRange(asDate(from)!, asDate(to)!)
    .replace(/\s*–\s*/g, "–");
  return `${label} (${dates})`;
}

export function noteDate(path: string) {
  const found = [
    ...basename(path).matchAll(/(?<!\d)(\d{4})([-._]?)(\d{2})\2(\d{2})(?!\d)/g),
  ];
  if (found.length !== 1) return;
  const [, year, , month, day] = found[0];
  const date = `${year}-${month}-${day}`;
  return validDate(date) ? date : undefined;
}

export function row(task: Task, today: string) {
  const { dates, status } = task;
  const state =
    status === "DONE" ? "Closed" : status === "CANCELLED" ? "Canceled" : "Open";
  const field =
    state === "Closed"
      ? "done"
      : state === "Canceled"
        ? "canceled"
        : dates.due
          ? "due"
          : dates.scheduled
            ? "scheduled"
            : "start";
  const explicit = dates[field];
  const date = explicit ?? noteDate(task.path);
  const label = explicit
    ? {
        done: "Completed",
        canceled: "Canceled",
        due: "Due",
        scheduled: "Scheduled",
        start: "Start",
      }[field]
    : date
      ? "Note date"
      : "No date";
  const overdue = field === "due" && !!date && date < today;
  const rank = overdue
    ? 0
    : !date
      ? 4
      : state !== "Open"
        ? 3
        : explicit
          ? 1
          : 2;
  return { task, state, date, label, overdue, rank };
}
export type Row = ReturnType<typeof row>;

export function results(
  tasks: Task[],
  filters: Filters,
  query: string,
  today = localDate(),
) {
  const range = periodRange(filters, today);
  const needle = query.trim().normalize().toLowerCase();
  return tasks
    .filter(
      (t) =>
        t.raw.slice(t.offset).normalize().toLowerCase().includes(needle) ||
        descriptionView(t.description)
          .plain.normalize()
          .toLowerCase()
          .includes(needle),
    )
    .map((t) => row(t, today))
    .filter(
      (r) =>
        (filters.status === "All" || filters.status === r.state) &&
        (filters.period !== "No Date" || !r.date) &&
        (!range || (r.date && r.date >= range[0] && r.date <= range[1])),
    )
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        (a.date ?? "").localeCompare(b.date ?? "") * (a.rank >= 2 ? -1 : 1) ||
        a.task.priority - b.task.priority ||
        (a.task.path === b.task.path
          ? a.task.line - b.task.line
          : a.task.path < b.task.path
            ? -1
            : 1),
    );
}

export function paginate(rows: Row[], requested: number) {
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.max(1, Math.min(requested, pages));
  return {
    items: rows.slice((page - 1) * pageSize, page * pageSize),
    total,
    pages,
    page,
  };
}
export function pageForChange(current: number, change: "filter" | "data") {
  return change === "filter" ? 1 : current;
}
