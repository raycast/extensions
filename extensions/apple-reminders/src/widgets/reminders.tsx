import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Toast,
  Widget,
  getPreferenceValues,
  launchCommand,
  showToast,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useMemo } from "react";
import { getData, getLists, updateReminder } from "swift:../../swift/AppleReminders";

import { getPriorityIcon, isOverdue } from "../helpers";
import { WidgetFilter, filterAndSortWidgetReminders, formatWidgetSubtitle } from "../helpers/widget";
import type { Data, Reminder } from "../hooks/useData";

async function fetchWidgetData(filter: WidgetFilter, listName?: string): Promise<Data> {
  const normalizedList = listName?.trim().toLowerCase();
  const searchText = filter === "high-priority" ? "high" : undefined;

  if (normalizedList) {
    const lists = await getLists();
    const matchedLists = lists.filter((list) => list.title.toLowerCase() === normalizedList);
    if (matchedLists.length === 0) {
      return { reminders: [], lists };
    }
    const results = await Promise.all(matchedLists.map((list) => getData(list.id, searchText) as Promise<Data>));
    return {
      reminders: results.flatMap((result) => result.reminders),
      lists,
    };
  }

  const nativeListId = filter === "today" ? "today" : filter === "scheduled" ? "scheduled" : "all";
  return (await getData(nativeListId, searchText)) as Data;
}

export default function RemindersWidget() {
  const { filter = "today", listName, showListTitle = false } = getPreferenceValues<Preferences.Widgets.Reminders>();

  const { data, isLoading, error, mutate, revalidate } = useCachedPromise(
    (selectedFilter: WidgetFilter, selectedList?: string) => fetchWidgetData(selectedFilter, selectedList),
    [filter as WidgetFilter, listName],
    {
      // Widgets cannot trigger showToast during automatic load/refresh.
      onError: () => {},
    },
  );

  const reminders = useMemo(() => {
    if (!data?.reminders || !Array.isArray(data.reminders)) return [];
    return filterAndSortWidgetReminders(data.reminders, {
      filter: filter as WidgetFilter,
      listName,
    });
  }, [data, filter, listName]);

  async function completeReminder(reminder: Reminder) {
    try {
      await mutate(updateReminder({ reminderId: reminder.id, isCompleted: true }), {
        optimisticUpdate(current) {
          if (!current) return current;
          return {
            ...current,
            reminders: current.reminders.map((r) => (r.id === reminder.id ? { ...r, isCompleted: true } : r)),
          };
        },
      });
      await showToast({
        style: Toast.Style.Success,
        title: "Completed Reminder",
        message: reminder.title,
      });
    } catch (err) {
      await showFailureToast(err, { title: "Could not complete reminder" });
    }
  }

  async function openCommand(name: "create-reminder" | "my-reminders", context?: Record<string, unknown>) {
    try {
      await launchCommand({ name, type: LaunchType.UserInitiated, context });
    } catch (err) {
      await showFailureToast(err, { title: `Could not open ${name}` });
    }
  }

  const cardActions = (
    <ActionPanel>
      <Action title="Create Reminder" icon={Icon.Plus} onAction={() => openCommand("create-reminder")} />
      <Action
        title="Open Today's View"
        icon={Icon.Calendar}
        shortcut={{ modifiers: ["cmd"], key: "return" }}
        onAction={() => openCommand("my-reminders", { listId: "today" })}
      />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
    </ActionPanel>
  );

  return (
    <Widget.List isLoading={isLoading} layout={Widget.List.Layout.Rows} actions={cardActions}>
      {!error &&
        reminders.map((reminder) => {
          const overdue = Boolean(reminder.dueDate && isOverdue(reminder.dueDate));
          const priorityIcon = getPriorityIcon(reminder.priority);
          const accessories: Widget.Accessory[] = [];

          if (priorityIcon) {
            accessories.push({
              icon: priorityIcon,
              tooltip: `Priority: ${reminder.priority}`,
            });
          } else if (reminder.isRecurring) {
            accessories.push({
              icon: Icon.Repeat,
              tooltip: reminder.recurrenceRule || "Recurring",
            });
          }

          return (
            <Widget.List.Item
              key={reminder.id}
              id={reminder.id}
              title={reminder.title}
              subtitle={formatWidgetSubtitle(reminder, showListTitle)}
              icon={{
                source: overdue ? Icon.ExclamationMark : Icon.Circle,
                tintColor: overdue ? Color.Red : reminder.list?.color || Color.SecondaryText,
              }}
              accessories={accessories.length > 0 ? accessories : undefined}
              actions={
                <ActionPanel>
                  <Action
                    title="Complete Reminder"
                    icon={Icon.CheckCircle}
                    onAction={() => completeReminder(reminder)}
                  />
                  <Action
                    title="Open Today's View"
                    icon={Icon.Calendar}
                    shortcut={{ modifiers: ["cmd"], key: "return" }}
                    onAction={() => openCommand("my-reminders", { listId: "today" })}
                  />
                  <Action.Open
                    title="Open in Apple Reminders"
                    target={reminder.openUrl}
                    application="com.apple.reminders"
                  />
                  <Action.CopyToClipboard title="Copy Title" content={reminder.title} />
                </ActionPanel>
              }
            />
          );
        })}

      <Widget.EmptyState
        title={error ? "Unable to Load Reminders" : "No Reminders 🌴"}
        subtitle={error ? "Check Reminders access in System Settings" : "You're all caught up!"}
      />
    </Widget.List>
  );
}
