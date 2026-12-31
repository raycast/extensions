import { ActionPanel, Color, getPreferenceValues, Icon, List } from "@raycast/api";
import { useState } from "react";
import { DateTime } from "luxon";
import {
  childNotes,
  closedToday,
  doingTasks,
  groupOf,
  sortKey,
  compareTasks,
  comparePriorityFirst,
  sortsByPriority,
  TaskGroup,
  today,
  MarkdownTask,
  whenOf,
  inList,
  TaskListName,
} from "../../api/tasks.service";

export type { TaskListName };
import { areaFromValue, areaValue, groupByArea, groupByPlace, matchesPlace } from "../../api/areas";
import { AddTaskAction, SearchAllTasksAction, TaskActions, TaskActionContext } from "./TaskActions";
import { useTaskData } from "./useTaskData";
import { LoadErrorView } from "./LoadErrorView";
import { TaskListDetail, useDetailToggle } from "./taskDetailContent";
import {
  deadlineColor,
  displayTitle,
  areaIcon,
  notesPreview,
  placeKeywords,
  priorityAccessory,
  projectTag,
  scheduleItems,
  shortDate,
  statusIcons,
  taskKey,
  waitingIcon,
  doingIcon,
} from "./taskUi";

const LIST_TITLES: Record<TaskListName, string> = {
  today: "Today",
  upcoming: "Upcoming",
  anytime: "Anytime",
  inbox: "Inbox",
  waiting: "Waiting For",
  all: "All Open",
};
const ALL_PROJECTS = "all";
const BUCKET_TITLES: Record<TaskGroup, string> = {
  overdue: "Overdue",
  today: "Today",
  upcoming: "Upcoming",
  anytime: "Anytime",
};

interface Section {
  key: string;
  title?: string;
  tasks: MarkdownTask[];
  completedSection?: boolean;
  /** Grouped by project or area, so rows don't repeat it */
  byPlace?: boolean;
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function accessories(task: MarkdownTask, now: string, showStart: boolean): List.Item.Accessory[] {
  const out: List.Item.Accessory[] = priorityAccessory(task);
  const start = whenOf(task);
  if (showStart && start)
    out.push(
      task.waiting
        ? {
            icon: { source: Icon.Hourglass, tintColor: start <= now ? Color.Orange : undefined },
            text: shortDate(start),
            tooltip: `Follow up ${start}`,
          }
        : { icon: Icon.Calendar, text: shortDate(start), tooltip: `When ${start}` }
    );
  if (task.waiting && !start && task.created) {
    // No follow-up date: show how long it's been sitting, from the created date.
    const days = Math.max(0, Math.round(DateTime.fromISO(now).diff(DateTime.fromISO(task.created), "days").days));
    out.push({ icon: Icon.Clock, text: `${days}d`, tooltip: `Created ${task.created}` });
  }
  if (task.due) {
    const color = deadlineColor(task.due, now);
    out.push({
      text: { value: shortDate(task.due), color },
      icon: { source: Icon.Flag, tintColor: color },
      tooltip: `Deadline ${task.due}`,
    });
  }
  return out;
}

/**
 * Things-style task list. With `list` set the dropdown filters by area or project (like Things' tag filter);
 * without it the dropdown switches lists, areas and projects.
 */
export function TaskList(props: { list?: TaskListName }) {
  const { groupBy, showCompletedToday } = getPreferenceValues<Preferences.ViewTasksCommand>();
  const data = useTaskData();
  const { root, tasks, projects, areas, settings, loading, error, reload, patch } = data;
  const [searchText, setSearchText] = useState("");
  const [showingDetail, toggleDetail] = useDetailToggle();
  const [selection, setSelection] = useState<string>(props.list ? ALL_PROJECTS : "today");

  const now = today();
  const list: TaskListName =
    props.list ?? ((LIST_TITLES as Record<string, string>)[selection] ? (selection as TaskListName) : "all");
  // A project or inbox note path, or an area value.
  const filter = props.list
    ? selection === ALL_PROJECTS
      ? undefined
      : selection
    : selection.startsWith("note:")
    ? selection.slice(5)
    : areaFromValue(selection) !== undefined
    ? selection
    : undefined;
  const matches = (t: MarkdownTask) => matchesPlace(t, filter);

  // The doing task floats above every list, whatever its dates or project, so it is never out of sight.
  const doing = doingTasks(tasks);
  const open = tasks
    .filter((t) => t.status === "open" && !t.doing && matches(t))
    .filter((t) => (filter && !props.list ? true : inList(t, list, settings.inboxNotePath, now)))
    .sort((a, b) => (sortsByPriority(list) ? comparePriorityFirst(a, b) : compareTasks(a, b)) || a.line - b.line);

  const showClosed = showCompletedToday !== false && (list === "today" || !!filter);
  const closed = showClosed ? tasks.filter((t) => closedToday(t, now) && matches(t)) : [];

  const sections: Section[] = doing.length ? [{ key: "doing", title: "Doing", tasks: doing }] : [];
  const byDate = list === "upcoming";
  if (list === "waiting") {
    // Follow-ups due first, then later follow-ups, then ones with no date.
    const followUp = (t: MarkdownTask) => whenOf(t);
    const buckets: [string, string, (t: MarkdownTask) => boolean][] = [
      ["follow-up", "Follow Up", (t) => !!followUp(t) && followUp(t)! <= now],
      ["later", "Later", (t) => !!followUp(t) && followUp(t)! > now],
      ["no-date", "No Follow-Up Date", (t) => !followUp(t)],
    ];
    for (const [key, title, test] of buckets) {
      const items = open.filter(test);
      if (items.length) sections.push({ key, title, tasks: items });
    }
  } else if (byDate) {
    // Things' Upcoming: one section per day.
    const days = new Map<string, MarkdownTask[]>();
    for (const t of open) {
      const day = sortKey(t);
      days.set(day, [...(days.get(day) ?? []), t]);
    }
    for (const [day, items] of days) sections.push({ key: day, title: shortDate(day), tasks: items });
  } else if (groupBy === "date") {
    for (const bucket of ["overdue", "today", "upcoming", "anytime"] as TaskGroup[]) {
      const items = open.filter((t) => groupOf(t, now) === bucket);
      if (items.length) sections.push({ key: bucket, title: BUCKET_TITLES[bucket], tasks: items });
    }
  } else {
    for (const { key, title, isInbox, tasks: items } of groupByPlace(open, settings.inboxNotePath, areas)) {
      sections.push({
        key,
        // The Inbox group goes untitled at the top, unless a Doing section is above it: Raycast would show
        // untitled rows as part of that section.
        title: !isInbox || filter ? title : doing.length ? "Inbox" : undefined,
        tasks: items,
        byPlace: true,
      });
    }
  }
  if (closed.length) sections.push({ key: "closed", title: "Completed Today", tasks: closed, completedSection: true });

  const ctx: TaskActionContext | undefined = root
    ? {
        root,
        settings,
        projects,
        reload,
        patch,
        searchText,
        areas,
        project: filter,
        detail: { showing: showingDetail, toggle: toggleDetail },
      }
    : undefined;
  /** Projects without an area, then each area with its projects, like Things' sidebar; `prefix` keeps projects apart from list names. */
  const placeSections = (prefix = "") =>
    groupByArea(projects, areas).map(({ area, items }) => (
      <List.Dropdown.Section key={area?.key ?? ""} title={area ? undefined : "Projects"}>
        {area ? <List.Dropdown.Item title={area.name} value={areaValue(area.key)} icon={areaIcon} /> : null}
        {items.map((p) => (
          <List.Dropdown.Item
            key={p.relativePath}
            title={p.title}
            value={prefix + p.relativePath}
            icon={Icon.List}
            keywords={area ? [area.name] : undefined}
          />
        ))}
      </List.Dropdown.Section>
    ));

  const renderItem = (task: MarkdownTask, section: Section) => {
    const overdue = task.status === "open" && groupOf(task, now) === "overdue";
    const showProject = !section.byPlace;
    return (
      <List.Item
        key={taskKey(task)}
        icon={
          task.status === "open" && task.doing
            ? doingIcon
            : overdue
            ? { source: Icon.Circle, tintColor: Color.Red }
            : task.status === "open" && task.waiting
            ? waitingIcon
            : list !== "today" && task.status === "open" && groupOf(task, now) === "today"
            ? scheduleItems.today.icon
            : statusIcons[task.status]
        }
        title={displayTitle(task)}
        // With the panel open, the row is just the title; the panel shows notes, dates and project.
        subtitle={showingDetail ? undefined : notesPreview(task)}
        detail={showingDetail ? <TaskListDetail task={task} /> : undefined}
        keywords={[...placeKeywords(task), ...childNotes(task).map((l) => l.trim())]}
        accessories={
          showingDetail
            ? undefined
            : [...accessories(task, now, !byDate && list !== "today"), ...(showProject ? [projectTag(task)] : [])]
        }
        actions={ctx ? <TaskActions task={task} ctx={ctx} /> : undefined}
      />
    );
  };

  return (
    <List
      isLoading={loading}
      isShowingDetail={showingDetail}
      searchBarPlaceholder="Filter by title, notes or project"
      onSearchTextChange={setSearchText}
      filtering
      searchBarAccessory={
        props.list ? (
          <List.Dropdown tooltip="Filter by Area or Project" value={selection} onChange={setSelection} storeValue>
            <List.Dropdown.Section>
              <List.Dropdown.Item title="All" value={ALL_PROJECTS} icon={Icon.Layers} />
              <List.Dropdown.Item title="Inbox" value={settings.inboxNotePath} icon={Icon.Tray} />
            </List.Dropdown.Section>
            {placeSections()}
          </List.Dropdown>
        ) : (
          <List.Dropdown tooltip="List" value={selection} onChange={setSelection} storeValue>
            <List.Dropdown.Section>
              {(Object.keys(LIST_TITLES) as TaskListName[]).map((name) => (
                <List.Dropdown.Item key={name} value={name} title={LIST_TITLES[name]} />
              ))}
            </List.Dropdown.Section>
            {placeSections("note:")}
          </List.Dropdown>
        )
      }
    >
      {error ? (
        <LoadErrorView error={error} onRetry={reload} />
      ) : (
        <List.EmptyView
          icon={searchText ? Icon.MagnifyingGlass : Icon.CheckCircle}
          title={
            searchText
              ? "No matching tasks"
              : `Nothing in ${
                  areaFromValue(filter) !== undefined ? "this area" : filter ? "this project" : LIST_TITLES[list]
                }`
          }
          description={searchText ? "Cmd+F searches all tasks" : `Today is ${DateTime.now().toFormat("cccc, LLL d")}`}
          actions={
            <ActionPanel>
              <SearchAllTasksAction searchText={searchText} />
              <AddTaskAction text={searchText} project={filter} />
            </ActionPanel>
          }
        />
      )}
      {sections.map((section) =>
        section.title === undefined ? (
          section.tasks.map((t) => renderItem(t, section))
        ) : (
          <List.Section key={section.key} title={section.title} subtitle={plural(section.tasks.length, "task")}>
            {section.tasks.map((t) => renderItem(t, section))}
          </List.Section>
        )
      )}
    </List>
  );
}
