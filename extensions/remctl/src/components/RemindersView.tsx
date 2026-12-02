import { Action, ActionPanel, Color, Icon, Image, Keyboard, List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useMemo, useState } from "react";
import { asFullDay, dayDiff, isDueByToday, isOverdue, relativeDay, shownDate } from "../lib/dates";
import {
  firstLine,
  listIcon,
  pluralize,
  reminderAccessories,
  reminderIcon,
  reminderKeywords,
  smartListIcon,
} from "../lib/format";
import { useCompletedItems, useListItems, useSmartListItems, useSnapshot } from "../lib/store";
import type { Reminder, ReminderList, Snapshot } from "../lib/types";
import { ReminderActions, type Neighbors } from "./ReminderActions";
import { ReminderDetail } from "./ReminderDetail";
import { FailureEmptyView, useFailureToast } from "./LoadFailure";
import { ReminderForm } from "./ReminderForm";
import { useBadges } from "./useBadges";

export type ViewId =
  "today" | "upcoming" | "flagged" | "urgent" | "overdue" | "all" | "completed" | `list:${number}` | `smart:${number}`;

type Group = { id: string; title?: string; subtitle?: string; items: Reminder[] };

const BUILT_IN: { id: ViewId; title: string; icon: Image.ImageLike }[] = [
  { id: "today", title: "Today", icon: { source: Icon.Calendar, tintColor: Color.Blue } },
  { id: "upcoming", title: "Upcoming", icon: { source: Icon.Clock, tintColor: Color.Red } },
  { id: "flagged", title: "Flagged", icon: { source: Icon.Flag, tintColor: Color.Orange } },
  { id: "urgent", title: "Urgent", icon: { source: Icon.Alarm, tintColor: Color.Red } },
  { id: "overdue", title: "Overdue", icon: { source: Icon.Exclamationmark, tintColor: Color.Red } },
  { id: "all", title: "All", icon: { source: Icon.Tray, tintColor: Color.PrimaryText } },
  { id: "completed", title: "Completed", icon: { source: Icon.CheckCircle, tintColor: Color.SecondaryText } },
];

const byDate = (a: Reminder, b: Reminder) =>
  (shownDate(a)?.getTime() ?? Infinity) - (shownDate(b)?.getTime() ?? Infinity) || a.title.localeCompare(b.title);

const monthFormat = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const dayFormat = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long" });

/** Put each subtask right after its parent, keeping the given order otherwise. */
function nestSubtasks(items: Reminder[]) {
  const children = new Map<number, Reminder[]>();
  const ids = new Set(items.map((item) => item.id));
  for (const item of items) {
    if (item.parentID !== undefined && ids.has(item.parentID)) {
      children.set(item.parentID, [...(children.get(item.parentID) ?? []), item]);
    }
  }
  return items
    .filter((item) => item.parentID === undefined || !ids.has(item.parentID))
    .flatMap((item) => [item, ...(children.get(item.id) ?? [])]);
}

function groupsFor(view: ViewId, items: Reminder[], snapshot: Snapshot | undefined): Group[] {
  const now = new Date();
  const active = items.filter((item) => !item.completed);
  switch (view) {
    case "today": {
      const due = active.filter((item) => isDueByToday(item, now)).sort(byDate);
      return [
        { id: "overdue", title: "Overdue", items: due.filter((item) => dayDiff(shownDate(item)!, now) < 0) },
        {
          id: "today",
          title: "Today",
          subtitle: dayFormat.format(now),
          items: due.filter((item) => dayDiff(shownDate(item)!, now) === 0),
        },
      ];
    }
    case "upcoming": {
      const groups = new Map<string, Group>();
      const add = (id: string, title: string, subtitle: string | undefined, item: Reminder) => {
        if (!groups.has(id)) groups.set(id, { id, title, subtitle, items: [] });
        groups.get(id)!.items.push(item);
      };
      for (const item of active.filter((reminder) => shownDate(reminder)).sort(byDate)) {
        const date = shownDate(item)!;
        const diff = dayDiff(date, now);
        if (diff < 0) add("overdue", "Overdue", undefined, item);
        else if (diff < 14) add(`d${diff}`, relativeDay(date, now), dayFormat.format(date), item);
        else add(`m${date.getFullYear()}-${date.getMonth()}`, monthFormat.format(date), undefined, item);
      }
      return [...groups.values()];
    }
    case "flagged":
      return [{ id: "flagged", items: active.filter((item) => item.flagged).sort(byDate) }];
    case "urgent":
      return [{ id: "urgent", items: active.filter((item) => item.urgent).sort(byDate) }];
    case "overdue":
      return [{ id: "overdue", items: active.filter((item) => isOverdue(item, now)).sort(byDate) }];
    case "completed":
      return [{ id: "completed", items: items.filter((item) => item.completed) }];
    default:
      break;
  }
  if (view === "all") {
    return (snapshot?.lists ?? [])
      .filter((list) => !list.isGroup)
      .map((list) => ({
        id: `l${list.id}`,
        title: list.title,
        items: nestSubtasks(items.filter((item) => item.listId === list.id)),
      }));
  }
  if (view.startsWith("smart:")) return [{ id: "smart", items }];
  // One list: Reminders' order, grouped by section; a group shows each child list.
  const list = snapshot?.lists.find((item) => `list:${item.id}` === view);
  if (list?.isGroup) {
    const children = (snapshot?.lists ?? []).filter((child) => items.some((item) => item.listId === child.id));
    return children.map((child) => ({
      id: `l${child.id}`,
      title: child.title,
      items: nestSubtasks(items.filter((item) => item.listId === child.id)),
    }));
  }
  // Subtasks carry no section of their own: they sit in their parent's.
  const byId = new Map(items.map((item) => [item.id, item]));
  const sectionOf = (item: Reminder) =>
    (item.parentID !== undefined ? byId.get(item.parentID)?.section : item.section) ?? "";
  const order: string[] = [];
  for (const item of items) if (!order.includes(sectionOf(item))) order.push(sectionOf(item));
  order.sort((a, b) => (a === "" ? -1 : b === "" ? 1 : 0));
  return order.map((section) => ({
    id: `s${section}`,
    title: section || undefined,
    items: nestSubtasks(items.filter((item) => sectionOf(item) === section)),
  }));
}

function viewTitle(view: ViewId, snapshot?: Snapshot) {
  const builtIn = BUILT_IN.find((item) => item.id === view);
  if (builtIn) return builtIn.title;
  if (view.startsWith("list:")) return snapshot?.lists.find((list) => `list:${list.id}` === view)?.title ?? "List";
  return snapshot?.smartLists.find((smart) => `smart:${smart.id}` === view)?.name ?? "Smart List";
}

const EMPTY: Partial<Record<string, { title: string; description: string; icon: List.EmptyView.Props["icon"] }>> = {
  today: {
    title: "Nothing due today",
    description: "Enjoy the free time.",
    icon: { source: Icon.CheckCircle, tintColor: Color.Green },
  },
  upcoming: { title: "Nothing scheduled", description: "Reminders with a due date show up here.", icon: Icon.Calendar },
  flagged: { title: "No flagged reminders", description: "Flag a reminder with ⌘⇧F.", icon: Icon.Flag },
  urgent: { title: "Nothing urgent", description: "Mark a reminder urgent with ⌘⇧U.", icon: Icon.Alarm },
  overdue: {
    title: "Nothing overdue",
    description: "You're all caught up.",
    icon: { source: Icon.CheckCircle, tintColor: Color.Green },
  },
};

/**
 * The reminder list behind Today, Upcoming, Flagged, Search, and every list.
 * Date views come straight from the shared snapshot; list and smart-list views
 * add one ordered query each. `isRoot` is set when a command returns this view
 * directly: Raycast then shows the command's own title.
 */
export function RemindersView({
  initialView,
  searchBarPlaceholder,
  isRoot = false,
}: {
  initialView: ViewId;
  searchBarPlaceholder?: string;
  isRoot?: boolean;
}) {
  const [view, setView] = useState<ViewId>(initialView);
  const [showDetail, setShowDetail] = useCachedState("show-detail", false);
  const [showCompleted, setShowCompleted] = useState(false);
  const { snapshot, isLoading, revalidate, error: snapshotError } = useSnapshot();
  useBadges(snapshot?.lists);

  const listId = view.startsWith("list:") ? Number(view.slice(5)) : undefined;
  const smartId = view.startsWith("smart:") ? Number(view.slice(6)) : undefined;
  const listQuery = useListItems(listId, showCompleted);
  const smartQuery = useSmartListItems(smartId);
  const completedShown = view === "completed" || (view === "all" && showCompleted);
  const completedQuery = useCompletedItems(completedShown);

  const items = useMemo(() => {
    if (listId !== undefined) {
      return listQuery.data?.items ?? (snapshot?.items ?? []).filter((item) => item.listId === listId);
    }
    if (smartId !== undefined) return smartQuery.data?.items ?? [];
    if (view === "completed") return completedQuery.data?.items ?? [];
    if (view === "all" && showCompleted) return [...(snapshot?.items ?? []), ...(completedQuery.data?.items ?? [])];
    return snapshot?.items ?? [];
  }, [view, snapshot, listQuery.data, smartQuery.data, completedQuery.data, showCompleted]);

  const groups = useMemo(() => groupsFor(view, items, snapshot), [view, items, snapshot]);
  const listsById = useMemo(() => new Map((snapshot?.lists ?? []).map((list) => [list.id, list])), [snapshot]);
  const allItems = snapshot?.items ?? [];
  const crossList = listId === undefined;
  const loading = isLoading || listQuery.isLoading || smartQuery.isLoading || completedQuery.isLoading;
  const refresh = () => {
    revalidate();
    listQuery.revalidate();
    smartQuery.revalidate();
    completedQuery.revalidate();
  };
  const ordered = listId !== undefined && !listsById.get(listId)?.isGroup;
  const title = viewTitle(view, snapshot);
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  // Only the queries this view shows can report a failure.
  const viewError = listId !== undefined ? listQuery.error : smartId !== undefined ? smartQuery.error : undefined;
  const error = viewError ?? (completedShown ? completedQuery.error : undefined) ?? snapshotError;
  useFailureToast(error, total > 0, "Couldn't refresh reminders");

  function neighbors(group: Group, item: Reminder): Neighbors | undefined {
    if (!ordered) return undefined;
    const siblings = group.items.filter((other) => (other.parentID ?? null) === (item.parentID ?? null));
    const index = siblings.findIndex((other) => other.id === item.id);
    return {
      previous: siblings[index - 1],
      next: siblings[index + 1],
      parentCandidate: item.parentID === undefined ? siblings[index - 1] : undefined,
    };
  }

  function row(group: Group, item: Reminder, list?: ReminderList) {
    const parent = item.parentID !== undefined ? allItems.find((other) => other.id === item.parentID) : undefined;
    const nestedHere = !crossList && item.isSubtask;
    const subtitle = crossList
      ? [item.list, parent ? `↳ ${parent.title}` : item.section].filter(Boolean).join(" › ")
      : firstLine(item.notes, 60);
    return (
      <List.Item
        key={`${item.id}-${item.completed}`}
        id={String(item.id)}
        icon={reminderIcon(item, list)}
        title={nestedHere ? `↳  ${item.title}` : item.title}
        subtitle={showDetail ? undefined : subtitle}
        keywords={reminderKeywords(item)}
        accessories={showDetail ? undefined : reminderAccessories(item)}
        detail={
          showDetail ? (
            <ReminderDetail
              reminder={item}
              list={list}
              subtasks={(items.some((other) => other.parentID === item.id) ? items : allItems).filter(
                (other) => other.parentID === item.id,
              )}
            />
          ) : undefined
        }
        actions={
          <ReminderActions
            reminder={item}
            lists={snapshot?.lists ?? []}
            sections={snapshot?.sections ?? []}
            neighbors={neighbors(group, item)}
            showingDetail={showDetail}
            onToggleDetail={() => setShowDetail(!showDetail)}
            showingCompleted={showCompleted}
            onToggleCompleted={
              listId !== undefined || view === "all" ? () => setShowCompleted(!showCompleted) : undefined
            }
            onRefresh={refresh}
            renderSubtasks={(parentItem) => <SubtasksView parent={parentItem} />}
          />
        }
      />
    );
  }

  const empty = EMPTY[view] ?? {
    title: `No reminders in ${title}`,
    description: "Press ⌘N to add one.",
    icon: Icon.CheckList,
  };

  return (
    <List
      isLoading={loading}
      isShowingDetail={showDetail && total > 0}
      navigationTitle={isRoot ? undefined : `${title}${total ? ` · ${total}` : ""}`}
      searchBarPlaceholder={searchBarPlaceholder ?? `Search ${title}`}
      filtering={{ keepSectionOrder: true }}
      searchBarAccessory={<ViewDropdown view={view} onChange={setView} snapshot={snapshot} />}
    >
      {error && !loading ? (
        <FailureEmptyView error={error} title="Couldn't load reminders" onRetry={refresh} />
      ) : (
        <List.EmptyView
          title={loading && !snapshot ? "Loading reminders…" : empty.title}
          description={loading && !snapshot ? undefined : empty.description}
          icon={empty.icon}
          actions={
            <ActionPanel>
              <Action.Push
                title="New Reminder"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                target={
                  <ReminderForm defaults={{ listId, due: view === "today" ? asFullDay(new Date()) : undefined }} />
                }
              />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={refresh}
              />
              {listId !== undefined ? (
                <Action
                  title={showCompleted ? "Hide Completed" : "Show Completed"}
                  icon={Icon.Eye}
                  onAction={() => setShowCompleted(!showCompleted)}
                />
              ) : null}
            </ActionPanel>
          }
        />
      )}
      {groups
        .filter((group) => group.items.length > 0)
        .map((group) => (
          <List.Section
            key={group.id}
            title={group.title}
            subtitle={[group.subtitle, pluralize(group.items.length, "reminder")].filter(Boolean).join(" · ")}
          >
            {group.items.map((item) =>
              row(group, item, item.listId !== undefined ? listsById.get(item.listId) : undefined),
            )}
          </List.Section>
        ))}
    </List>
  );
}

function ViewDropdown({
  view,
  onChange,
  snapshot,
}: {
  view: ViewId;
  onChange: (view: ViewId) => void;
  snapshot?: Snapshot;
}) {
  const counts = snapshot?.counts;
  const countFor: Partial<Record<ViewId, number | undefined>> = {
    today: counts?.today,
    flagged: counts?.flagged,
    all: counts?.all,
  };
  return (
    <List.Dropdown tooltip="Choose a view" value={view} onChange={(value) => onChange(value as ViewId)}>
      <List.Dropdown.Section>
        {BUILT_IN.map((item) => (
          <List.Dropdown.Item
            key={item.id}
            value={item.id}
            title={countFor[item.id] !== undefined ? `${item.title}  ${countFor[item.id]}` : item.title}
            icon={item.icon}
          />
        ))}
      </List.Dropdown.Section>
      <List.Dropdown.Section title="Lists">
        {(snapshot?.lists ?? []).map((list) => (
          <List.Dropdown.Item
            key={list.id}
            value={`list:${list.id}`}
            title={`${list.title}${list.count ? `  ${list.count}` : ""}`}
            icon={listIcon(list)}
            keywords={[list.title]}
          />
        ))}
      </List.Dropdown.Section>
      {snapshot?.smartLists.some((smart) => smart.kind === "custom") ? (
        <List.Dropdown.Section title="Smart Lists">
          {snapshot.smartLists
            .filter((smart) => smart.kind === "custom")
            .map((smart) => (
              <List.Dropdown.Item
                key={smart.id}
                value={`smart:${smart.id}`}
                title={smart.name}
                icon={smartListIcon(smart)}
              />
            ))}
        </List.Dropdown.Section>
      ) : null}
    </List.Dropdown>
  );
}

/** A reminder's subtasks, from the shared snapshot. */
export function SubtasksView({ parent }: { parent: Reminder }) {
  const { snapshot, revalidate, isLoading } = useSnapshot();
  const [showDetail, setShowDetail] = useCachedState("show-detail", false);
  const items = (snapshot?.items ?? []).filter((item) => item.parentID === parent.id);
  const list = snapshot?.lists.find((item) => item.id === parent.listId);
  return (
    <List
      isLoading={isLoading}
      navigationTitle={`${parent.title} · Subtasks`}
      isShowingDetail={showDetail && items.length > 0}
    >
      {items.map((item) => (
        <List.Item
          key={item.id}
          icon={reminderIcon(item, list)}
          title={item.title}
          subtitle={showDetail ? undefined : firstLine(item.notes, 60)}
          accessories={showDetail ? undefined : reminderAccessories(item)}
          detail={showDetail ? <ReminderDetail reminder={item} list={list} subtasks={[]} /> : undefined}
          actions={
            <ReminderActions
              reminder={item}
              lists={snapshot?.lists ?? []}
              sections={snapshot?.sections ?? []}
              showingDetail={showDetail}
              onToggleDetail={() => setShowDetail(!showDetail)}
              onRefresh={revalidate}
            />
          }
        />
      ))}
    </List>
  );
}
