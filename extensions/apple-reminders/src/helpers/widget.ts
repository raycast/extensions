import { Color } from "@raycast/api";

import { displayDueDate, formatReminderTime, isFullDay, isOverdue, isToday, truncate } from "../helpers";
import type { Priority, Reminder } from "../hooks/useData";

export type WidgetFilter = "today" | "scheduled" | "high-priority" | "all";

export const MAX_WIDGET_ITEMS = 12;

const PRIORITY_ORDER: Record<Exclude<Priority, null>, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

function compareByDueDate(a: Reminder, b: Reminder): number {
  if (!a.dueDate && !b.dueDate) return 0;
  if (!a.dueDate) return 1;
  if (!b.dueDate) return -1;
  return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
}

function compareByPriorityDesc(a: Reminder, b: Reminder): number {
  const aRank = a.priority ? PRIORITY_ORDER[a.priority] : 0;
  const bRank = b.priority ? PRIORITY_ORDER[b.priority] : 0;
  return bRank - aRank;
}

export function filterAndSortWidgetReminders(
  reminders: Reminder[],
  options: {
    filter: WidgetFilter;
    listName?: string;
    limit?: number;
  },
): Reminder[] {
  const { filter, listName, limit = MAX_WIDGET_ITEMS } = options;
  const normalizedList = listName?.trim().toLowerCase();

  const filtered = reminders.filter((reminder) => {
    if (reminder.isCompleted) return false;

    if (normalizedList && reminder.list?.title.toLowerCase() !== normalizedList) {
      return false;
    }

    switch (filter) {
      case "today":
        return Boolean(reminder.dueDate && (isOverdue(reminder.dueDate) || isToday(reminder.dueDate)));
      case "scheduled":
        return Boolean(reminder.dueDate);
      case "high-priority":
        return reminder.priority === "high";
      case "all":
      default:
        return true;
    }
  });

  filtered.sort((a, b) => {
    const aOverdue = Boolean(a.dueDate && isOverdue(a.dueDate));
    const bOverdue = Boolean(b.dueDate && isOverdue(b.dueDate));
    if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;

    const dateDiff = compareByDueDate(a, b);
    if (dateDiff !== 0) return dateDiff;

    const priorityDiff = compareByPriorityDesc(a, b);
    if (priorityDiff !== 0) return priorityDiff;

    return a.title.localeCompare(b.title);
  });

  return filtered.slice(0, limit);
}

export function formatWidgetSubtitle(
  reminder: Reminder,
  showListTitle: boolean,
): { value: string; color?: Color } | string | undefined {
  const listSuffix = showListTitle && reminder.list?.title ? reminder.list.title : undefined;

  if (reminder.dueDate) {
    const overdue = isOverdue(reminder.dueDate);
    let dateText: string;

    if (isFullDay(reminder.dueDate)) {
      dateText = displayDueDate(reminder.dueDate);
    } else if (isToday(reminder.dueDate)) {
      dateText = formatReminderTime(reminder) || "Today";
    } else {
      const time = formatReminderTime(reminder);
      dateText = time ? `${displayDueDate(reminder.dueDate)} ${time}` : displayDueDate(reminder.dueDate);
    }

    const fullText = listSuffix ? `${dateText} · ${listSuffix}` : dateText;
    return overdue ? { value: fullText, color: Color.Red } : fullText;
  }

  if (listSuffix) {
    return listSuffix;
  }

  if (reminder.notes) {
    const collapsed = reminder.notes.replace(/\s+/g, " ").trim();
    return collapsed ? truncate(collapsed, 30) : undefined;
  }

  return undefined;
}
