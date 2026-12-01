import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  deadlineSections,
  List as TwoDoList,
  sortByCompletionDateDesc,
  sortByStartThenDue,
  Tag,
  Task,
  twoDo,
} from "./2do";
import { loadScopeCounts, loadScopeTasks, titleWithCount } from "./scope-counts";
import { invalidateSmartLists, loadSmartLists } from "./smart-lists";
import { TaskItem } from "./task-item";

const FOCUSES = [
  ["all", "All", Icon.Tray],
  ["now", "Now", Icon.CircleProgress],
  ["later-today", "Later Today", Icon.Clock],
  ["today", "Today", Icon.Calendar],
  ["tomorrow", "Tomorrow", Icon.Calendar],
  ["starred", "Starred", Icon.Star],
  ["scheduled", "Scheduled", Icon.Clock],
  ["deadlines", "Deadlines", Icon.ExclamationMark],
  ["deadlines-not-later", "Deadlines (Not Later)", Icon.ExclamationMark],
  ["done", "Done", Icon.CheckCircle],
] as const;

const DEADLINE_SCOPES = new Set(["focus:deadlines", "focus:deadlines-not-later"]);
const DATED_SCOPES = new Set(["focus:now", "focus:later-today", "focus:today", "focus:tomorrow", "focus:scheduled"]);

function prepareTasks(scope: string, tasks: Task[]): Task[] {
  if (DATED_SCOPES.has(scope)) return sortByStartThenDue(tasks);
  if (scope === "focus:done") return sortByCompletionDateDesc(tasks);
  return tasks;
}

export default function Command() {
  const [scope, setScope] = useState<string>();
  const lists = useCachedPromise(() => twoDo<{ list: TwoDoList[] }>("list_lists").then((r) => r.list));
  const smartLists = useCachedPromise(loadSmartLists);
  const pausedTags = useCachedPromise(() =>
    twoDo<{ tags: (Tag & { paused: boolean })[] }>("list_tags").then((r) => r.tags.filter((t) => t.paused)),
  );
  const tasks = useCachedPromise(
    // Client-filtered scopes paginate the source until 200 matches; others use one capped query.
    (scope: string) => loadScopeTasks(scope),
    [scope ?? ""],
    { execute: !!scope },
  );

  const countScopes = useMemo(() => {
    if (!lists.data || !smartLists.data || !pausedTags.data) return [];
    return [
      ...FOCUSES.map(([id]) => `focus:${id}`),
      ...pausedTags.data.map((tag) => `paused-tag:${tag.tag_id}`),
      ...lists.data.map((l) => l.collection_id),
      ...smartLists.data.map((l) => l.collection_id),
    ];
  }, [lists.data, smartLists.data, pausedTags.data]);

  // Counts load after catalogs are ready and never block the task list spinner.
  const counts = useCachedPromise((scopes: string[]) => loadScopeCounts(scopes), [countScopes], {
    execute: countScopes.length > 0,
  });

  // When a Later Today start time arrives, the task joins Now and every scope that hides future starts.
  // Local midnight does the same for tasks starting tomorrow, even with no Later Today start pending.
  const nextStart = counts.data?.nextStart;
  const revalidateCounts = counts.revalidate;
  const revalidateTasks = tasks.revalidate;
  const [dayTick, setDayTick] = useState(0);
  const refreshedStart = useRef<number | undefined>(undefined);
  useEffect(() => {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
    const start = nextStart?.getTime();
    const refresh = () => {
      void revalidateCounts();
      if (scope) void revalidateTasks();
    };
    // A start that has already passed refreshes once, then stays out of the next boundary so
    // midnight is still armed while the counts reload.
    if (start !== undefined && start <= now.getTime() && refreshedStart.current !== start) {
      refreshedStart.current = start;
      refresh();
    }
    const upcoming = start !== undefined && start > now.getTime() ? start : Infinity;
    const id = setTimeout(
      () => {
        if (upcoming !== Infinity) refreshedStart.current = upcoming;
        refresh();
        setDayTick((n) => n + 1); // Re-arm for the next boundary, since nextStart may not change.
      },
      Math.min(upcoming, midnight) - now.getTime(),
    );
    return () => clearTimeout(id);
  }, [nextStart, scope, dayTick, revalidateCounts, revalidateTasks]);

  const [refreshEpoch, setRefreshEpoch] = useState(0);

  function reload() {
    void tasks.revalidate();
    void lists.revalidate();
    invalidateSmartLists();
    void smartLists.revalidate();
    void pausedTags.revalidate();
    void counts.revalidate();
  }

  // Bump so every visible project/checklist revalidates its child counts, not only the focused row.
  function refresh() {
    reload();
    setRefreshEpoch((n) => n + 1);
  }

  const shown = scope && tasks.data ? prepareTasks(scope, tasks.data) : undefined;
  const sections: [string, Task[]][] =
    scope && DEADLINE_SCOPES.has(scope) && shown ? deadlineSections(shown) : [["", shown ?? []]];
  const n = (value: string) => counts.data?.counts?.[value];

  return (
    <List
      isLoading={tasks.isLoading || lists.isLoading || pausedTags.isLoading}
      searchBarPlaceholder="Filter tasks"
      searchBarAccessory={
        <List.Dropdown tooltip="Scope" storeValue onChange={setScope}>
          <List.Dropdown.Section>
            {FOCUSES.map(([id, title, icon]) => (
              <List.Dropdown.Item
                key={id}
                value={`focus:${id}`}
                title={titleWithCount(title, n(`focus:${id}`))}
                icon={icon}
              />
            ))}
          </List.Dropdown.Section>
          {pausedTags.data && pausedTags.data.length > 0 && (
            <List.Dropdown.Section title="Paused">
              {pausedTags.data.map((tag) => (
                <List.Dropdown.Item
                  key={tag.tag_id}
                  value={`paused-tag:${tag.tag_id}`}
                  title={titleWithCount(`Paused: ${tag.title}`, n(`paused-tag:${tag.tag_id}`))}
                  icon={Icon.Pause}
                />
              ))}
            </List.Dropdown.Section>
          )}
          <List.Dropdown.Section title="Lists">
            {lists.data?.map((l) => (
              <List.Dropdown.Item
                key={l.collection_id}
                value={l.collection_id}
                title={titleWithCount(l.title, n(l.collection_id))}
              />
            ))}
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Smart Lists">
            {smartLists.data?.map((l) => (
              <List.Dropdown.Item
                key={l.collection_id}
                value={l.collection_id}
                title={titleWithCount(l.title, n(l.collection_id))}
              />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {!tasks.isLoading && (
        <List.EmptyView
          icon={Icon.CheckCircle}
          title="No Tasks"
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={refresh}
              />
            </ActionPanel>
          }
        />
      )}
      {sections.map(
        ([title, sectionTasks]) =>
          sectionTasks.length > 0 && (
            <List.Section key={title || "tasks"} title={title || undefined}>
              {sectionTasks.map((t) => (
                <TaskItem key={t.task_id} task={t} onChange={reload} onRefresh={refresh} refreshEpoch={refreshEpoch} />
              ))}
            </List.Section>
          ),
      )}
    </List>
  );
}
