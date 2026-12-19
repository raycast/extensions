// Kern's words and shapes as the connector returns them, and the small date helpers the lists need.
import { Color, Icon, Image } from "@raycast/api";

export type Status = "todo" | "later" | "done" | "canceled";
export type Priority = "low" | "medium" | "high" | "urgent";
export type View = "today" | "inbox" | "upcoming" | "todo" | "later";

/** One row of list_tasks / search_tasks. */
export interface Task {
  id: string;
  title: string;
  status: Status;
  number?: number;
  space?: string;
  section?: string;
  when?: string;
  deadline?: string;
  priority?: Priority;
  parent_id?: string;
  rrule?: string;
  labels?: string[];
  overdue?: boolean;
  brief?: string;
  needs_ai_filing?: boolean;
  completed_on?: string;
}

/** get_task: the row plus its place, labels, children, reminders and link. */
export interface TaskDetail extends Task {
  description: string;
  raw_source: string | null;
  when_date: string | null;
  url: string;
  research: string | null;
  children: { id: string; title: string; status: Status }[];
  reminders: { kind: string; fire_at: string | null; offset_seconds: number | null; anchor: string | null }[];
}

export interface Context {
  today: string;
  time_zone: string;
  spaces: { id: string; name: string; sections: { id: string; name: string }[] }[];
  labels: { id: string; name: string; color: string | null }[];
}

export const PRIORITIES: { value: Priority; title: string }[] = [
  { value: "urgent", title: "Urgent" },
  { value: "high", title: "High" },
  { value: "medium", title: "Medium" },
  { value: "low", title: "Low" },
];

/** What Kern calls the place of a task without a Space, in both apps (docs/ux.md, 17 Nov). The server's view is still "inbox". */
export const NO_SPACE = "No Space";
/** Whether a typed or spoken Space name means no Space: today's name, or the one it had before. */
export const meansNoSpace = (name: string) => ["no space", "inbox"].includes(name.trim().toLowerCase());

export const VIEW_TITLES: Record<View, string> = {
  today: "Today",
  inbox: NO_SPACE,
  upcoming: "Upcoming",
  todo: "To Do",
  later: "Later",
};

export function priorityIcon(p: Priority): Image.ImageLike {
  switch (p) {
    case "urgent":
      return { source: Icon.Exclamationmark, tintColor: Color.Red };
    case "high":
      return { source: Icon.FullSignal, tintColor: Color.PrimaryText };
    case "medium":
      return { source: Icon.Signal2, tintColor: Color.PrimaryText };
    case "low":
      return { source: Icon.Signal1, tintColor: Color.SecondaryText };
  }
}

export function statusIcon(t: Pick<Task, "status">): Image.ImageLike {
  switch (t.status) {
    case "done":
      return { source: Icon.CheckCircle, tintColor: Color.Green };
    case "canceled":
      return { source: Icon.XMarkCircle, tintColor: Color.SecondaryText };
    case "later":
      return { source: Icon.Circle, tintColor: Color.SecondaryText };
    default:
      return Icon.Circle;
  }
}

// ---------------------------------------------------------------- calendar days (YYYY-MM-DD)

export function dayOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return dayOf(new Date(y, m - 1, d + n));
}

function dateOf(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((dateOf(to).getTime() - dateOf(from).getTime()) / 86_400_000);
}

/** The When picker's days, as on the phone (TaskCore's QuickDays): Tomorrow; This Weekend = today on Saturday
 *  and Sunday, else the coming Saturday; Next Week = the coming Monday (a week ahead on a Monday). */
export function tomorrow(today: string): string {
  return addDays(today, 1);
}
export function thisWeekend(today: string): string {
  const wd = dateOf(today).getDay(); // 0 = Sunday
  return addDays(today, wd === 6 || wd === 0 ? 0 : 6 - wd);
}
export function nextWeek(today: string): string {
  const wd = dateOf(today).getDay();
  return addDays(today, wd === 0 ? 1 : 8 - wd);
}

/** "Today", "Tomorrow", "Yesterday", "Fri 23 Oct", "23 Oct 2027". */
export function dayName(day: string, today: string): string {
  const n = daysBetween(today, day);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  const d = dateOf(day);
  const sameYear = d.getFullYear() === dateOf(today).getFullYear();
  if (n > 1 && n < 7) return d.toLocaleDateString("en-GB", { weekday: "long" });
  return d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: sameYear ? undefined : "numeric",
  });
}

/** A deadline as a countdown, Things' way: "Due today", "2 days left", "3 days ago". */
export function deadlineText(deadline: string, today: string): string {
  const n = daysBetween(today, deadline);
  if (n === 0) return "Due today";
  if (n === 1) return "Due tomorrow";
  if (n > 1) return `${n} days left`;
  return n === -1 ? "1 day ago" : `${-n} days ago`;
}

/** The first sentence, at most 80 characters: a capture's title until it is filed (Store.captureTitle). */
export function captureTitle(text: string): string {
  const trimmed = text.trim();
  let first = trimmed;
  const end = trimmed.search(/[.!?\n]/);
  if (end >= 0) {
    const c = trimmed.slice(0, end).trim();
    if (c) first = c;
  }
  if ([...first].length > 80) {
    const head = [...first].slice(0, 77).join("");
    const space = head.lastIndexOf(" ");
    first = (space > 40 ? head.slice(0, space) : head) + "…";
  }
  return first || "New task";
}

/** A task link, as the server makes it (mcp/src/links.ts): kern.do/@<account code>/<number>. */
export function taskLink(t: Pick<Task, "id" | "number">, userId: string): string {
  const LETTERS = "abcdefghijklmnopqrstuvwxyz";
  const CHARS = LETTERS + "0123456789";
  let n = parseInt(userId.replace(/-/g, "").slice(0, 8), 16);
  let code = LETTERS.charAt(n % 26);
  n = Math.floor(n / 26);
  for (let i = 0; i < 3; i++, n = Math.floor(n / 36)) code += CHARS.charAt(n % 36);
  return `https://kern.do/@${code}/${t.number ?? t.id}`;
}
