import {
  Cache,
  Color,
  confirmAlert,
  getPreferenceValues,
  Icon,
  Image,
  Keyboard,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
  openCommandPreferences,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { DateTime } from "luxon";
import { useState } from "react";
import {
  closedToday,
  deleteTask,
  editTaskLine,
  groupOf,
  lineEdits,
  moveTask,
  sortKey,
  taskUrls,
  today,
  MarkdownTask,
  withoutWaitingTag,
  followUpDate,
} from "./api/tasks.service";
import { useTaskData } from "./components/tasks/useTaskData";
import { getTaskRoot } from "./api/taskSettings";
import {
  nextMonday,
  openNoteUrl,
  openTaskUrl,
  showTaskTitle,
  relativeDay,
  waitingIcon,
  scheduleItems,
  statusIcons,
  taskKey,
} from "./components/tasks/taskUi";
const TasksIcon: Image.ImageLike = Icon.CheckList;

const MENU_BAR_TITLE_LIMIT = 30;
const ROW_TITLE_LIMIT = 60;
const ALL = "all";
const cache = new Cache();
const TASKS_KEY = "tasks-menu-bar";
const FILTER_KEY = "tasks-menu-bar-project";

const mac = (modifiers: ("cmd" | "opt" | "shift")[], key: Keyboard.KeyEquivalent): Keyboard.Shortcut => ({
  macOS: { modifiers, key },
  Windows: { modifiers: modifiers.map((m) => (m === "cmd" ? "ctrl" : m === "opt" ? "alt" : m)), key },
});

function truncate(text: string, limit: number) {
  return text.length > limit ? text.substring(0, limit) + "…" : text;
}

function readCachedTasks(): MarkdownTask[] {
  try {
    return JSON.parse(cache.get(TASKS_KEY) ?? "[]");
  } catch {
    return [];
  }
}

export default function TasksMenuBar() {
  const { titleMode, iconMode, showCompletedToday, hideWhenEmpty, shouldShowShortcuts } =
    getPreferenceValues<Preferences.TasksMenuBar>();
  const { root, tasks, projects, settings, loading, reload } = useTaskData(readCachedTasks(), (fresh) =>
    cache.set(TASKS_KEY, JSON.stringify(fresh.filter((t) => t.status === "open" || closedToday(t))))
  );
  // Picked from the "Select Project" submenu; persists across launches.
  const [projectFilter, setProjectFilterState] = useState<string>(cache.get(FILTER_KEY) ?? ALL);
  // Raycast unloads a menu bar command once isLoading is false, so keep it loaded while actions run.
  const [pending, setPending] = useState(0);

  // The first render can come from cache before the tasks folder resolves, so actions resolve it themselves.
  const getRoot = async () => root ?? (await getTaskRoot(settings));

  /** Runs an action, refetches, and toasts `success` unless the action returns false (e.g. cancelled). */
  async function runAction(action: () => Promise<void | false>, success?: string) {
    setPending((n) => n + 1);
    try {
      const result = await action();
      if (result === false) return;
      await reload();
      if (success) await showToast({ style: Toast.Style.Success, title: success });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Action failed",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setPending((n) => n - 1);
    }
  }

  const editLine = (task: MarkdownTask, fn: (l: string) => string, success: string) =>
    runAction(async () => {
      await editTaskLine((await getRoot()).path, task, fn);
    }, success);

  function selectProject(value: string) {
    cache.set(FILTER_KEY, value);
    setProjectFilterState(value);
  }

  const now = today();
  const matches = (t: MarkdownTask) => projectFilter === ALL || t.relativePath === projectFilter;
  const openTasks = tasks
    .filter((t) => t.status === "open" && matches(t))
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
  const overdue = openTasks.filter((t) => groupOf(t, now) === "overdue");
  const dueTodayAll = openTasks.filter((t) => groupOf(t, now) === "today");
  // Waiting tasks whose follow-up has arrived get their own section, so they read as "chase this", not "do this".
  const dueToday = dueTodayAll.filter((t) => !t.waiting);
  const followUps = dueTodayAll.filter((t) => t.waiting);
  const doneToday = showCompletedToday ? tasks.filter((t) => closedToday(t, now) && matches(t)) : [];

  const counts = { overdue: overdue.length, today: dueTodayAll.length, done: doneToday.length };
  const isEmpty = counts.overdue + counts.today + counts.done === 0;
  const isLoading = loading || pending > 0;
  const firstTask = overdue[0] ?? dueToday[0] ?? followUps[0];
  const filterTitle =
    projectFilter === ALL
      ? "All"
      : projectFilter === settings.inboxNotePath
      ? "Inbox"
      : projects.find((p) => p.relativePath === projectFilter)?.title ?? "All";

  const summary = showCompletedToday
    ? `${counts.overdue} overdue · ${counts.today} due today · ${counts.done} completed today`
    : `${counts.overdue} overdue · ${counts.today} due today`;

  let title = "";
  if (titleMode === "counts") {
    title = showCompletedToday
      ? `${counts.overdue} · ${counts.today} · ${counts.done}`
      : `${counts.overdue} · ${counts.today}`;
  } else if (titleMode === "firstTask" && firstTask) {
    title = truncate(withoutWaitingTag(firstTask.title), MENU_BAR_TITLE_LIMIT);
  }

  const statusIcon: Image.ImageLike | undefined =
    counts.overdue > 0
      ? { source: Icon.ExclamationMark, tintColor: Color.Red }
      : counts.today === 0 && counts.done > 0
      ? { source: Icon.CheckCircle, tintColor: Color.Green }
      : undefined;
  let icon: Image.ImageLike | undefined =
    iconMode === "never" ? undefined : iconMode === "status" ? statusIcon : statusIcon ?? TasksIcon;
  if (!icon && !title) icon = TasksIcon;

  if (hideWhenEmpty && isEmpty && !isLoading) return null;

  const destinations = [
    { title: "Inbox", relativePath: settings.inboxNotePath, icon: Icon.Tray },
    ...projects.map((p) => ({ title: p.title, relativePath: p.relativePath, icon: Icon.List })),
  ];

  function remove(task: MarkdownTask, confirm: boolean) {
    return runAction(async () => {
      const v = await getRoot();
      if (confirm) {
        const confirmed = await confirmAlert({
          title: "Delete Task",
          message: `Delete "${withoutWaitingTag(task.title)}" and its sub-items from ${task.note}?`,
          icon: { source: Icon.Trash, tintColor: Color.Red },
        });
        if (!confirmed) return false;
      }
      await deleteTask(v.path, task);
    }, "Deleted task");
  }

  function setStart(task: MarkdownTask, date: Date | null, success: string) {
    return editLine(task, (l) => lineEdits.setWhen(l, date), success);
  }

  function setDue(task: MarkdownTask, date: Date | null, success: string) {
    return editLine(task, (l) => lineEdits.setDate(l, "due", date), success);
  }

  function renderTask(task: MarkdownTask, rowTitle: string) {
    const urls = taskUrls(task);
    const show = () => runAction(async () => open(openTaskUrl(await getRoot(), task)));
    return (
      <MenuBarExtra.Submenu key={taskKey(task)} title={rowTitle} icon={task.waiting ? waitingIcon : Icon.Circle}>
        <MenuBarExtra.Section>
          <MenuBarExtra.Item title={withoutWaitingTag(task.title)} subtitle={task.note} onAction={show} />
        </MenuBarExtra.Section>

        <MenuBarExtra.Section>
          <MenuBarExtra.Item
            title="Complete"
            icon={statusIcons.completed}
            onAction={() => editLine(task, (l) => lineEdits.complete(l), "Marked as Completed")}
          />
          <MenuBarExtra.Item
            title="Cancel"
            icon={statusIcons.cancelled}
            onAction={() => editLine(task, (l) => lineEdits.cancel(l), "Marked as Canceled")}
          />
          {task.waiting ? (
            <MenuBarExtra.Item
              title="Stop Waiting"
              icon={Icon.ArrowCounterClockwise}
              onAction={() => editLine(task, (l) => lineEdits.setWaiting(l, false), "No longer waiting")}
            />
          ) : (
            <MenuBarExtra.Item
              title="Mark as Waiting"
              icon={waitingIcon}
              onAction={() => {
                const days = settings.waitingFollowUpDays;
                return editLine(
                  task,
                  (l) => lineEdits.setWaiting(l, true, days ? followUpDate(days) : null),
                  days ? `Waiting, follow up in ${days} days` : "Marked as Waiting"
                );
              }}
            />
          )}
          <MenuBarExtra.Item title={showTaskTitle()} icon={Icon.ArrowNe} onAction={show} />
          {urls.length > 0 ? (
            <MenuBarExtra.Item
              title={urls.length === 1 ? "Open URL from Notes" : `Open ${urls.length} URLs from Notes`}
              icon={Icon.Link}
              onAction={() =>
                runAction(async () => {
                  await Promise.all(urls.map((u) => open(u)));
                })
              }
            />
          ) : null}
        </MenuBarExtra.Section>

        <MenuBarExtra.Section>
          <MenuBarExtra.Submenu title={task.waiting ? "Change Follow-Up" : "Schedule"} icon={Icon.Calendar}>
            <MenuBarExtra.Item
              {...scheduleItems.today}
              onAction={() => setStart(task, relativeDay(0), "Scheduled for Today")}
            />
            <MenuBarExtra.Item
              {...scheduleItems.tomorrow}
              onAction={() => setStart(task, relativeDay(1), "Scheduled for Tomorrow")}
            />
            <MenuBarExtra.Item
              {...scheduleItems.nextWeek}
              onAction={() => setStart(task, nextMonday(), "Scheduled for Next Week")}
            />
            {task.waiting ? (
              <MenuBarExtra.Item
                title="No Follow-Up Date"
                icon={Icon.Hourglass}
                onAction={() => setStart(task, null, "Removed follow-up date")}
              />
            ) : (
              <MenuBarExtra.Item {...scheduleItems.anytime} onAction={() => setStart(task, null, "Moved to Anytime")} />
            )}
          </MenuBarExtra.Submenu>
          <MenuBarExtra.Submenu title="Deadline" icon={Icon.Flag}>
            <MenuBarExtra.Item title="Today" onAction={() => setDue(task, relativeDay(0), "Due today")} />
            <MenuBarExtra.Item title="Tomorrow" onAction={() => setDue(task, relativeDay(1), "Due tomorrow")} />
            <MenuBarExtra.Item
              title="Remove Deadline"
              icon={Icon.XMarkCircle}
              onAction={() => setDue(task, null, "Removed deadline")}
            />
          </MenuBarExtra.Submenu>
          <MenuBarExtra.Submenu title="Move To" icon={Icon.ArrowRight}>
            {destinations
              .filter((d) => d.relativePath !== task.relativePath)
              .map((d) => (
                <MenuBarExtra.Item
                  key={d.relativePath}
                  title={d.title}
                  icon={d.icon}
                  onAction={() =>
                    runAction(async () => {
                      await moveTask((await getRoot()).path, task, d.relativePath, settings.heading, settings.position);
                    }, `Moved to ${d.title}`)
                  }
                />
              ))}
          </MenuBarExtra.Submenu>
        </MenuBarExtra.Section>

        <MenuBarExtra.Section>
          <MenuBarExtra.Item
            title="Delete Task…"
            icon={{ source: Icon.Trash, tintColor: Color.Red }}
            onAction={() => remove(task, true)}
            alternate={
              <MenuBarExtra.Item
                title="Delete Task"
                icon={{ source: Icon.Trash, tintColor: Color.Red }}
                onAction={() => remove(task, false)}
              />
            }
          />
        </MenuBarExtra.Section>
      </MenuBarExtra.Submenu>
    );
  }

  const launch = (name: string) => () => launchCommand({ name, type: LaunchType.UserInitiated });
  const noteShortcut = (title: string, relativePath: string) => (
    <MenuBarExtra.Item
      key={relativePath}
      title={title}
      icon={Icon.List}
      onAction={() => runAction(async () => open(openNoteUrl(await getRoot(), relativePath)))}
    />
  );

  return (
    <MenuBarExtra icon={icon} title={title} tooltip={summary} isLoading={isLoading}>
      {titleMode === "firstTask" && firstTask ? (
        <MenuBarExtra.Item
          title="Complete"
          icon={statusIcons.completed}
          onAction={() => editLine(firstTask, (l) => lineEdits.complete(l), "Marked as Completed")}
        />
      ) : null}

      {overdue.length > 0 ? (
        <MenuBarExtra.Section title="Overdue">
          {overdue.map((t) =>
            renderTask(
              t,
              `${truncate(withoutWaitingTag(t.title), ROW_TITLE_LIMIT)}  (${DateTime.fromISO(t.due ?? now).toFormat(
                "LLL d"
              )})`
            )
          )}
        </MenuBarExtra.Section>
      ) : null}

      <MenuBarExtra.Section title="Today">
        {dueToday.length > 0 ? (
          dueToday.map((t) => renderTask(t, truncate(withoutWaitingTag(t.title), ROW_TITLE_LIMIT)))
        ) : (
          <MenuBarExtra.Item title="Nothing due today" />
        )}
      </MenuBarExtra.Section>

      {followUps.length > 0 ? (
        <MenuBarExtra.Section title="Follow Up">
          {followUps.map((t) => renderTask(t, truncate(withoutWaitingTag(t.title), ROW_TITLE_LIMIT)))}
        </MenuBarExtra.Section>
      ) : null}

      {doneToday.length > 0 ? (
        <MenuBarExtra.Section title="Completed Today">
          {doneToday.map((t) => (
            <MenuBarExtra.Item
              key={taskKey(t)}
              title={truncate(withoutWaitingTag(t.title), ROW_TITLE_LIMIT)}
              tooltip={t.title}
              icon={statusIcons[t.status]}
              onAction={() => runAction(async () => open(openTaskUrl(await getRoot(), t)))}
            />
          ))}
        </MenuBarExtra.Section>
      ) : null}

      {shouldShowShortcuts ? (
        <>
          <MenuBarExtra.Section>
            <MenuBarExtra.Item
              title="Inbox"
              icon={{ source: Icon.Tray, tintColor: Color.Blue }}
              shortcut={mac(["cmd", "opt"], "i")}
              onAction={launch("showInboxTasksCommand")}
            />
            <MenuBarExtra.Item
              {...scheduleItems.today}
              shortcut={mac(["cmd", "opt"], "t")}
              onAction={launch("showTodayTasksCommand")}
            />
            <MenuBarExtra.Item
              title="Upcoming"
              icon={{ source: Icon.Calendar, tintColor: Color.Red }}
              shortcut={mac(["cmd", "opt"], "u")}
              onAction={launch("showUpcomingTasksCommand")}
            />
            <MenuBarExtra.Item
              title="Anytime"
              icon={{ source: Icon.Layers, tintColor: Color.Blue }}
              shortcut={mac(["cmd", "opt"], "a")}
              onAction={launch("showAnytimeTasksCommand")}
            />
            <MenuBarExtra.Item
              title="Waiting For"
              icon={waitingIcon}
              shortcut={mac(["cmd", "opt"], "w")}
              onAction={launch("showWaitingTasksCommand")}
            />
          </MenuBarExtra.Section>
          {projects.length > 0 ? (
            <MenuBarExtra.Section>
              {projects.slice(0, 6).map((p) => noteShortcut(p.title, p.relativePath))}
              {projects.length > 6 ? (
                <MenuBarExtra.Submenu title="More" icon={Icon.Ellipsis}>
                  {projects.slice(6).map((p) => noteShortcut(p.title, p.relativePath))}
                </MenuBarExtra.Submenu>
              ) : null}
            </MenuBarExtra.Section>
          ) : null}
        </>
      ) : null}

      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Search Tasks"
          icon={Icon.MagnifyingGlass}
          shortcut={mac(["cmd"], "f")}
          onAction={launch("searchTasksCommand")}
        />
        <MenuBarExtra.Item
          title="Add New Task"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={launch("captureTaskCommand")}
        />
        <MenuBarExtra.Submenu title={`Select Project (${filterTitle})`} icon={Icon.Filter}>
          <MenuBarExtra.Section>
            <MenuBarExtra.Item
              title="All"
              icon={projectFilter === ALL ? Icon.Check : Icon.Layers}
              onAction={() => selectProject(ALL)}
            />
            <MenuBarExtra.Item
              title="Inbox"
              icon={projectFilter === settings.inboxNotePath ? Icon.Check : Icon.Tray}
              onAction={() => selectProject(settings.inboxNotePath)}
            />
          </MenuBarExtra.Section>
          <MenuBarExtra.Section title="Projects">
            {projects.map((p) => (
              <MenuBarExtra.Item
                key={p.relativePath}
                title={p.title}
                icon={projectFilter === p.relativePath ? Icon.Check : Icon.List}
                onAction={() => selectProject(p.relativePath)}
              />
            ))}
          </MenuBarExtra.Section>
        </MenuBarExtra.Submenu>
        <MenuBarExtra.Item
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={() => runAction(async () => {})}
        />
        <MenuBarExtra.Item
          title="Configure Command"
          icon={Icon.Gear}
          shortcut={mac(["cmd", "shift"], ",")}
          onAction={openCommandPreferences}
          alternate={
            <MenuBarExtra.Item title="Configure Extension" icon={Icon.Gear} onAction={openExtensionPreferences} />
          }
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
