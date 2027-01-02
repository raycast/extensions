import {
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
  openCommandPreferences,
  showHUD,
} from "@raycast/api";
import { useMemo } from "react";
import { startTimerForTask } from "./actions/start-timer";
import {
  formatErrorMessage,
  SERVER_UPDATE_TITLE,
  ServerUpdateRequiredError,
} from "./api/errors";
import { getExtensionPreferences, getOpenTodoClient } from "./api/instance";
import { useHabits } from "./hooks/useHabits";
import type { Task } from "./api/types";
import { useMenuBarConfig } from "./hooks/useMenuBarConfig";
import { clearRunningEntry, useOpenTodoData } from "./hooks/useOpenTodoData";
import { useTaskLists } from "./hooks/useTaskLists";
import {
  clearCompletedFocus,
  setFocusedTaskId,
  useFocusedTaskId,
  useActiveWorkspace,
} from "./hooks/useWorkspace";
import {
  addDaysYmd,
  formatElapsedMs,
  getLocalToday,
  isTaskInToday,
  isTaskOverdue,
  isTaskSomeday,
  isTaskUpcoming,
} from "./lib/dates";
import { safeText } from "./lib/e2ee";
import {
  completionPatch,
  setTaskCompletion,
  taskPlans,
} from "./lib/work-blocks";
import { isHabitDueToday } from "./lib/habits";
import {
  projectListTasks,
  taskListKey,
  type TaskListRequest,
} from "./lib/task-lists";
import {
  isCountableSection,
  MenuBarSectionConfig,
  selectPrimaryMenuBarView,
} from "./lib/menu-bar-config";
import { isTaskAvailable } from "./lib/urgency";
import { getFocusWebUrl, getSavedViewWebUrl, getTaskWebUrl } from "./lib/urls";
import { ALL_WORKSPACES_ID, isWorkspaceFeatureEnabled } from "./lib/workspaces";

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(1, max - 1))}…`;
}

async function safeLaunchCommand(
  options: Parameters<typeof launchCommand>[0],
  label: string,
): Promise<void> {
  try {
    await launchCommand(options);
  } catch {
    await showHUD(`Could not open ${label} (command may be disabled)`);
  }
}

export default function MenuBarCommand() {
  const cmdPrefs = getPreferenceValues<Preferences.MenuBar>();
  const extPrefs = getExtensionPreferences();
  const maxWidth = Math.max(15, Number(cmdPrefs.maxTaskWidth) || 38);
  const today = getLocalToday();

  const { config, updateConfig, isLoading: configLoading } = useMenuBarConfig();
  const { focusedTaskId, onFocusChanged } = useFocusedTaskId();

  const core = useOpenTodoData({ silentError: true });
  const { data, isRefreshing: isLoading, partitioner } = core;
  const hasHabitsSection = config.sections.some(
    (s) => s.type === "habits" && s.enabled,
  );

  const {
    habits,
    records,
    today: habitToday,
    logHabit,
    isLoading: habitsLoading,
  } = useHabits(data?.tasks, { enabled: hasHabitsSection, silent: true });

  const workspaces = data?.workspaces ?? [];
  const wsState = useActiveWorkspace(workspaces, { allowAll: true });
  const strictWsId = wsState.isLoaded
    ? (wsState.activeWorkspace?.id ?? "")
    : "";

  const wsProjects = useMemo(() => {
    if (!data || !partitioner) return [];
    return partitioner
      .filterProjects(data.projects, strictWsId)
      .filter((p) => !p.deleted_at && !p.archived)
      .sort((a, b) => safeText(a.name).localeCompare(safeText(b.name)));
  }, [data, partitioner, strictWsId]);

  const wsViews = useMemo(() => {
    if (!data || !partitioner) return [];
    return partitioner
      .filterViews(data.views, strictWsId)
      .filter((v) => !v.deleted_at && v.kind !== "dashboard")
      .sort((a, b) => safeText(a.name).localeCompare(safeText(b.name)));
  }, [data, partitioner, strictWsId]);

  const viewSections = useMemo(() => {
    const sections = new Map<string, TaskListRequest>();
    if (!data || !partitioner) return sections;
    for (const sec of config.sections) {
      if (!sec.enabled) continue;
      if (
        sec.type === "custom-filter" &&
        sec.query &&
        wsState.isLoaded &&
        wsState.selectedId
      ) {
        sections.set(sec.id, {
          query: sec.query,
          workspaceId: wsState.selectedId,
        });
      }
      if (sec.type !== "saved-view" || !sec.targetId) continue;
      const view = data.views.find((v) => v.id === sec.targetId);
      if (
        view &&
        !view.deleted_at &&
        view.kind !== "dashboard" &&
        partitioner.getViewWorkspaceId(view) === (sec.workspaceId ?? strictWsId)
      ) {
        sections.set(sec.id, view.id);
      }
    }
    return sections;
  }, [
    config.sections,
    data,
    partitioner,
    strictWsId,
    wsState.selectedId,
    wsState.isLoaded,
  ]);
  const {
    views,
    isLoading: viewsLoading,
    optimisticMutate,
  } = useTaskLists(core, [...viewSections.values()]);

  const pendingHabits = useMemo(() => {
    if (!hasHabitsSection || !partitioner) return [];
    const strictWs = wsState.activeWorkspace;
    if (
      strictWs &&
      !wsState.isAllWorkspaces &&
      !isWorkspaceFeatureEnabled(strictWs, "habits")
    ) {
      return [];
    }
    return partitioner
      .filterHabits(
        habits,
        wsState.isAllWorkspaces ? ALL_WORKSPACES_ID : strictWsId,
      )
      .filter((h) => isHabitDueToday(h, habitToday, records.get(h.id)));
  }, [
    hasHabitsSection,
    habitToday,
    records,
    partitioner,
    habits,
    wsState.activeWorkspace,
    wsState.isAllWorkspaces,
    strictWsId,
  ]);

  const tasksBySectionId = useMemo(() => {
    const map = new Map<string, Task[]>();
    if (!data || !partitioner) return map;

    const sortDefault = (list: Task[]) =>
      [...list].sort((a, b) => {
        const oa = isTaskOverdue(a, today) ? 0 : 1;
        const ob = isTaskOverdue(b, today) ? 0 : 1;
        return (
          oa - ob ||
          (a.priority ?? 4) - (b.priority ?? 4) ||
          (a.position ?? 0) - (b.position ?? 0)
        );
      });

    for (const sec of config.sections) {
      if (!sec.enabled) continue;
      if (sec.type === "today") {
        const tasks = partitioner.filterTasks(data.tasks, wsState.selectedId);
        const plans = taskPlans(tasks, data.workspaces, today);
        const list = tasks.filter(
          (t) =>
            !t.deleted_at &&
            !t.completed_at &&
            !t.habit &&
            isTaskInToday(t, today, undefined, plans.has(t.id)),
        );
        map.set(sec.id, sortDefault(list));
      } else if (sec.type === "inbox") {
        const list = partitioner
          .filterTasks(data.tasks, strictWsId)
          .filter(
            (t) =>
              !t.deleted_at &&
              !t.completed_at &&
              !t.habit &&
              !t.parent_id &&
              !t.project_id &&
              !isTaskSomeday(t) &&
              !t.sector &&
              (!t.start || t.start <= today),
          );
        map.set(sec.id, sortDefault(list));
      } else if (sec.type === "upcoming") {
        const tasks = partitioner.filterTasks(data.tasks, wsState.selectedId);
        const plans = taskPlans(
          tasks,
          data.workspaces,
          addDaysYmd(today, 1),
          addDaysYmd(today, 7),
        );
        const date = (task: Task) =>
          plans.get(task.id)?.first.date ??
          task.due?.date ??
          task.deadline ??
          "";
        const list = tasks.filter(
          (t) =>
            !t.deleted_at &&
            !t.completed_at &&
            !t.habit &&
            (plans.has(t.id) || isTaskUpcoming(t, today, 7)),
        );
        map.set(
          sec.id,
          list.sort((a, b) => date(a).localeCompare(date(b))),
        );
      } else if (sec.type === "anytime") {
        const list = partitioner
          .filterTasks(data.tasks, strictWsId)
          .filter(
            (t) =>
              !t.deleted_at &&
              !t.completed_at &&
              !t.habit &&
              !t.parent_id &&
              isTaskAvailable(t),
          );
        map.set(sec.id, sortDefault(list));
      } else if (sec.type === "someday") {
        const list = partitioner
          .filterTasks(data.tasks, strictWsId)
          .filter(
            (t) =>
              !t.deleted_at &&
              !t.completed_at &&
              !t.habit &&
              !t.parent_id &&
              isTaskSomeday(t),
          );
        map.set(sec.id, sortDefault(list));
      } else if (sec.type === "sectors") {
        const list = partitioner
          .filterTasks(data.tasks, strictWsId)
          .filter(
            (t) =>
              !t.deleted_at && !t.completed_at && !t.habit && Boolean(t.sector),
          );
        map.set(sec.id, sortDefault(list));
      } else if (sec.type === "project" && sec.targetId) {
        const list = projectListTasks(data.tasks, data.sections).filter(
          (t) =>
            !t.deleted_at &&
            !t.completed_at &&
            !t.habit &&
            !t.parent_id &&
            t.project_id === sec.targetId,
        );
        map.set(sec.id, sortDefault(list));
      } else if (sec.type === "label" && sec.targetId) {
        const list = data.tasks.filter(
          (t) =>
            !t.deleted_at &&
            !t.completed_at &&
            !t.habit &&
            t.labels?.includes(sec.targetId!),
        );
        map.set(sec.id, sortDefault(list));
      } else {
        const request = viewSections.get(sec.id);
        const result = request ? views?.[taskListKey(request)] : undefined;
        if (result) map.set(sec.id, result.tasks);
      }
    }

    return map;
  }, [
    data,
    partitioner,
    viewSections,
    views,
    config.sections,
    wsState.selectedId,
    strictWsId,
    today,
  ]);

  const running = data?.runningEntry ?? null;
  const focusedTask = useMemo(
    () =>
      focusedTaskId
        ? data?.tasks.find(
            (t) => t.id === focusedTaskId && !t.completed_at && !t.deleted_at,
          )
        : undefined,
    [focusedTaskId, data?.tasks],
  );

  // Determine which section drives the menu bar title / count
  const primaryCountSection = useMemo(() => {
    if (config.countSectionId) {
      const explicit = config.sections.find(
        (s) => s.id === config.countSectionId && s.enabled,
      );
      if (explicit) return explicit;
    }
    return config.sections.find((s) => s.enabled && isCountableSection(s));
  }, [config]);

  const menuTitle = useMemo(() => {
    if (
      running &&
      config.sections.some((s) => s.type === "running-timer" && s.enabled)
    ) {
      const elapsed = formatElapsedMs(Date.now() - running.startedAt);
      return `⏱ ${elapsed} · ${truncate(safeText(running.taskTitle, "Timer"), 22)}`;
    }
    if (
      focusedTask &&
      config.sections.some((s) => s.type === "focused-task" && s.enabled)
    ) {
      return `★ ${truncate(safeText(focusedTask.title), maxWidth)}`;
    }
    if (cmdPrefs.hideCount || !primaryCountSection) return "";

    if (primaryCountSection.type === "habits") {
      if (cmdPrefs.showNextTask && pendingHabits.length > 0) {
        return truncate(
          safeText(pendingHabits[0].untrusted_text.title),
          maxWidth,
        );
      }
      return pendingHabits.length > 0 ? String(pendingHabits.length) : "";
    }

    const items = tasksBySectionId.get(primaryCountSection.id) ?? [];
    if (cmdPrefs.showNextTask && items.length > 0) {
      return truncate(safeText(items[0].title), maxWidth);
    }
    return items.length > 0 ? String(items.length) : "";
  }, [
    running,
    focusedTask,
    config.sections,
    cmdPrefs.hideCount,
    cmdPrefs.showNextTask,
    primaryCountSection,
    pendingHabits,
    tasksBySectionId,
    maxWidth,
  ]);

  async function completeTask(task: Task) {
    const client = getOpenTodoClient();
    const completedAt = Date.now();
    await optimisticMutate(
      setTaskCompletion(client, task, completedAt),
      (prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === task.id ? { ...t, ...completionPatch(t, completedAt) } : t,
        ),
      }),
    );
    if (await clearCompletedFocus(task.id, client.scope)) onFocusChanged(null);
    await showHUD(`Completed: ${safeText(task.title, "Untitled Task")}`);
  }

  async function quickSwitchPrimary(
    sec: Omit<MenuBarSectionConfig, "enabled">,
  ) {
    const next = selectPrimaryMenuBarView(config, sec);
    await updateConfig(next);
    await showHUD(`Menu Bar: ${safeText(sec.title)}`);
  }

  function renderTaskItem(task: Task) {
    const overdue = isTaskOverdue(task, today);
    const taskWs = partitioner
      ? workspaces.find((w) => w.id === partitioner.getTaskWorkspaceId(task))
      : wsState.activeWorkspace;
    const canTrackTime = isWorkspaceFeatureEnabled(taskWs, "time-tracking");

    return (
      <MenuBarExtra.Submenu
        key={task.id}
        title={truncate(safeText(task.title, "Untitled Task"), maxWidth)}
        icon={
          task.completed_at
            ? Icon.CheckCircle
            : overdue
              ? Icon.ExclamationMark
              : Icon.Circle
        }
      >
        {!task.completed_at && (
          <MenuBarExtra.Item
            title="Complete Task"
            icon={Icon.CheckCircle}
            onAction={() => completeTask(task)}
          />
        )}
        {!task.completed_at && canTrackTime && (
          <MenuBarExtra.Item
            title="Start Timer"
            icon={Icon.Play}
            onAction={async () => {
              try {
                if (
                  !(await startTimerForTask(
                    getOpenTodoClient(),
                    task,
                    optimisticMutate,
                  ))
                ) {
                  void core.revalidate();
                  return;
                }
                await showHUD(
                  `Tracking: ${safeText(task.title, "Untitled Task")}`,
                );
              } catch (error) {
                void core.revalidate();
                await showHUD(formatErrorMessage(error));
              }
            }}
          />
        )}
        {!task.completed_at && (
          <MenuBarExtra.Item
            title="Pin as Focus Task"
            icon={Icon.Star}
            onAction={async () => {
              await setFocusedTaskId(task.id);
              onFocusChanged(task.id);
              await showHUD(
                `Focused: ${safeText(task.title, "Untitled Task")}`,
              );
            }}
          />
        )}
        <MenuBarExtra.Item
          title="Open in OpenTodo Web"
          icon={Icon.Globe}
          onAction={() => open(getTaskWebUrl(extPrefs.serverUrl, task.id))}
        />
      </MenuBarExtra.Submenu>
    );
  }

  function renderSection(sec: MenuBarSectionConfig) {
    if (!sec.enabled) return null;

    if (sec.type === "running-timer") {
      if (!running) return null;
      return (
        <MenuBarExtra.Section key={sec.id} title={safeText(sec.title)}>
          <MenuBarExtra.Item
            title={`Stop: ${truncate(safeText(running.taskTitle, "Timer"), maxWidth)}`}
            subtitle={formatElapsedMs(Date.now() - running.startedAt)}
            icon={Icon.Stop}
            onAction={async () => {
              try {
                await optimisticMutate(
                  getOpenTodoClient().stopTimer(running),
                  clearRunningEntry(running),
                );
                await showHUD("OpenTodo timer stopped");
              } catch (error) {
                void core.revalidate();
                await showHUD(formatErrorMessage(error));
              }
            }}
          />
          <MenuBarExtra.Item
            title="Open Focus Mode"
            icon={Icon.Clock}
            onAction={() =>
              open(getFocusWebUrl(extPrefs.serverUrl, running.taskId))
            }
          />
        </MenuBarExtra.Section>
      );
    }

    if (sec.type === "focused-task") {
      if (!focusedTask) return null;
      return (
        <MenuBarExtra.Section key={sec.id} title={safeText(sec.title)}>
          <MenuBarExtra.Item
            title={truncate(safeText(focusedTask.title), maxWidth)}
            icon={Icon.Star}
            onAction={() =>
              open(getTaskWebUrl(extPrefs.serverUrl, focusedTask.id))
            }
          />
          <MenuBarExtra.Item
            title="Complete Focused Task"
            icon={Icon.CheckCircle}
            onAction={() => completeTask(focusedTask)}
          />
          <MenuBarExtra.Item
            title="Unpin Focus Task"
            icon={Icon.StarDisabled}
            onAction={async () => {
              await setFocusedTaskId(null);
              onFocusChanged(null);
            }}
          />
        </MenuBarExtra.Section>
      );
    }

    if (sec.type === "habits") {
      if (pendingHabits.length === 0) return null;
      const limit = sec.limit ?? 8;
      return (
        <MenuBarExtra.Section
          key={sec.id}
          title={`${safeText(sec.title)} (${pendingHabits.length})`}
        >
          {pendingHabits.slice(0, limit).map((habit) => (
            <MenuBarExtra.Submenu
              key={habit.id}
              title={truncate(safeText(habit.untrusted_text.title), maxWidth)}
              icon={Icon.Repeat}
            >
              <MenuBarExtra.Item
                title="Log Done"
                icon={Icon.CheckCircle}
                onAction={async () => {
                  await logHabit(habit.id, { state: "done" });
                  await showHUD(
                    `Habit done: ${safeText(habit.untrusted_text.title)}`,
                  );
                }}
              />
              <MenuBarExtra.Item
                title={
                  habit.untrusted_text.tiny
                    ? `Log Tiny (${safeText(habit.untrusted_text.tiny)})`
                    : "Log Tiny Version"
                }
                icon={Icon.CircleProgress50}
                onAction={async () => {
                  await logHabit(habit.id, { state: "tiny" });
                  await showHUD(
                    `Tiny habit logged: ${safeText(habit.untrusted_text.title)}`,
                  );
                }}
              />
            </MenuBarExtra.Submenu>
          ))}
        </MenuBarExtra.Section>
      );
    }

    if (sec.type === "workspace-switcher") {
      if (workspaces.length <= 1) return null;
      return (
        <MenuBarExtra.Section key={sec.id} title="Workspace">
          <MenuBarExtra.Submenu
            title={`Switch Workspace (${wsState.isAllWorkspaces ? "All" : safeText(wsState.activeWorkspace?.name)})`}
            icon={Icon.Switch}
          >
            <MenuBarExtra.Item
              title="All Workspaces"
              icon={wsState.isAllWorkspaces ? Icon.CheckCircle : Icon.Globe}
              onAction={() => wsState.setActiveWorkspace(ALL_WORKSPACES_ID)}
            />
            {workspaces.map((ws) => (
              <MenuBarExtra.Item
                key={ws.id}
                title={
                  ws.default
                    ? `${safeText(ws.name)} (Default)`
                    : safeText(ws.name)
                }
                icon={
                  !wsState.isAllWorkspaces && wsState.selectedId === ws.id
                    ? Icon.CheckCircle
                    : Icon.Building
                }
                onAction={() => wsState.setActiveWorkspace(ws.id)}
              />
            ))}
          </MenuBarExtra.Submenu>
        </MenuBarExtra.Section>
      );
    }

    if (sec.type === "quick-commands") {
      return (
        <MenuBarExtra.Section key={sec.id} title="Open Commands">
          <MenuBarExtra.Item
            title="My Tasks"
            icon={Icon.Calendar}
            onAction={() =>
              safeLaunchCommand(
                { name: "my-tasks", type: LaunchType.UserInitiated },
                "My Tasks",
              )
            }
          />
          <MenuBarExtra.Item
            title="Create Task"
            icon={Icon.Plus}
            onAction={() =>
              safeLaunchCommand(
                { name: "create-task", type: LaunchType.UserInitiated },
                "Create Task",
              )
            }
          />
          <MenuBarExtra.Item
            title="Notes & Daily Note"
            icon={Icon.Document}
            onAction={() =>
              safeLaunchCommand(
                { name: "notes", type: LaunchType.UserInitiated },
                "Notes & Daily Note",
              )
            }
          />
          <MenuBarExtra.Item
            title="Habits"
            icon={Icon.Repeat}
            onAction={() =>
              safeLaunchCommand(
                { name: "habits", type: LaunchType.UserInitiated },
                "Habits",
              )
            }
          />
          <MenuBarExtra.Item
            title="Time Tracking & Focus"
            icon={Icon.Stopwatch}
            onAction={() =>
              safeLaunchCommand(
                { name: "time-tracker", type: LaunchType.UserInitiated },
                "Time Tracking & Focus",
              )
            }
          />
        </MenuBarExtra.Section>
      );
    }

    // Task-based sections (today, inbox, upcoming, anytime, someday, sectors, project, label, saved-view, custom-filter)
    const request = viewSections.get(sec.id);
    const savedId = typeof request === "string" ? request : undefined;
    if (sec.type === "saved-view" && !savedId) return null;
    const saved = request ? views?.[taskListKey(request)] : undefined;
    const message =
      saved?.error || saved?.warnings.map((w) => safeText(w)).join(" · ");
    const items = tasksBySectionId.get(sec.id) ?? [];
    const limit = sec.limit ?? 10;
    const wsLabel =
      sec.type === "today" || sec.type === "upcoming"
        ? wsState.isAllWorkspaces
          ? "All Workspaces"
          : safeText(wsState.activeWorkspace?.name)
        : sec.type === "inbox" ||
            sec.type === "anytime" ||
            sec.type === "someday" ||
            sec.type === "sectors"
          ? safeText(wsState.activeWorkspace?.name)
          : undefined;
    const headerTitle = `${safeText(sec.title)}${wsLabel ? ` · ${wsLabel}` : ""}${items.length > 0 ? ` (${items.length})` : ""}`;

    return (
      <MenuBarExtra.Section key={sec.id} title={headerTitle}>
        {message && (
          <MenuBarExtra.Item
            icon={Icon.ExclamationMark}
            title={
              savedId ? "Open Saved View in OpenTodo" : "Check Custom Filter"
            }
            subtitle={safeText(message)}
            onAction={() =>
              savedId
                ? open(getSavedViewWebUrl(extPrefs.serverUrl, savedId))
                : safeLaunchCommand(
                    {
                      name: "configure-menu-bar",
                      type: LaunchType.UserInitiated,
                    },
                    "Customize Menu Bar Sections",
                  )
            }
          />
        )}
        {items.length === 0 ? (
          !message && (
            <MenuBarExtra.Item
              title={
                request && viewsLoading
                  ? "Loading tasks…"
                  : sec.type === "today"
                    ? "All caught up"
                    : "No tasks"
              }
            />
          )
        ) : (
          <>
            {items.slice(0, limit).map(renderTaskItem)}
            {items.length > limit && (
              <MenuBarExtra.Item
                title={`+${items.length - limit} more — Open in My Tasks`}
                icon={Icon.ArrowRight}
                onAction={() =>
                  safeLaunchCommand(
                    {
                      name: "my-tasks",
                      type: LaunchType.UserInitiated,
                      context:
                        sec.type === "project" && sec.targetId
                          ? { view: `project_${sec.targetId}` }
                          : sec.type === "label" && sec.targetId
                            ? { view: `label_${sec.targetId}` }
                            : sec.type === "saved-view" && sec.targetId
                              ? {
                                  view: `view_${sec.targetId}`,
                                  workspaceId: sec.workspaceId,
                                }
                              : sec.type === "today" ||
                                  sec.type === "inbox" ||
                                  sec.type === "upcoming" ||
                                  sec.type === "anytime" ||
                                  sec.type === "someday" ||
                                  sec.type === "sectors"
                                ? { view: sec.type }
                                : undefined,
                    },
                    "My Tasks",
                  )
                }
              />
            )}
          </>
        )}
      </MenuBarExtra.Section>
    );
  }

  if (core.error instanceof ServerUpdateRequiredError) {
    return (
      <MenuBarExtra
        icon={Icon.ExclamationMark}
        tooltip={SERVER_UPDATE_TITLE}
        isLoading={isLoading}
      >
        <MenuBarExtra.Item title={SERVER_UPDATE_TITLE} />
        <MenuBarExtra.Item
          title="Refresh"
          icon={Icon.ArrowClockwise}
          onAction={() => core.revalidate()}
        />
      </MenuBarExtra>
    );
  }

  if (!wsState.isLoaded) {
    return (
      <MenuBarExtra
        isLoading
        icon={{
          source: { light: "menubar-light.png", dark: "menubar-dark.png" },
        }}
      />
    );
  }

  return (
    <MenuBarExtra
      isLoading={
        configLoading ||
        isLoading ||
        viewsLoading ||
        (hasHabitsSection && habitsLoading)
      }
      icon={{
        source: { light: "menubar-light.png", dark: "menubar-dark.png" },
      }}
      title={menuTitle}
      tooltip={`OpenTodo · ${safeText(primaryCountSection?.title, "Menu Bar")} · ${
        wsState.isAllWorkspaces
          ? "All Workspaces"
          : safeText(wsState.activeWorkspace?.name)
      }`}
    >
      {config.sections.map(renderSection)}

      <MenuBarExtra.Section title="Menu Bar Layout">
        <MenuBarExtra.Submenu title="Quick Switch List / View" icon={Icon.List}>
          <MenuBarExtra.Section title="Built-in Views">
            <MenuBarExtra.Item
              title="Today"
              icon={
                primaryCountSection?.id === "today"
                  ? Icon.CheckCircle
                  : Icon.Calendar
              }
              onAction={() =>
                quickSwitchPrimary({
                  id: "today",
                  type: "today",
                  title: "Today",
                  limit: 12,
                  builtin: true,
                })
              }
            />
            <MenuBarExtra.Item
              title="Inbox"
              icon={
                primaryCountSection?.id === "inbox"
                  ? Icon.CheckCircle
                  : Icon.Tray
              }
              onAction={() =>
                quickSwitchPrimary({
                  id: "inbox",
                  type: "inbox",
                  title: "Inbox",
                  limit: 10,
                  builtin: true,
                })
              }
            />
            <MenuBarExtra.Item
              title="Upcoming (7 Days)"
              icon={
                primaryCountSection?.id === "upcoming"
                  ? Icon.CheckCircle
                  : Icon.Calendar
              }
              onAction={() =>
                quickSwitchPrimary({
                  id: "upcoming",
                  type: "upcoming",
                  title: "Upcoming (7 Days)",
                  limit: 10,
                  builtin: true,
                })
              }
            />
            <MenuBarExtra.Item
              title="Anytime (Available)"
              icon={
                primaryCountSection?.id === "anytime"
                  ? Icon.CheckCircle
                  : Icon.Layers
              }
              onAction={() =>
                quickSwitchPrimary({
                  id: "anytime",
                  type: "anytime",
                  title: "Anytime (Available)",
                  limit: 10,
                  builtin: true,
                })
              }
            />
            <MenuBarExtra.Item
              title="Time Sectors"
              icon={
                primaryCountSection?.id === "sectors"
                  ? Icon.CheckCircle
                  : Icon.Stopwatch
              }
              onAction={() =>
                quickSwitchPrimary({
                  id: "sectors",
                  type: "sectors",
                  title: "Time Sectors",
                  limit: 10,
                  builtin: true,
                })
              }
            />
            <MenuBarExtra.Item
              title="Someday"
              icon={
                primaryCountSection?.id === "someday"
                  ? Icon.CheckCircle
                  : Icon.Moon
              }
              onAction={() =>
                quickSwitchPrimary({
                  id: "someday",
                  type: "someday",
                  title: "Someday",
                  limit: 8,
                  builtin: true,
                })
              }
            />
          </MenuBarExtra.Section>

          {wsProjects.length > 0 && (
            <MenuBarExtra.Section
              title={`Projects · ${safeText(wsState.activeWorkspace?.name)}`}
            >
              {wsProjects.slice(0, 15).map((p) => {
                const id = `project_${p.id}`;
                return (
                  <MenuBarExtra.Item
                    key={p.id}
                    title={safeText(p.name)}
                    icon={
                      primaryCountSection?.id === id
                        ? Icon.CheckCircle
                        : Icon.Folder
                    }
                    onAction={() =>
                      quickSwitchPrimary({
                        id,
                        type: "project",
                        title: safeText(p.name),
                        targetId: p.id,
                        workspaceId: strictWsId,
                        limit: 10,
                      })
                    }
                  />
                );
              })}
            </MenuBarExtra.Section>
          )}

          {wsViews.length > 0 && (
            <MenuBarExtra.Section
              title={`Saved Views · ${safeText(wsState.activeWorkspace?.name)}`}
            >
              {wsViews.slice(0, 10).map((sv) => {
                const id = `view_${sv.id}`;
                return (
                  <MenuBarExtra.Item
                    key={sv.id}
                    title={safeText(sv.name)}
                    icon={
                      primaryCountSection?.id === id
                        ? Icon.CheckCircle
                        : Icon.Filter
                    }
                    onAction={() =>
                      quickSwitchPrimary({
                        id,
                        type: "saved-view",
                        title: safeText(sv.name),
                        targetId: sv.id,
                        workspaceId: strictWsId,
                        limit: 10,
                      })
                    }
                  />
                );
              })}
            </MenuBarExtra.Section>
          )}
        </MenuBarExtra.Submenu>

        <MenuBarExtra.Item
          title="Customize Sections & Order…"
          icon={Icon.AppWindowGrid2x2}
          onAction={() =>
            safeLaunchCommand(
              { name: "configure-menu-bar", type: LaunchType.UserInitiated },
              "Customize Menu Bar Sections",
            )
          }
        />
        <MenuBarExtra.Item
          title="Menu Bar Preferences"
          icon={Icon.Gear}
          onAction={openCommandPreferences}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
