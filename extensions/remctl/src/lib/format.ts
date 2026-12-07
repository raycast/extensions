import { Color, Icon, Image, List } from "@raycast/api";
import { badgePath } from "./artwork";
import { describeRecurrence, dueLabel, fullDue, isOverdue, shownDate, dayDiff } from "./dates";
import type { Reminder, ReminderList, SmartList } from "./types";

export const PRIORITY_MARKS: Record<string, string> = { high: "!!!", medium: "!!", low: "!" };
export const PRIORITY_TITLES: Record<string, string> = { none: "None", low: "Low", medium: "Medium", high: "High" };

export function listColor(list?: Pick<ReminderList, "color">): Color.ColorLike {
  return list?.color?.hex ?? Color.Blue;
}

/** The real Reminders badge when rendered, else an emoji or a tinted list glyph. */
export function listIcon(list?: ReminderList): Image.ImageLike {
  if (!list) return { source: Icon.List, tintColor: Color.SecondaryText };
  if (list.isGroup) return { source: Icon.Folder, tintColor: Color.SecondaryText };
  const badge = badgePath(list);
  if (badge) return { source: badge, mask: Image.Mask.RoundedRectangle };
  if (list.badge?.emoji) return list.badge.emoji;
  return { source: list.isGroceries ? Icon.Cart : Icon.BulletPoints, tintColor: listColor(list) };
}

export function smartListIcon(smart: SmartList): Image.ImageLike {
  const type = smart.smartListType ?? "";
  if (type.endsWith("today")) return { source: Icon.Calendar, tintColor: Color.Blue };
  if (type.endsWith("flagged")) return { source: Icon.Flag, tintColor: Color.Orange };
  if (type.endsWith("completed")) return { source: Icon.CheckCircle, tintColor: Color.SecondaryText };
  if (type.endsWith("urgent")) return { source: Icon.Alarm, tintColor: Color.Red };
  if (type.endsWith("all")) return { source: Icon.Tray, tintColor: Color.PrimaryText };
  if (type.endsWith("scheduled")) return { source: Icon.Clock, tintColor: Color.Red };
  if (type.endsWith("assigned")) return { source: Icon.Person, tintColor: Color.Green };
  return { source: Icon.Stars, tintColor: Color.Purple };
}

/** The checkbox: a circle in the list's color, filled once completed. */
export function reminderIcon(reminder: Reminder, list?: ReminderList): Image.ImageLike {
  const tint = listColor(list);
  if (reminder.completed) return { source: Icon.CheckCircle, tintColor: tint };
  return { source: Icon.Circle, tintColor: tint };
}

export function dueColor(reminder: Reminder): Color {
  if (isOverdue(reminder)) return Color.Red;
  const date = shownDate(reminder);
  if (date && dayDiff(date) === 0) return Color.Blue;
  return Color.SecondaryText;
}

export function reminderAccessories(reminder: Reminder, options: { showDue?: boolean } = {}): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [];
  for (const tag of reminder.tags ?? []) accessories.push({ tag: { value: `#${tag}`, color: Color.SecondaryText } });
  if (reminder.subtaskCount > 0) {
    accessories.push({
      icon: Icon.BulletPoints,
      text: String(reminder.subtaskCount),
      tooltip: `${reminder.subtaskCount} subtasks`,
    });
  }
  if (reminder.attachments?.length) accessories.push({ icon: Icon.Image, tooltip: "Has an image" });
  if (reminder.links?.length || reminder.url)
    accessories.push({ icon: Icon.Link, tooltip: reminder.links?.[0]?.url ?? reminder.url });
  if (reminder.notes) accessories.push({ icon: Icon.Text, tooltip: reminder.notes.slice(0, 400) });
  if (reminder.recurrence) accessories.push({ icon: Icon.Repeat, tooltip: describeRecurrence(reminder.recurrence) });
  if (reminder.urgent) accessories.push({ icon: { source: Icon.Alarm, tintColor: Color.Red }, tooltip: "Urgent" });
  if (reminder.flagged) accessories.push({ icon: { source: Icon.Flag, tintColor: Color.Orange }, tooltip: "Flagged" });
  if (reminder.priority !== "none") {
    accessories.push({
      text: {
        value: PRIORITY_MARKS[reminder.priority],
        color: reminder.priority === "high" ? Color.Red : Color.Orange,
      },
      tooltip: `${PRIORITY_TITLES[reminder.priority]} priority`,
    });
  }
  const label = options.showDue === false ? undefined : dueLabel(reminder);
  if (label) {
    accessories.push({
      text: { value: label, color: dueColor(reminder) },
      tooltip: fullDue(reminder),
    });
  }
  return accessories;
}

/** Keywords make Raycast's instant filter match notes, list, section, tags, and links too. */
export function reminderKeywords(reminder: Reminder) {
  return [
    reminder.list ?? "",
    reminder.section ?? "",
    ...(reminder.tags ?? []).map((tag) => `#${tag}`),
    ...(reminder.notes?.split(/\s+/).slice(0, 60) ?? []),
    ...(reminder.links?.map((link) => link.url) ?? []),
  ].filter(Boolean);
}

export function firstLine(text?: string, max = 80) {
  const line = text
    ?.split("\n")
    .find((part) => part.trim())
    ?.trim();
  if (!line) return undefined;
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

export function pluralize(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export function hostOf(url: string) {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Reminders' named list colors, as RemCTL defines them (LIST_COLOR_MAP). */
export const LIST_COLORS: { name: string; hex: string }[] = [
  { name: "red", hex: "#FF2968" },
  { name: "orange", hex: "#FF8D28" },
  { name: "yellow", hex: "#FFCC00" },
  { name: "green", hex: "#63DA38" },
  { name: "blue", hex: "#0088FF" },
  { name: "purple", hex: "#CC73E1" },
  { name: "brown", hex: "#A2845E" },
  { name: "gray", hex: "#5B626A" },
  { name: "cyan", hex: "#5AC8FA" },
  { name: "teal", hex: "#30B0C7" },
];

/** Time-based alerts. A location alarm also shows up as a zero-offset relative alarm; that one belongs to the location. */
export function timeAlarms(reminder: Reminder) {
  const hasLocation = reminder.alarms?.some((alarm) => alarm.type === "location");
  return (reminder.alarms ?? []).filter(
    (alarm) => alarm.type !== "location" && !(hasLocation && alarm.type === "relative" && !alarm.relativeOffsetMinutes),
  );
}
