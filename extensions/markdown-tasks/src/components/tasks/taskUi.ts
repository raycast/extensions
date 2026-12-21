import path from "path";
import { Color, Icon, Image, Keyboard, List } from "@raycast/api";
import { getTaskSettings } from "../../api/taskSettings";
import { openTarget, OPENER_NAMES } from "../../api/opener";
import { DateTime } from "luxon";
import { TaskRoot } from "../../api/taskRoot";
import { childNotes, TaskStatus, MarkdownTask, withoutWaitingTag } from "../../api/tasks.service";
import { Priority, PRIORITIES } from "../../api/priority";

/** Things-style schedule options. */
export const scheduleItems = {
  today: { title: "Today", icon: { source: Icon.Star, tintColor: Color.Yellow } },
  tomorrow: { title: "Tomorrow", icon: { source: Icon.Sunrise, tintColor: Color.Orange } },
  nextWeek: { title: "Next Week", icon: { source: Icon.Calendar, tintColor: Color.Red } },
  anytime: { title: "Anytime", icon: { source: Icon.Layers, tintColor: Color.Blue } },
};

export const statusIcons: Record<TaskStatus, Image.ImageLike> = {
  open: Icon.Circle,
  completed: { source: Icon.CheckCircle, tintColor: Color.Green },
  cancelled: { source: Icon.XMarkCircle, tintColor: Color.SecondaryText },
};

/** Priority options, highest first, Apple Reminders style. */
export const priorityItems: Record<Priority, { title: string; icon: Image.ImageLike }> = {
  highest: { title: "Highest", icon: { source: Icon.Exclamationmark3, tintColor: Color.Red } },
  high: { title: "High", icon: { source: Icon.Exclamationmark2, tintColor: Color.Orange } },
  medium: { title: "Medium", icon: { source: Icon.Exclamationmark, tintColor: Color.Yellow } },
  low: { title: "Low", icon: { source: Icon.ChevronDown, tintColor: Color.Blue } },
  lowest: { title: "Lowest", icon: { source: Icon.ChevronDownSmall, tintColor: Color.SecondaryText } },
};
export const priorityList = PRIORITIES.map((value) => ({ value, ...priorityItems[value] }));

/** Row accessory for a task's priority; none when it has no priority. */
export function priorityAccessory(task: Pick<MarkdownTask, "priority">): List.Item.Accessory[] {
  if (!task.priority) return [];
  const item = priorityItems[task.priority];
  return [{ icon: item.icon, tooltip: `${item.title} priority` }];
}

export const PRIORITY_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "p" },
  Windows: { modifiers: ["ctrl", "shift"], key: "p" },
};

export const waitingIcon: Image.ImageLike = { source: Icon.Hourglass, tintColor: Color.Orange };

/** Row title: the #waiting tag is shown as the hourglass icon instead. */
export function displayTitle(task: Pick<MarkdownTask, "title" | "waiting">): string {
  return task.waiting ? withoutWaitingTag(task.title) : task.title;
}

export function relativeDay(offset: number): Date {
  return DateTime.now().plus({ days: offset }).startOf("day").toJSDate();
}

export function nextMonday(): Date {
  const now = DateTime.now().startOf("day");
  return now.plus({ days: 8 - now.weekday }).toJSDate();
}

export function shortDate(iso: string): string {
  const d = DateTime.fromISO(iso);
  return d.year === DateTime.now().year ? d.toFormat("ccc LLL d") : d.toFormat("LLL d, yyyy");
}

export function deadlineColor(due: string, now: string): Color | undefined {
  if (due < now) return Color.Red;
  if (due === now) return Color.Orange;
  return undefined;
}

/** Opens the task's note at its line, in the app chosen in preferences. */
export function openTaskUrl(root: TaskRoot, task: MarkdownTask): string {
  return openTarget(getTaskSettings().openWith, path.join(root.path, task.relativePath), task.line + 1);
}

export function openNoteUrl(root: TaskRoot, relativePath: string): string {
  return openTarget(getTaskSettings().openWith, path.join(root.path, relativePath));
}

/** "Obsidian", "VS Code", ...; undefined for the default app. */
function openerName(): string | undefined {
  return OPENER_NAMES[getTaskSettings().openWith];
}

export function showTaskTitle(): string {
  const name = openerName();
  return name ? `Show in ${name}` : "Show in Note";
}

export function openNoteTitle(note: string): string {
  const name = openerName();
  return name ? `Open ${note} in ${name}` : `Open ${note}`;
}

export function taskKey(task: MarkdownTask): string {
  return `${task.relativePath}:${task.line}`;
}

/** First line of a task's notes for the row subtitle, Apple Reminders style; "+N" when there are more lines. */
export function notesPreview(task: MarkdownTask): string | undefined {
  const lines = childNotes(task)
    .map((l) => l.trim().replace(/^\[[ xX-]\]\s*/, ""))
    .filter(Boolean);
  if (!lines.length) return undefined;
  return lines.length > 1 ? `${lines[0]}  +${lines.length - 1}` : lines[0];
}

export function projectTag(task: MarkdownTask): List.Item.Accessory {
  return { tag: { value: task.note, color: Color.SecondaryText }, tooltip: task.relativePath };
}

/** Use a dedicated shortcut for Schedule; leave the standard Save shortcut alone. */
export const SCHEDULE_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "s" },
  Windows: { modifiers: ["ctrl", "shift"], key: "s" },
};
export const TODAY_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "t" },
  Windows: { modifiers: ["ctrl"], key: "t" },
};
export const ANYTIME_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "r" },
  Windows: { modifiers: ["ctrl"], key: "r" },
};
