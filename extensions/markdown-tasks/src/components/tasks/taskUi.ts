import path from "path";
import { Color, Icon, Image, Keyboard, List } from "@raycast/api";
import { getTaskSettings, TaskSettings } from "../../api/taskSettings";
import { Area, groupByArea } from "../../api/areas";
import { ensureArea, ensureNote, Project } from "../../api/captureTask.service";
import { openTarget, OPENER_NAMES } from "../../api/opener";
import { DateTime } from "luxon";
import { TaskRoot } from "../../api/taskRoot";
import { childNotes, TaskStatus, MarkdownTask, withoutStatusTags } from "../../api/tasks.service";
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

export const doingIcon: Image.ImageLike = { source: Icon.PlayFilled, tintColor: Color.Blue };

export const DOING_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "n" },
  Windows: { modifiers: ["ctrl", "shift"], key: "n" },
};

/** Row title: the #waiting and #doing tags are shown as icons instead. */
export function displayTitle(task: Pick<MarkdownTask, "title">): string {
  return withoutStatusTags(task.title);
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
  return {
    tag: { value: task.note, color: Color.SecondaryText },
    tooltip: task.area ? `${task.area} · ${task.relativePath}` : task.relativePath,
  };
}

/** Words that find a task by where it is, for list search. */
export function placeKeywords(task: MarkdownTask): string[] {
  return task.area ? [task.note, task.area] : [task.note];
}

/** The schedule option that clears the When date, named for the list the task lands in. */
export function noDateItem(task: MarkdownTask, inbox: string) {
  return task.relativePath === inbox
    ? { item: { title: "No Date", icon: Icon.Tray }, success: "Moved to Inbox" }
    : { item: scheduleItems.anytime, success: "Moved to Anytime" };
}

export const areaIcon = Icon.Box;

/** A note a task can be moved to. */
export interface Destination {
  title: string;
  relativePath: string;
  icon: Image.ImageLike;
  /** Fields a task takes on in this note, for updating a list before it reloads */
  place: Pick<MarkdownTask, "note" | "inProject" | "area" | "areaNote">;
  /** Creates the note if it can be missing (Inbox and areas) */
  ensure: (rootPath: string) => Promise<void>;
}

/** Inbox and projects without an area, then a section per area: the area itself, then its projects, like Things' sidebar. */
export function moveDestinations(
  settings: TaskSettings,
  projects: Project[],
  areas: Area[],
  current: string
): { key: string; items: Destination[] }[] {
  const inbox: Destination = {
    title: "Inbox",
    relativePath: settings.inboxNotePath,
    icon: Icon.Tray,
    place: { note: "Inbox", inProject: false, area: undefined, areaNote: undefined },
    ensure: (rootPath) => ensureNote(rootPath, settings.inboxNotePath),
  };
  return groupByArea(projects, areas)
    .map(({ area, items }) => {
      const notes = items.map(
        (p): Destination => ({
          title: p.title,
          relativePath: p.relativePath,
          icon: Icon.List,
          place: { note: p.title, inProject: true, area: p.area, areaNote: undefined },
          ensure: async () => undefined,
        })
      );
      if (!area) return { key: "", items: [inbox, ...notes] };
      const own: Destination = {
        title: area.name,
        relativePath: area.relativePath,
        icon: areaIcon,
        place: { note: area.name, inProject: false, area: area.name, areaNote: true },
        ensure: (rootPath) => ensureArea(rootPath, area, settings.query, settings.heading),
      };
      return { key: area.key, items: [own, ...notes] };
    })
    .map((section) => ({ ...section, items: section.items.filter((d) => d.relativePath !== current) }))
    .filter((section) => section.items.length > 0);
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
