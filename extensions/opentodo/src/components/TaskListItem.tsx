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
import { useMemo } from "react";
import { formatErrorMessage } from "../api/errors";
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
import type { OptimisticMutator } from "../hooks/useOpenTodoData";
import { setFocusedTaskId } from "../hooks/useWorkspace";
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
  ENERGY_META,
  PRIORITY_META,
  getTaskCheckboxIcon,
  resolveColor,
} from "../lib/ui";
import { computeUrgencyScore, TaskAvailabilityMap } from "../lib/urgency";
import { getFocusWebUrl, getTaskWebUrl } from "../lib/urls";
import {
  WorkspacePartitioner,
  getWriteWorkspaceId,
  isWorkspaceFeatureEnabled,
} from "../lib/workspaces";
import { TaskDetail } from "./TaskDetail";
import { TaskForm } from "./TaskForm";
import { WorkspaceSwitcherAction } from "./WorkspaceSwitcherAction";

interface TaskListItemProps {
  task: Task;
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
  availability: TaskAvailabilityMap;
  onSelectWorkspace: (workspaceId: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  optimisticMutate?: OptimisticMutator;
  onFocusChanged?: (taskId: string | null) => void;
  extraActions?: React.ReactNode;
}

export function TaskListItem({
  task,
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
  availability,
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
  const isBlocked =
    availability.blockedByDepIds.has(task.id) ||
    availability.waitingInSequenceIds.has(task.id);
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
            availability,
            runningTimerTaskId: runningEntry?.taskId ?? null,
          })
        : null,
    [prefs.showUrgencyScores, task, today, availability, runningEntry?.taskId],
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
    if (task.energy) {
      const e = ENERGY_META[task.energy];
      acc.push({
        icon: { source: e.icon, tintColor: e.color },
        tooltip: `${e.label} energy`,
      });
    }
    if (task.estimate_minutes) {
      acc.push({
        text: formatDurationMinutes(task.estimate_minutes),
        tooltip: "Estimate",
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
    if (task.due?.date) {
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
          value: workspace.name,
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
    urgency,
    project,
    showWorkspaceBadge,
    workspace,
  ]);

  const keywords = useMemo(() => {
    const kw: string[] = [];
    if (project) kw.push(safeText(project.name));
    if (workspace) kw.push(workspace.name);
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
            t.id === task.id ? { ...t, ...patch } : t,
          ),
        }));
      } else {
        await apiPromise;
        void onRefresh();
      }
      await showToast({ style: Toast.Style.Success, title: successTitle });
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Update failed",
        message: formatErrorMessage(err),
      });
    }
  }

  async function toggleComplete() {
    const completing = !task.completed_at;
    const completedAt = completing ? Date.now() : null;
    try {
      const apiPromise = client.updateTask(task.id, {
        completed_at: completedAt,
      });
      if (completing && isFocused) {
        void setFocusedTaskId(null);
        onFocusChanged?.(null);
      }
      if (optimisticMutate) {
        await optimisticMutate(
          apiPromise,
          (prev) => ({
            ...prev,
            tasks: prev.tasks.map((t) =>
              t.id === task.id ? { ...t, completed_at: completedAt } : t,
            ),
            runningEntry:
              completing && prev.runningEntry?.taskId === task.id
                ? null
                : prev.runningEntry,
          }),
          // Recurring tasks advance their due date server-side, so refresh silently afterward
          { revalidateAfter: Boolean(task.recurrence) },
        );
      } else {
        await apiPromise;
        void onRefresh();
      }
      if (completing) void celebrateIfEnabled();
      await showToast({
        style: Toast.Style.Success,
        title: completing
          ? task.recurrence
            ? "Occurrence completed"
            : "Task completed"
          : "Task reopened",
      });
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to update task",
        message: formatErrorMessage(err),
      });
    }
  }

  async function handleDelete() {
    if (task.deleted_at) {
      if (
        await confirmAlert({
          title: "Permanently Purge Task?",
          message: `"${safeText(task.title)}" will be permanently erased.`,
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
          await showToast({
            style: Toast.Style.Failure,
            title: "Purge failed",
            message: formatErrorMessage(err),
          });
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
      await showToast({
        style: Toast.Style.Failure,
        title: "Delete failed",
        message: formatErrorMessage(err),
      });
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
      title={safeText(task.title)}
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
                  availability={availability}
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
                shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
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
                    await showToast({
                      style: Toast.Style.Failure,
                      title: "Skip failed",
                      message: formatErrorMessage(err),
                    });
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
            {!task.deleted_at && timeTrackingEnabled && (
              <Action
                title={isRunning ? "Stop Running Timer" : "Start Time Tracker"}
                icon={isRunning ? Icon.Stop : Icon.Play}
                shortcut={{ modifiers: ["cmd"], key: "t" }}
                onAction={async () => {
                  try {
                    if (isRunning) {
                      const apiPromise = client.stopTimer();
                      if (optimisticMutate) {
                        await optimisticMutate(apiPromise, (prev) => ({
                          ...prev,
                          runningEntry: null,
                        }));
                      } else {
                        await apiPromise;
                        void onRefresh();
                      }
                      await showToast({
                        style: Toast.Style.Success,
                        title: "Timer stopped",
                      });
                    } else {
                      const apiPromise = client.startTimer(task.id);
                      if (optimisticMutate) {
                        await optimisticMutate(apiPromise, (prev) => ({
                          ...prev,
                          runningEntry: {
                            id: `temp-timer-${Date.now()}`,
                            taskId: task.id,
                            taskTitle: task.title,
                            startedAt: Date.now(),
                            endedAt: null,
                          },
                        }));
                      } else {
                        await apiPromise;
                        void onRefresh();
                      }
                      await showToast({
                        style: Toast.Style.Success,
                        title: `Tracking: ${safeText(task.title)}`,
                      });
                    }
                  } catch (err) {
                    await showToast({
                      style: Toast.Style.Failure,
                      title: "Timer failed",
                      message: formatErrorMessage(err),
                    });
                  }
                }}
              />
            )}
            {!task.deleted_at && !task.completed_at && (
              <Action
                title={
                  isFocused ? "Unpin Focus Task" : "Pin as Menu Bar Focus Task"
                }
                icon={isFocused ? Icon.StarDisabled : Icon.Star}
                shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                onAction={async () => {
                  const next = isFocused ? null : task.id;
                  await setFocusedTaskId(next);
                  onFocusChanged?.(next);
                  await showToast({
                    style: Toast.Style.Success,
                    title: next
                      ? "Pinned to Menu Bar Focus"
                      : "Unpinned Focus Task",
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
                shortcut={{ modifiers: ["cmd"], key: "d" }}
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
                shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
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

              <ActionPanel.Submenu title="Move to Project" icon={Icon.Folder}>
                <Action
                  title="Inbox"
                  icon={Icon.Tray}
                  onAction={() =>
                    patchTask(
                      {
                        project_id: null,
                        section_id: null,
                        workspace_id:
                          getWriteWorkspaceId(workspace, {
                            isScopedToken: client.isWorkspaceScopedToken,
                          }) ?? null,
                      },
                      "Moved to Inbox",
                    )
                  }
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

              {workspaces.length > 1 && (
                <ActionPanel.Submenu
                  title="Move to Workspace (Inbox)"
                  icon={Icon.Building}
                >
                  {workspaces
                    .filter((w) => w.id !== wsId)
                    .map((w) => (
                      <Action
                        key={w.id}
                        title={w.name}
                        onAction={() =>
                          patchTask(
                            {
                              project_id: null,
                              section_id: null,
                              workspace_id:
                                getWriteWorkspaceId(w, {
                                  isScopedToken: client.isWorkspaceScopedToken,
                                }) ?? null,
                            },
                            `Moved to ${w.name} Inbox`,
                          )
                        }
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
              title="Refresh"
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
