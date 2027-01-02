import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { format } from "date-fns";
import { useMemo, useState } from "react";
import { startTimerForTask } from "./actions/start-timer";
import { ServerUpdateRequiredError } from "./api/errors";
import { scopePrefix } from "./lib/cache";
import { getExtensionPreferences, getOpenTodoClient } from "./api/instance";
import type { Task, TimeEntry } from "./api/types";
import { OpenTodoErrorView } from "./components/OpenTodoErrorView";
import { WorkspaceFeatureDisabledView } from "./components/WorkspaceFeatureDisabledView";
import { WorkspaceSwitcherAction } from "./components/WorkspaceSwitcherAction";
import { FocusRow, WorkBlockSections } from "./components/WorkBlocks";
import { useFocusTimer } from "./hooks/useFocusTimer";
import { clearRunningEntry, useOpenTodoData } from "./hooks/useOpenTodoData";
import { useWorkspaceSelection } from "./hooks/useWorkspace";
import {
  addDaysYmd,
  formatDurationMinutes,
  formatElapsedMs,
  getLocalTimeZone,
  getLocalToday,
} from "./lib/dates";
import { requireWritableText, safeText } from "./lib/e2ee";
import { getFocusWebUrl, getTaskWebUrl } from "./lib/urls";
import { shortcutLabels } from "./lib/ui";
import { isWorkspaceFeatureEnabled } from "./lib/workspaces";

function LogManualTimeForm({
  tasks,
  onLogged,
}: {
  tasks: Task[];
  onLogged: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [taskId, setTaskId] = useState(tasks[0]?.id ?? "");
  const [minutes, setMinutes] = useState("30");
  const [note, setNote] = useState("");

  async function handleSubmit() {
    const mins = Number(minutes);
    if (!taskId) {
      await showToast({ style: Toast.Style.Failure, title: "Select a task" });
      return;
    }
    if (!Number.isFinite(mins) || mins <= 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Enter valid duration in minutes",
      });
      return;
    }
    try {
      const endedAt = Date.now();
      const startedAt = endedAt - Math.round(mins) * 60_000;
      const client = getOpenTodoClient();
      if (note.trim()) requireWritableText(await client.getMe());
      await client.logTimeEntry({
        taskId,
        startedAt,
        endedAt,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      await showToast({
        style: Toast.Style.Success,
        title: `Logged ${formatDurationMinutes(mins)}`,
      });
      await onLogged();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to log time" });
    }
  }

  return (
    <Form
      navigationTitle="Log Time Entry"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Log Time"
            icon={Icon.Clock}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="task" title="Task" value={taskId} onChange={setTaskId}>
        {tasks.map((t) => (
          <Form.Dropdown.Item
            key={t.id}
            value={t.id}
            title={safeText(t.title, "Untitled Task")}
          />
        ))}
      </Form.Dropdown>
      <Form.TextField
        id="minutes"
        title="Duration (minutes)"
        placeholder="e.g. 25, 60"
        value={minutes}
        onChange={setMinutes}
      />
      <Form.TextField
        id="note"
        title="Note (Optional)"
        placeholder="What did you work on?"
        value={note}
        onChange={setNote}
      />
    </Form>
  );
}

function StartTimerPicker({
  tasks,
  onStart,
}: {
  tasks: Task[];
  onStart: (task: Task) => Promise<boolean>;
}) {
  const { pop } = useNavigation();

  return (
    <List
      navigationTitle="Start Timer on Task"
      searchBarPlaceholder="Pick a task to start tracking…"
    >
      {tasks.map((task) => (
        <List.Item
          key={task.id}
          title={safeText(task.title, "Untitled Task")}
          icon={Icon.Play}
          accessories={
            task.estimate_minutes
              ? [
                  {
                    text: `Est. ${formatDurationMinutes(task.estimate_minutes)}`,
                  },
                ]
              : undefined
          }
          actions={
            <ActionPanel>
              <Action
                title="Start Timer"
                icon={Icon.Play}
                onAction={async () => {
                  if (await onStart(task)) pop();
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export default function TimeTrackerCommand() {
  const prefs = getExtensionPreferences();
  const tz = getLocalTimeZone();
  const today = getLocalToday();
  const [rangeDays, setRangeDays] = useState<string>("7");
  const workspace = useWorkspaceSelection();
  const scope = scopePrefix();

  const {
    data: coreData,
    error: coreError,
    isLoading: coreLoading,
    revalidate: revalidateCore,
    optimisticMutate,
    partitioner,
  } = useOpenTodoData({ workspace: workspace.selection });
  const {
    data: entriesData,
    isLoading: entriesLoading,
    error,
    revalidate: revalidateEntries,
    mutate: mutateEntries,
  } = useCachedPromise(
    async (days: number, to: string, zone: string, connection: string) => {
      const { entries } = await getOpenTodoClient(connection).listTimeEntries({
        from: addDaysYmd(to, 1 - days),
        to,
        tz: zone,
        limit: 200,
      });
      return { entries, scope: connection };
    },
    [Number(rangeDays), today, tz, scope],
  );

  const workspaces = coreData?.workspaces ?? [];
  const wsState = workspace.resolve(workspaces);
  const activeWs = wsState.activeWorkspace;
  const activeWsId = wsState.isLoaded ? activeWs?.id : undefined;
  const timeEnabled = isWorkspaceFeatureEnabled(activeWs, "time-tracking");
  const focusEnabled =
    !!activeWsId &&
    timeEnabled &&
    isWorkspaceFeatureEnabled(activeWs, "focus") &&
    !getOpenTodoClient(scope).isWorkspaceScopedToken;
  const timer = useFocusTimer(focusEnabled);

  const wsTasks = useMemo(() => {
    if (!activeWsId || !coreData || !partitioner) return [];
    return partitioner.filterTasks(coreData.tasks, activeWsId);
  }, [coreData, partitioner, activeWsId]);
  const wsOpenTasks = useMemo(
    () =>
      wsTasks
        .filter((t) => !t.deleted_at && !t.completed_at && !t.habit)
        .slice(0, 100),
    [wsTasks],
  );
  const wsTaskIds = useMemo(() => new Set(wsTasks.map((t) => t.id)), [wsTasks]);
  const accountTimer = timer.ready ? timer.entry : coreData?.runningEntry;
  const running =
    accountTimer && wsTaskIds.has(accountTimer.taskId) ? accountTimer : null;
  const localFocus =
    timer.block && wsTasks.find((t) => t.id === timer.block?.taskId);

  const groupedEntries = useMemo(() => {
    if (entriesData?.scope !== scope || !wsTaskIds.size) return [];
    const entries = entriesData.entries.filter(
      (e) => e.endedAt !== null && wsTaskIds.has(e.taskId),
    );
    const byDay = new Map<string, TimeEntry[]>();
    for (const e of entries) {
      const day = format(new Date(e.startedAt), "yyyy-MM-dd");
      const list = byDay.get(day) ?? [];
      list.push(e);
      byDay.set(day, list);
    }
    return [...byDay.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([day, list]) => {
        const totalMin = list.reduce((sum, item) => {
          const mins =
            item.minutes ??
            Math.max(
              0,
              Math.round(
                ((item.endedAt ?? Date.now()) - item.startedAt) / 60_000,
              ),
            );
          return sum + mins;
        }, 0);
        return {
          day,
          label: day === today ? "Today" : day,
          totalMin,
          entries: list,
        };
      });
  }, [entriesData, scope, wsTaskIds, today]);

  const refreshTimers = async () => {
    await Promise.all([revalidateCore(), focusEnabled && timer.revalidate()]);
  };
  const refreshAll = async () => {
    await Promise.all([refreshTimers(), revalidateEntries()]);
  };

  async function handleStartTimer(task: Pick<Task, "id" | "title">) {
    try {
      if (
        !(await startTimerForTask(
          getOpenTodoClient(scope),
          task,
          optimisticMutate,
        ))
      ) {
        void refreshTimers();
        return false;
      }
      if (timer.ready) void timer.revalidate();
      void revalidateEntries();
      await showToast({
        style: Toast.Style.Success,
        title: `Timer started: ${safeText(task.title, "Untitled Task")}`,
      });
      return true;
    } catch (err) {
      void refreshTimers();
      await showFailureToast(err, { title: "Failed to start timer" });
      return false;
    }
  }

  async function handleStopTimer() {
    if (!running) return;
    try {
      const stopped = await optimisticMutate(
        getOpenTodoClient(scope).stopTimer(running),
        clearRunningEntry(running),
        { revalidateAfter: false },
      );
      const mins =
        stopped.minutes ??
        Math.max(
          1,
          Math.round(
            ((stopped.endedAt ?? Date.now()) - stopped.startedAt) / 60_000,
          ),
        );
      await showToast({
        style: Toast.Style.Success,
        title: "Timer stopped",
        message: `${formatDurationMinutes(mins)} logged`,
      });
      if (timer.ready) void timer.revalidate();
      void revalidateEntries();
    } catch (err) {
      void refreshTimers();
      await showFailureToast(err, { title: "Failed to stop timer" });
    }
  }

  return (
    <List
      isLoading={
        !wsState.isLoaded || coreLoading || (entriesLoading && !entriesData)
      }
      searchBarPlaceholder={`Search time entries (${shortcutLabels.switchWorkspace} switch workspace)`}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Date Range"
          value={rangeDays}
          onChange={setRangeDays}
        >
          <List.Dropdown.Item title="Today" value="1" />
          <List.Dropdown.Item title="Last 7 Days" value="7" />
          <List.Dropdown.Item title="Last 30 Days" value="30" />
        </List.Dropdown>
      }
    >
      {(coreError && !coreData) ||
      (error && !entriesData) ||
      error instanceof ServerUpdateRequiredError ? (
        <OpenTodoErrorView
          error={
            error instanceof ServerUpdateRequiredError
              ? error
              : (coreError ?? error)
          }
          title="Could not load time entries"
          onRetry={refreshAll}
        />
      ) : !wsState.isLoaded || !coreData ? null : activeWs && !timeEnabled ? (
        <WorkspaceFeatureDisabledView
          workspace={activeWs}
          workspaces={workspaces}
          feature="time-tracking"
          onSelectWorkspace={wsState.setActiveWorkspace}
          onFeatureEnabled={refreshAll}
        />
      ) : (
        <>
          <List.Section title="Active Timer / Focus Session">
            {localFocus || (focusEnabled && timer.error) ? (
              <FocusRow
                timer={timer}
                task={localFocus}
                onRefresh={refreshAll}
                switcher={
                  <WorkspaceSwitcherAction
                    workspaces={workspaces}
                    selectedId={wsState.selectedId}
                    onSelect={wsState.setActiveWorkspace}
                  />
                }
              />
            ) : running ? (
              <List.Item
                title={safeText(running.taskTitle, "Running Task")}
                subtitle={
                  running.focus
                    ? `${running.focus.mode.toUpperCase()}${running.focus.session ? ` #${running.focus.session}` : ""}${
                        running.focus.plannedEndAt
                          ? ` · ends ${format(new Date(running.focus.plannedEndAt), "HH:mm")}`
                          : ""
                      }`
                    : running.projectName
                      ? safeText(running.projectName)
                      : "Running"
                }
                icon={{ source: Icon.Clock, tintColor: Color.Green }}
                accessories={[
                  {
                    tag: {
                      value: formatElapsedMs(Date.now() - running.startedAt),
                      color: Color.Green,
                    },
                  },
                  {
                    text: `Started ${format(new Date(running.startedAt), "HH:mm")}`,
                  },
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      title="Stop Running Timer"
                      icon={Icon.Stop}
                      onAction={handleStopTimer}
                    />
                    <Action.OpenInBrowser
                      title="Open Focus Mode in OpenTodo"
                      icon={Icon.Clock}
                      url={getFocusWebUrl(prefs.serverUrl, running.taskId)}
                    />
                    <Action.OpenInBrowser
                      title="Open Task in OpenTodo"
                      url={getTaskWebUrl(prefs.serverUrl, running.taskId)}
                      shortcut={Keyboard.Shortcut.Common.Open}
                    />
                    <Action.Push
                      title="Switch Timer to Another Task"
                      icon={Icon.Play}
                      target={
                        <StartTimerPicker
                          tasks={wsOpenTasks}
                          onStart={handleStartTimer}
                        />
                      }
                    />
                    <WorkspaceSwitcherAction
                      workspaces={workspaces}
                      selectedId={wsState.selectedId}
                      onSelect={wsState.setActiveWorkspace}
                    />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={refreshAll}
                    />
                  </ActionPanel>
                }
              />
            ) : (
              <List.Item
                title={
                  accountTimer
                    ? "A timer is running outside this workspace"
                    : "No timer currently running"
                }
                subtitle={
                  accountTimer
                    ? "Starting a new timer will stop it"
                    : `Press Enter to start tracking a task or ${shortcutLabels.create} to log manual time`
                }
                icon={{ source: Icon.Play, tintColor: Color.Blue }}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title={
                        accountTimer
                          ? "Switch Timer to a Task Here"
                          : "Start Timer on a Task"
                      }
                      icon={Icon.Play}
                      target={
                        <StartTimerPicker
                          tasks={wsOpenTasks}
                          onStart={handleStartTimer}
                        />
                      }
                    />
                    <Action.Push
                      title="Log Manual Time Entry"
                      icon={Icon.Plus}
                      shortcut={Keyboard.Shortcut.Common.New}
                      target={
                        <LogManualTimeForm
                          tasks={wsOpenTasks}
                          onLogged={refreshAll}
                        />
                      }
                    />
                    <Action.OpenInBrowser
                      title="Open Focus Mode in OpenTodo"
                      url={getFocusWebUrl(prefs.serverUrl)}
                    />
                    <WorkspaceSwitcherAction
                      workspaces={workspaces}
                      selectedId={wsState.selectedId}
                      onSelect={wsState.setActiveWorkspace}
                    />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={refreshAll}
                    />
                  </ActionPanel>
                }
              />
            )}
          </List.Section>

          {coreData.capabilities?.blocks &&
            activeWs &&
            isWorkspaceFeatureEnabled(activeWs, "calendar") && (
              <WorkBlockSections
                scope={scope}
                workspace={activeWs}
                workspaces={workspaces}
                tasks={wsTasks}
                onRefresh={refreshAll}
                optimisticMutate={optimisticMutate}
                onSwitch={wsState.setActiveWorkspace}
                timer={timer}
                todayOnly
              />
            )}

          {groupedEntries.map((group) => (
            <List.Section
              key={group.day}
              title={group.label}
              subtitle={`Total: ${formatDurationMinutes(group.totalMin) || "<1m"}`}
            >
              {group.entries.map((entry) => {
                const mins =
                  entry.minutes ??
                  Math.max(
                    0,
                    Math.round(
                      ((entry.endedAt ?? Date.now()) - entry.startedAt) /
                        60_000,
                    ),
                  );
                const taskObj = coreData?.tasks.find(
                  (t) => t.id === entry.taskId,
                );
                const taskTitle = safeText(
                  entry.taskTitle ?? taskObj?.title,
                  "Task",
                );
                const startStr = format(new Date(entry.startedAt), "HH:mm");
                const endStr = entry.endedAt
                  ? format(new Date(entry.endedAt), "HH:mm")
                  : "now";

                return (
                  <List.Item
                    key={entry.id}
                    title={taskTitle}
                    subtitle={
                      entry.note
                        ? safeText(entry.note)
                        : `${startStr} – ${endStr}`
                    }
                    icon={Icon.Stopwatch}
                    accessories={[
                      ...(entry.projectName
                        ? [{ tag: safeText(entry.projectName) }]
                        : []),
                      {
                        tag: {
                          value: formatDurationMinutes(mins) || "<1m",
                          color: Color.Blue,
                        },
                      },
                    ]}
                    actions={
                      <ActionPanel>
                        <Action
                          title="Start Timer on This Task Again"
                          icon={Icon.Play}
                          onAction={async () => {
                            await handleStartTimer({
                              id: entry.taskId,
                              title: taskTitle,
                            });
                          }}
                        />
                        <Action.Push
                          title="Log Manual Time Entry"
                          icon={Icon.Plus}
                          shortcut={Keyboard.Shortcut.Common.New}
                          target={
                            <LogManualTimeForm
                              tasks={wsOpenTasks}
                              onLogged={refreshAll}
                            />
                          }
                        />
                        <Action.OpenInBrowser
                          title="Open Task in OpenTodo"
                          url={getTaskWebUrl(prefs.serverUrl, entry.taskId)}
                          shortcut={Keyboard.Shortcut.Common.Open}
                        />
                        <WorkspaceSwitcherAction
                          workspaces={workspaces}
                          selectedId={wsState.selectedId}
                          onSelect={wsState.setActiveWorkspace}
                        />
                        <Action
                          title="Delete Time Entry"
                          style={Action.Style.Destructive}
                          icon={Icon.Trash}
                          shortcut={Keyboard.Shortcut.Common.Remove}
                          onAction={async () => {
                            if (
                              !(await confirmAlert({
                                title: "Delete Time Entry?",
                                message:
                                  "This permanently removes the logged time entry and cannot be undone.",
                                primaryAction: {
                                  title: "Delete",
                                  style: Alert.ActionStyle.Destructive,
                                },
                              }))
                            ) {
                              return;
                            }
                            try {
                              await mutateEntries(
                                getOpenTodoClient().deleteTimeEntry(entry.id),
                                {
                                  optimisticUpdate: (prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          entries: prev.entries.filter(
                                            (e) => e.id !== entry.id,
                                          ),
                                        }
                                      : prev,
                                  rollbackOnError: true,
                                  shouldRevalidateAfter: false,
                                },
                              );
                              await showToast({
                                style: Toast.Style.Success,
                                title: "Time entry deleted",
                              });
                            } catch (err) {
                              await showFailureToast(err, {
                                title: "Failed to delete time entry",
                              });
                            }
                          }}
                        />
                        <Action
                          title="Refresh"
                          icon={Icon.ArrowClockwise}
                          shortcut={Keyboard.Shortcut.Common.Refresh}
                          onAction={refreshAll}
                        />
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          ))}
        </>
      )}
    </List>
  );
}
