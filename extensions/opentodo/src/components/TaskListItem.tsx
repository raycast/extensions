import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useMemo } from "react";
import { startTimerForTask } from "../actions/start-timer";
import {
  celebrateIfEnabled,
  getExtensionPreferences,
  getOpenTodoClient,
} from "../api/instance";
import type {
  CustomFieldDef,
  DayPart,
  EnergyLevel,
  Label,
  Project,
  Section,
  Task,
  TaskPatchInput,
  TaskPriority,
  TimeEntry,
  Workspace,
} from "../api/types";
import {
  clearRunningEntry,
  type OptimisticMutator,
} from "../hooks/useOpenTodoData";
import { clearCompletedFocus, setFocusedTaskId } from "../hooks/useWorkspace";
import {
  addDaysYmd,
  addMonthsYmd,
  addWeeksYmd,
  formatDeadlineCountdown,
  formatDueLabel,
  formatDurationMinutes,
  formatSectorLabel,
  getCurrentMonthSector,
  getCurrentQuarterSector,
  getCurrentWeekSector,
  getLocalToday,
  getNextWeekSector,
  isTaskOverdue,
} from "../lib/dates";
import { safeText } from "../lib/e2ee";
import {
  commandShortcut,
  ENERGY_META,
  PRIORITY_META,
  getTaskCheckboxIcon,
  resolveColor,
} from "../lib/ui";
import { computeUrgencyScore, isTaskBlocked } from "../lib/urgency";
import { getFocusWebUrl, getTaskWebUrl } from "../lib/urls";
import {
  WorkspacePartitioner,
  getWriteWorkspaceId,
  isWorkspaceFeatureEnabled,
} from "../lib/workspaces";
import { TaskDetail } from "./TaskDetail";
import { LinkPersonAction } from "./PeopleList";
import { PlanWorkBlock } from "./WorkBlockForm";
import {
  completionPatch,
  setTaskCompletion,
  type dailyPlan,
} from "../lib/work-blocks";
import { TaskForm } from "./TaskForm";
import { WorkspaceSwitcherAction } from "./WorkspaceSwitcherAction";

interface TaskListItemProps {
  task: Task;
  dayPlan?: ReturnType<typeof dailyPlan>;
  allTasks: Task[];
  workspaces: Workspace[];
  selectedWorkspaceId: string;
  showWorkspaceBadge?: boolean;
  allowAllWorkspaces?: boolean;
  projects: Project[];
  sections: Section[];
  labels: Label[];
  fields: CustomFieldDef[];
  runningEntry: TimeEntry | null;
  focusedTaskId?: string;
  partitioner: WorkspacePartitioner;
  onSelectWorkspace: (workspaceId: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  optimisticMutate?: OptimisticMutator;
  onFocusChanged?: (taskId: string | null) => void;
  extraActions?: React.ReactNode;
}

export function TaskListItem({
  task,
  dayPlan,
  allTasks,
  workspaces,
  selectedWorkspaceId,
  showWorkspaceBadge = false,
  allowAllWorkspaces = false,
  projects,
  sections,
  labels,
  fields,
  runningEntry,
  focusedTaskId,
  partitioner,
  onSelectWorkspace,
  onRefresh,
  optimisticMutate,
  onFocusChanged,
  extraActions,
}: TaskListItemProps) {
  const prefs = getExtensionPreferences();
  const client = getOpenTodoClient();
  const today = getLocalToday();

  const wsId = partitioner.getTaskWorkspaceId(task);
  const workspace = partitioner.getWorkspaceById(wsId);
  const project = task.project_id
    ? projects.find((p) => p.id === task.project_id)
    : undefined;
  const isBlocked = isTaskBlocked(task);
  const isRunning = runningEntry?.taskId === task.id;
  const isFocused = focusedTaskId === task.id;
  const timeTrackingEnabled = isWorkspaceFeatureEnabled(
    workspace,
    "time-tracking",
  );

  const subtaskCount = useMemo(() => {
    const subs = allTasks.filter(
      (t) => t.parent_id === task.id && !t.deleted_at,
    );
    if (subs.length === 0) return null;
    const done = subs.filter((s) => Boolean(s.completed_at)).length;
    return `${done}/${subs.length}`;
  }, [allTasks, task.id]);

  const urgency = useMemo(
    () =>
      prefs.showUrgencyScores
        ? computeUrgencyScore(task, {
            today,
            runningTimerTaskId: runningEntry?.taskId ?? null,
          })
        : null,
    [prefs.showUrgencyScores, task, today, runningEntry?.taskId],
  );

  const accessories = useMemo<List.Item.Accessory[]>(() => {
    const acc: List.Item.Accessory[] = [];
    if (isRunning) {
      acc.push({
        tag: { value: "Running", color: Color.Green },
        icon: Icon.Clock,
      });
    }
    if (isFocused) {
      acc.push({
        icon: { source: Icon.Star, tintColor: Color.Yellow },
        tooltip: "Pinned Focus Task",
      });
    }
    if (subtaskCount) {
      acc.push({
        text: subtaskCount,
        icon: Icon.CheckList,
        tooltip: "Subtasks",
      });
    }
    const energy = task.energy && ENERGY_META[task.energy];
    if (energy) {
      acc.push({
        icon: { source: energy.icon, tintColor: energy.color },
        tooltip: `${energy.label} energy`,
      });
    }
    if (dayPlan || task.estimate_minutes) {
      acc.push({
        text: formatDurationMinutes(dayPlan?.minutes ?? task.estimate_minutes),
        tooltip: dayPlan
          ? `Planned for ${formatDueLabel({ date: dayPlan.first.date }, today)} at ${dayPlan.times.join(", ")}`
          : "Estimate",
      });
    }
    if (task.sector) {
      acc.push({
        tag: { value: task.sector, color: Color.Purple },
        tooltip: formatSectorLabel(task.sector),
      });
    }
    const deadlineInfo = formatDeadlineCountdown(task.deadline, today);
    if (deadlineInfo) {
      const color =
        deadlineInfo.severity === "overdue" || deadlineInfo.severity === "today"
          ? Color.Red
          : deadlineInfo.severity === "soon"
            ? Color.Orange
            : Color.SecondaryText;
      acc.push({
        tag: { value: `◆ ${deadlineInfo.label}`, color },
        tooltip: `Deadline: ${task.deadline}`,
      });
    }
    if (dayPlan && task.time_blocks?.length) {
      acc.push({
        text: {
          value: `${formatDueLabel(dayPlan.first, today)}${dayPlan.times.length > 1 ? ` +${dayPlan.times.length - 1}` : ""}`,
          color:
            dayPlan.first.date === today ? Color.Green : Color.SecondaryText,
        },
        tooltip: task.due
          ? `Do-On · ${formatDueLabel(task.due, today)}`
          : "Work Block",
      });
    } else if (task.due?.date) {
      const overdue = isTaskOverdue(task, today);
      acc.push({
        text: {
          value: formatDueLabel(task.due, today),
          color: overdue
            ? Color.Red
            : task.due.date === today
              ? Color.Green
              : Color.SecondaryText,
        },
      });
    }
    if (task.evening) {
      acc.push({
        icon: { source: Icon.Moon, tintColor: Color.Blue },
        tooltip: "This Evening",
      });
    }
    if (urgency) {
      acc.push({
        tag: { value: `U:${urgency.score}`, color: Color.SecondaryText },
        tooltip: "Urgency score",
      });
    }
    if (project) {
      acc.push({
        tag: {
          value: safeText(project.name),
          color: resolveColor(project.color, Color.Blue),
        },
      });
    }
    if (showWorkspaceBadge && workspace) {
      acc.push({
        tag: {
          value: safeText(workspace.name),
          color: resolveColor(workspace.color, Color.SecondaryText),
        },
      });
    }
    return acc;
  }, [
    isRunning,
    isFocused,
    subtaskCount,
    task,
    today,
    dayPlan,
    urgency,
    project,
    showWorkspaceBadge,
    workspace,
  ]);

  const keywords = useMemo(() => {
    const kw: string[] = [];
    if (project) kw.push(safeText(project.name));
    if (workspace) kw.push(safeText(workspace.name));
    if (task.sector) kw.push(task.sector);
    if (task.energy) kw.push(task.energy);
    for (const lid of task.labels ?? []) {
      const l = labels.find((x) => x.id === lid);
      if (l) kw.push(safeText(l.name));
    }
    return kw;
  }, [project, workspace, task, labels]);

  async function patchTask(patch: TaskPatchInput, successTitle: string) {
    try {
      const apiPromise = client.updateTask(task.id, patch);
      if (optimisticMutate) {
        await optimisticMutate(apiPromise, (prev) => ({
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === task.id
              ? {
                  ...t,
                  ...patch,
                  ...(patch.project_id !== undefined
                    ? { task_state: undefined }
                    : {}),
                }
              : t,
          ),
        }));
      } else {
        await apiPromise;
        void onRefresh();
      }
      await showToast({ style: Toast.Style.Success, title: successTitle });
    } catch (err) {
      await showFailureToast(err, { title: "Update failed" });
    }
  }

  function moveToInbox(destination: Workspace) {
    return patchTask(
      {
        project_id: null,
        section_id: null,
        workspace_id:
          getWriteWorkspaceId(destination, {
            isScopedToken: client.isWorkspaceScopedToken,
          }) ?? null,
      },
      `Moved to ${safeText(destination.name)} Inbox`,
    );
  }

  async function toggleComplete() {
    const completing = !task.completed_at;
    const completedAt = completing ? Date.now() : null;
    try {
      const apiPromise = setTaskCompletion(client, task, completedAt);
      if (optimisticMutate) {
        await optimisticMutate(apiPromise, (prev) => ({
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === task.id ? { ...t, ...completionPatch(t, completedAt) } : t,
          ),
          runningEntry:
            completing && prev.runningEntry?.taskId === task.id
              ? null
              : prev.runningEntry,
        }));
      } else {
        await apiPromise;
        void onRefresh();
      }
      if (completing) {
        if (await clearCompletedFocus(task.id, client.scope))
          onFocusChanged?.(null);
        void celebrateIfEnabled();
      }
      await showToast({
        style: Toast.Style.Success,
        title: completing
          ? task.recurrence
            ? "Occurrence completed"
            : "Task completed"
          : "Task reopened",
      });
    } catch (err) {
      await showFailureToast(err, { title: "Failed to update task" });
    }
  }

  async function handleDelete() {
    if (task.deleted_at) {
      if (
        await confirmAlert({
          title: "Permanently Purge Task?",
          message: `"${safeText(task.title, "Untitled Task")}" will be permanently erased.`,
          primaryAction: {
            title: "Purge Forever",
            style: Alert.ActionStyle.Destructive,
          },
        })
      ) {
        try {
          const apiPromise = client.purgeTask(task.id);
          if (optimisticMutate) {
            await optimisticMutate(apiPromise, (prev) => ({
              ...prev,
              tasks: prev.tasks.filter((t) => t.id !== task.id),
            }));
          } else {
            await apiPromise;
            void onRefresh();
          }
          await showToast({
            style: Toast.Style.Success,
            title: "Task permanently purged",
          });
        } catch (err) {
          await showFailureToast(err, { title: "Purge failed" });
        }
      }
      return;
    }

    try {
      const now = Date.now();
      const apiPromise = client.deleteTask(task.id);
      if (optimisticMutate) {
        await optimisticMutate(apiPromise, (prev) => ({
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === task.id ? { ...t, deleted_at: now } : t,
          ),
        }));
      } else {
        await apiPromise;
        void onRefresh();
      }
      await showToast({ style: Toast.Style.Success, title: "Moved to Trash" });
    } catch (err) {
      await showFailureToast(err, { title: "Delete failed" });
    }
  }

  const wsProjects = useMemo(
    () =>
      partitioner
        .filterProjects(projects, wsId)
        .filter((p) => !p.deleted_at && !p.archived),
    [partitioner, projects, wsId],
  );

  return (
    <List.Item
      title={safeText(task.title, "Untitled Task")}
      subtitle={isBlocked ? "Blocked" : undefined}
      icon={getTaskCheckboxIcon(task, isBlocked)}
      keywords={keywords}
      accessories={accessories}
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Task">
            <Action.Push
              title="View Task Details"
              icon={Icon.Sidebar}
              target={
                <TaskDetail
                  task={task}
                  allTasks={allTasks}
                  workspaces={workspaces}
                  projects={projects}
                  sections={sections}
                  labels={labels}
                  fields={fields}
                  runningEntry={runningEntry}
                  partitioner={partitioner}
                  onRefresh={onRefresh}
                />
              }
            />
            {task.deleted_at ? (
              <Action
                title="Restore from Trash"
                icon={Icon.ArrowCounterClockwise}
                onAction={() =>
                  patchTask({ deleted_at: null }, "Task restored")
                }
              />
            ) : (
              <Action
                title={task.completed_at ? "Reopen Task" : "Complete Task"}
                icon={task.completed_at ? Icon.Circle : Icon.CheckCircle}
                shortcut={commandShortcut("e", "shift")}
                onAction={toggleComplete}
              />
            )}
            {!task.deleted_at && task.recurrence && task.due?.date && (
              <Action
                title={`Skip Occurrence (${task.due.date})`}
                icon={Icon.Forward}
                onAction={async () => {
                  try {
                    await client.skipTaskOccurrence(task.id, task.due!.date);
                    await showToast({
                      style: Toast.Style.Success,
                      title: "Occurrence skipped",
                    });
                    await onRefresh();
                  } catch (err) {
                    await showFailureToast(err, { title: "Skip failed" });
                  }
                }}
              />
            )}
            {!task.deleted_at && (
              <Action.Push
                title="Edit Task"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={
                  <TaskForm
                    mode="edit"
                    task={task}
                    workspaces={workspaces}
                    activeWorkspaceId={wsId}
                    projects={projects}
                    sections={sections}
                    labels={labels}
                    partitioner={partitioner}
                    onSaved={onRefresh}
                  />
                }
              />
            )}
            <LinkPersonAction
              task={task}
              workspaceId={wsId}
              scope={client.scope}
              onRefresh={onRefresh}
            />
            <PlanWorkBlock
              task={task}
              allTasks={allTasks}
              workspace={workspace}
              scope={client.scope}
              onRefresh={onRefresh}
              optimisticMutate={optimisticMutate}
            />
            {!task.deleted_at && timeTrackingEnabled && (
              <Action
                title={isRunning ? "Stop Running Timer" : "Start Time Tracker"}
                icon={isRunning ? Icon.Stop : Icon.Play}
                shortcut={commandShortcut("t")}
                onAction={async () => {
                  try {
                    if (isRunning) {
                      const apiPromise = client.stopTimer(runningEntry);
                      if (optimisticMutate) {
                        await optimisticMutate(
                          apiPromise,
                          clearRunningEntry(runningEntry),
                        );
                      } else {
                        await apiPromise;
                        void onRefresh();
                      }
                      await showToast({
                        style: Toast.Style.Success,
                        title: "Timer stopped",
                      });
                    } else {
                      const started = await startTimerForTask(
                        client,
                        task,
                        optimisticMutate,
                      );
                      if (!started || !optimisticMutate) void onRefresh();
                      if (!started) return;
                      await showToast({
                        style: Toast.Style.Success,
                        title: `Tracking: ${safeText(task.title, "Untitled Task")}`,
                      });
                    }
                  } catch (err) {
                    void onRefresh();
                    await showFailureToast(err, { title: "Timer failed" });
                  }
                }}
              />
            )}
            {!task.deleted_at && !task.completed_at && (
              <Action
                title={isFocused ? "Unpin Focus Task" : "Pin as Focus Task"}
                icon={isFocused ? Icon.StarDisabled : Icon.Star}
                shortcut={commandShortcut("f", "shift")}
                onAction={async () => {
                  const next = isFocused ? null : task.id;
                  await setFocusedTaskId(next, client.scope);
                  onFocusChanged?.(next);
                  await showToast({
                    style: Toast.Style.Success,
                    title: next ? "Pinned Focus Task" : "Unpinned Focus Task",
                  });
                }}
              />
            )}
          </ActionPanel.Section>

          {!task.deleted_at && (
            <ActionPanel.Section title="Quick Schedule & Organize">
              <ActionPanel.Submenu
                title="Schedule / Reschedule"
                icon={Icon.Calendar}
                shortcut={commandShortcut("d")}
              >
                <Action
                  title="Today"
                  icon={Icon.Calendar}
                  onAction={() =>
                    patchTask(
                      { due: { date: today }, start: null },
                      "Scheduled for Today",
                    )
                  }
                />
                <Action
                  title="This Evening"
                  icon={Icon.Moon}
                  onAction={() =>
                    patchTask(
                      {
                        due: { date: today },
                        evening: true,
                        day_part: null,
                        start: null,
                      },
                      "Scheduled for This Evening",
                    )
                  }
                />
                <Action
                  title="Tomorrow"
                  icon={Icon.Sunrise}
                  onAction={() =>
                    patchTask(
                      {
                        due: { date: addDaysYmd(today, 1) },
                        evening: false,
                        start: null,
                      },
                      "Scheduled for Tomorrow",
                    )
                  }
                />
                <Action
                  title="Next Week (+7D)"
                  icon={Icon.Calendar}
                  onAction={() =>
                    patchTask(
                      {
                        due: { date: addWeeksYmd(today, 1) },
                        evening: false,
                        start: null,
                      },
                      "Scheduled for Next Week",
                    )
                  }
                />
                <Action
                  title="Next Month (+1M)"
                  icon={Icon.Calendar}
                  onAction={() =>
                    patchTask(
                      {
                        due: { date: addMonthsYmd(today, 1) },
                        evening: false,
                        start: null,
                      },
                      "Scheduled for Next Month",
                    )
                  }
                />
                <Action
                  title="Park in Someday"
                  icon={Icon.Clock}
                  onAction={() =>
                    patchTask(
                      {
                        start: "someday",
                        due: null,
                        evening: false,
                        day_part: null,
                      },
                      "Moved to Someday",
                    )
                  }
                />
                <Action
                  title="Clear Due Date"
                  icon={Icon.XMarkCircle}
                  onAction={() =>
                    patchTask(
                      { due: null, evening: false, day_part: null },
                      "Cleared due date",
                    )
                  }
                />
              </ActionPanel.Submenu>

              <ActionPanel.Submenu
                title="Set Priority"
                icon={Icon.Flag}
                shortcut={commandShortcut("p", "shift")}
              >
                {([1, 2, 3, 4] as TaskPriority[]).map((p) => (
                  <Action
                    key={p}
                    title={PRIORITY_META[p].label}
                    icon={{
                      source: PRIORITY_META[p].icon,
                      tintColor: PRIORITY_META[p].color,
                    }}
                    onAction={() => patchTask({ priority: p }, `Set to P${p}`)}
                  />
                ))}
              </ActionPanel.Submenu>

              <ActionPanel.Submenu title="Set Day Part" icon={Icon.Sun}>
                <Action
                  title="Morning"
                  onAction={() =>
                    patchTask(
                      { day_part: "morning" as DayPart, evening: false },
                      "Set to Morning",
                    )
                  }
                />
                <Action
                  title="Afternoon"
                  onAction={() =>
                    patchTask(
                      { day_part: "afternoon" as DayPart, evening: false },
                      "Set to Afternoon",
                    )
                  }
                />
                <Action
                  title="This Evening"
                  onAction={() =>
                    patchTask(
                      { evening: true, day_part: null },
                      "Set to This Evening",
                    )
                  }
                />
                <Action
                  title="Clear Day Part"
                  onAction={() =>
                    patchTask(
                      { evening: false, day_part: null },
                      "Cleared day part",
                    )
                  }
                />
              </ActionPanel.Submenu>

              <ActionPanel.Submenu title="Set Energy Level" icon={Icon.Bolt}>
                {(["deep", "medium", "low"] as EnergyLevel[]).map((level) => (
                  <Action
                    key={level}
                    title={ENERGY_META[level].label}
                    icon={{
                      source: ENERGY_META[level].icon,
                      tintColor: ENERGY_META[level].color,
                    }}
                    onAction={() =>
                      patchTask(
                        { energy: level },
                        `Energy: ${ENERGY_META[level].label}`,
                      )
                    }
                  />
                ))}
                <Action
                  title="Clear Energy"
                  onAction={() =>
                    patchTask({ energy: null }, "Cleared energy level")
                  }
                />
              </ActionPanel.Submenu>

              <ActionPanel.Submenu title="Set Time Sector" icon={Icon.Calendar}>
                <Action
                  title={`This Week (${getCurrentWeekSector()})`}
                  onAction={() =>
                    patchTask(
                      { sector: getCurrentWeekSector(), due: null },
                      "Moved to This Week sector",
                    )
                  }
                />
                <Action
                  title={`Next Week (${getNextWeekSector()})`}
                  onAction={() =>
                    patchTask(
                      { sector: getNextWeekSector(), due: null },
                      "Moved to Next Week sector",
                    )
                  }
                />
                <Action
                  title={`This Month (${getCurrentMonthSector()})`}
                  onAction={() =>
                    patchTask(
                      { sector: getCurrentMonthSector(), due: null },
                      "Moved to This Month sector",
                    )
                  }
                />
                <Action
                  title={`This Quarter (${getCurrentQuarterSector()})`}
                  onAction={() =>
                    patchTask(
                      { sector: getCurrentQuarterSector(), due: null },
                      "Moved to This Quarter sector",
                    )
                  }
                />
                <Action
                  title="Clear Time Sector"
                  onAction={() =>
                    patchTask({ sector: null }, "Cleared time sector")
                  }
                />
              </ActionPanel.Submenu>

              {workspace && (
                <ActionPanel.Submenu title="Move to Project" icon={Icon.Folder}>
                  <Action
                    title="Inbox"
                    icon={Icon.Tray}
                    onAction={() => moveToInbox(workspace)}
                  />
                  {wsProjects.map((p) => (
                    <Action
                      key={p.id}
                      title={safeText(p.name)}
                      onAction={() =>
                        patchTask(
                          { project_id: p.id, section_id: null },
                          `Moved to ${safeText(p.name)}`,
                        )
                      }
                    />
                  ))}
                </ActionPanel.Submenu>
              )}

              {workspace && workspaces.length > 1 && (
                <ActionPanel.Submenu
                  title="Move to Workspace (Inbox)"
                  icon={Icon.Building}
                >
                  {workspaces
                    .filter((w) => w.id !== wsId)
                    .map((w) => (
                      <Action
                        key={w.id}
                        title={safeText(w.name)}
                        onAction={() => moveToInbox(w)}
                      />
                    ))}
                </ActionPanel.Submenu>
              )}
            </ActionPanel.Section>
          )}

          <ActionPanel.Section title="Workspace & Navigation">
            <WorkspaceSwitcherAction
              workspaces={workspaces}
              selectedId={selectedWorkspaceId}
              allowAll={allowAllWorkspaces}
              onSelect={onSelectWorkspace}
            />
            {extraActions}
          </ActionPanel.Section>

          <ActionPanel.Section title="Open & Danger">
            <Action.OpenInBrowser
              title="Open in OpenTodo Web"
              url={getTaskWebUrl(prefs.serverUrl, task.id)}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
            <Action.OpenInBrowser
              title="Open Focus Mode"
              icon={Icon.Clock}
              url={getFocusWebUrl(prefs.serverUrl, task.id)}
            />
            <Action.CopyToClipboard
              title="Copy Task URL"
              content={getTaskWebUrl(prefs.serverUrl, task.id)}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            <Action
              title={task.deleted_at ? "Purge Permanently" : "Move to Trash"}
              style={Action.Style.Destructive}
              icon={Icon.Trash}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={handleDelete}
            />
            <Action
              title={
                workspace ? "Refresh" : "Refresh to Resolve Task Workspace"
              }
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={() => onRefresh()}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
