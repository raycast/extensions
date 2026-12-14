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
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { format } from "date-fns";
import { useMemo, useState } from "react";
import { formatErrorMessage, isOpenTodoApiError } from "./api/errors";
import { scopePrefix } from "./lib/cache";
import {
  celebrateIfEnabled,
  getExtensionPreferences,
  getOpenTodoClient,
} from "./api/instance";
import type { Objective } from "./api/types";
import { WorkspaceFeatureDisabledView } from "./components/WorkspaceFeatureDisabledView";
import { WorkspaceSwitcherAction } from "./components/WorkspaceSwitcherAction";
import { useOpenTodoData } from "./hooks/useOpenTodoData";
import { useActiveWorkspace } from "./hooks/useWorkspace";
import {
  addDaysYmd,
  formatDurationMinutes,
  formatRelativeTimestamp,
  getCurrentQuarterSector,
  getCurrentWeekSector,
  getLocalToday,
  isTaskCompletedToday,
  isTaskInToday,
  isTaskOverdue,
} from "./lib/dates";
import { safeText } from "./lib/e2ee";
import { getBuiltInViewWebUrl, getWorkspaceActivityWebUrl } from "./lib/urls";
import { isWorkspaceFeatureEnabled } from "./lib/workspaces";

function CreateObjectiveForm({
  defaultPeriod,
  onCreated,
}: {
  defaultPeriod: string;
  onCreated: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [title, setTitle] = useState("");
  const [period, setPeriod] = useState(defaultPeriod);

  async function handleSubmit() {
    if (!title.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Objective title is required",
      });
      return;
    }
    try {
      await getOpenTodoClient().createObjective({
        title: title.trim(),
        period,
      });
      await showToast({ style: Toast.Style.Success, title: "Objective added" });
      await onCreated();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to add objective" });
    }
  }

  return (
    <Form
      navigationTitle="New Objective"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add Objective"
            icon={Icon.Plus}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Objective (max 140 chars)"
        placeholder="One clear goal for this quarter or week…"
        value={title}
        onChange={setTitle}
        autoFocus
      />
      <Form.Dropdown
        id="period"
        title="Period"
        value={period}
        onChange={setPeriod}
      >
        <Form.Dropdown.Item
          value={getCurrentQuarterSector()}
          title={`This Quarter (${getCurrentQuarterSector()})`}
        />
        <Form.Dropdown.Item
          value={getCurrentWeekSector()}
          title={`This Week (${getCurrentWeekSector()})`}
        />
      </Form.Dropdown>
      <Form.Description text="OpenTodo caps open objectives at 5 per period so priorities stay focused." />
    </Form>
  );
}

function SetAwayForm({ onSaved }: { onSaved: () => Promise<void> }) {
  const { pop } = useNavigation();
  const [fromDate, setFromDate] = useState<Date | null>(new Date());
  const [toDate, setToDate] = useState<Date | null>(
    new Date(Date.now() + 7 * 86_400_000),
  );
  const [pauseReminders, setPauseReminders] = useState(true);

  async function handleSubmit() {
    if (!fromDate || !toDate) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Select start and end dates",
      });
      return;
    }
    try {
      const res = await getOpenTodoClient().setAway({
        from: format(fromDate, "yyyy-MM-dd"),
        to: format(toDate, "yyyy-MM-dd"),
        pauseReminders,
      });
      await showToast({
        style: Toast.Style.Success,
        title: "Away mode activated",
        message: res.skipped
          ? `Skipped ${res.skipped} repeating occurrences`
          : undefined,
      });
      await onSaved();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to set away mode" });
    }
  }

  return (
    <Form
      navigationTitle="Set Away Mode"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Activate Away Mode"
            icon={Icon.Airplane}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.DatePicker
        id="from"
        title="From"
        type={Form.DatePicker.Type.Date}
        value={fromDate}
        onChange={setFromDate}
      />
      <Form.DatePicker
        id="to"
        title="To"
        type={Form.DatePicker.Type.Date}
        value={toDate}
        onChange={setToDate}
      />
      <Form.Checkbox
        id="pauseReminders"
        label="Pause reminders and weekly digest while away"
        value={pauseReminders}
        onChange={setPauseReminders}
      />
      <Form.Description text="Away mode skips repeating occurrences (preserving habit streaks) and shifts after-completion tasks." />
    </Form>
  );
}

export default function ObjectivesReviewCommand() {
  const prefs = getExtensionPreferences();
  const currentQuarter = getCurrentQuarterSector();
  const currentWeek = getCurrentWeekSector();
  const today = getLocalToday();
  const [section, setSection] = useState<
    "quarter" | "week" | "activity" | "stats"
  >("quarter");

  const {
    data: coreData,
    isLoading: coreLoading,
    revalidate: revalidateCore,
    partitioner,
  } = useOpenTodoData();
  const workspaces = coreData?.workspaces ?? [];
  const wsState = useActiveWorkspace(workspaces, { allowAll: false });
  const activeWs = wsState.activeWorkspace;
  const activeWsId = activeWs?.id ?? partitioner?.defaultWorkspaceId ?? "";
  const reviewsEnabled = isWorkspaceFeatureEnabled(activeWs, "reviews");

  const {
    data: objectivesData,
    isLoading: objLoading,
    error: objError,
    revalidate: revalidateObj,
    mutate: mutateObj,
  } = useCachedPromise(
    async (scope: string) => {
      try {
        return {
          items: await getOpenTodoClient(scope).listObjectives(),
          restricted: false,
        };
      } catch (err) {
        if (isOpenTodoApiError(err) && err.isTokenRestricted()) {
          return { items: [] as Objective[], restricted: true };
        }
        throw err;
      }
    },
    [scopePrefix()],
  );

  const {
    data: activityData,
    isLoading: actLoading,
    error: actError,
    revalidate: revalidateAct,
  } = useCachedPromise(
    async (wsId: string, scope: string) => {
      if (!wsId) return [];
      try {
        const res = await getOpenTodoClient(scope).getWorkspaceActivity(wsId, {
          limit: 40,
        });
        return res.events ?? [];
      } catch (err) {
        if (
          isOpenTodoApiError(err) &&
          (err.isTokenRestricted() ||
            err.isInsufficientScope() ||
            err.isNotFound())
        ) {
          return [];
        }
        throw err;
      }
    },
    [activeWsId, scopePrefix()],
    { execute: section === "activity" && Boolean(activeWsId) },
  );

  const refreshAll = async () => {
    await Promise.all([
      revalidateCore(),
      revalidateObj(),
      section === "activity" ? revalidateAct() : Promise.resolve(),
    ]);
  };

  const targetPeriod = section === "week" ? currentWeek : currentQuarter;
  const periodObjectives = useMemo(() => {
    return (objectivesData?.items ?? [])
      .filter((o) => !o.deleted_at && o.period === targetPeriod)
      .sort(
        (a, b) =>
          Number(Boolean(a.done_at)) - Number(Boolean(b.done_at)) ||
          (a.position ?? 0) - (b.position ?? 0),
      );
  }, [objectivesData?.items, targetPeriod]);

  const stats = useMemo(() => {
    if (!coreData || !partitioner) return null;
    const wsTasks = partitioner
      .filterTasks(coreData.tasks, activeWsId)
      .filter((t) => !t.deleted_at && !t.habit);
    const doneToday = wsTasks.filter((t) =>
      isTaskCompletedToday(t, today),
    ).length;
    const weekCutoff = new Date(`${addDaysYmd(today, -6)}T00:00:00`).getTime();
    const done7d = wsTasks.filter(
      (t) => t.completed_at && t.completed_at >= weekCutoff,
    ).length;
    const openTasks = wsTasks.filter((t) => !t.completed_at);
    const overdue = openTasks.filter((t) => isTaskOverdue(t, today)).length;
    const todayOpen = openTasks.filter((t) => isTaskInToday(t, today));
    const plannedTodayMin = todayOpen.reduce(
      (sum, t) => sum + (t.estimate_minutes ?? 0),
      0,
    );
    const somedayCount = openTasks.filter((t) => t.start === "someday").length;
    const sectorCount = openTasks.filter((t) => Boolean(t.sector)).length;
    return {
      doneToday,
      done7d,
      openTotal: openTasks.length,
      overdue,
      todayCount: todayOpen.length,
      plannedTodayMin,
      somedayCount,
      sectorCount,
    };
  }, [coreData, partitioner, activeWsId, today]);

  const awayActions = (
    <ActionPanel.Section title="Away Mode">
      <Action.Push
        title="Set Away Period (Vacation / Sick)"
        icon={Icon.Airplane}
        shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
        target={<SetAwayForm onSaved={refreshAll} />}
      />
      <Action
        title="Clear Away Mode"
        icon={Icon.XMarkCircle}
        onAction={async () => {
          try {
            await getOpenTodoClient().clearAway();
            await showToast({
              style: Toast.Style.Success,
              title: "Away mode cleared",
            });
            await refreshAll();
          } catch (err) {
            await showFailureToast(err, { title: "Failed to clear away mode" });
          }
        }}
      />
    </ActionPanel.Section>
  );

  return (
    <List
      isLoading={
        (coreLoading && !coreData) ||
        (objLoading && !objectivesData) ||
        (section === "activity" && actLoading && !activityData)
      }
      searchBarPlaceholder="Review objectives, stats, and workspace activity…"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Section"
          value={section}
          onChange={(v) => setSection(v as typeof section)}
        >
          <List.Dropdown.Item
            title={`Quarter Objectives (${currentQuarter})`}
            value="quarter"
            icon={Icon.BullsEye}
          />
          <List.Dropdown.Item
            title={`Week Objectives (${currentWeek})`}
            value="week"
            icon={Icon.Calendar}
          />
          <List.Dropdown.Item
            title="Workspace Activity"
            value="activity"
            icon={Icon.Bell}
          />
          <List.Dropdown.Item
            title="Quick Stats"
            value="stats"
            icon={Icon.BarChart}
          />
        </List.Dropdown>
      }
    >
      {activeWs && !reviewsEnabled ? (
        <WorkspaceFeatureDisabledView
          workspace={activeWs}
          workspaces={workspaces}
          feature="reviews"
          onSelectWorkspace={wsState.setActiveWorkspace}
          onFeatureEnabled={refreshAll}
        />
      ) : section === "quarter" || section === "week" ? (
        objError && !objectivesData ? (
          <List.EmptyView
            icon={Icon.ExclamationMark}
            title="Could not load objectives"
            description={formatErrorMessage(objError)}
            actions={
              <ActionPanel>
                <Action
                  title="Retry"
                  icon={Icon.ArrowClockwise}
                  onAction={refreshAll}
                />
                <Action
                  title="Open Extension Preferences"
                  icon={Icon.Gear}
                  onAction={openExtensionPreferences}
                />
              </ActionPanel>
            }
          />
        ) : objectivesData?.restricted ? (
          <List.EmptyView
            icon={Icon.Lock}
            title="Objectives require an account-wide API token"
            description="Objectives are account-global in OpenTodo and cannot be read with a workspace-scoped token (otw_…). Switch to Workspace Activity or Quick Stats in the dropdown."
          />
        ) : periodObjectives.length === 0 ? (
          <List.EmptyView
            icon={Icon.BullsEye}
            title={`No objectives for ${targetPeriod}`}
            description="OpenTodo supports up to 5 open objectives per quarter or week. Press ⌘N to add one."
            actions={
              <ActionPanel>
                <Action.Push
                  title={`Add Objective (${targetPeriod})`}
                  icon={Icon.Plus}
                  shortcut={Keyboard.Shortcut.Common.New}
                  target={
                    <CreateObjectiveForm
                      defaultPeriod={targetPeriod}
                      onCreated={refreshAll}
                    />
                  }
                />
                {awayActions}
                <WorkspaceSwitcherAction
                  workspaces={workspaces}
                  selectedId={wsState.selectedId}
                  onSelect={wsState.setActiveWorkspace}
                />
              </ActionPanel>
            }
          />
        ) : (
          <List.Section
            title={`${targetPeriod} Objectives`}
            subtitle={`${periodObjectives.filter((o) => !o.done_at).length}/5 open`}
          >
            {periodObjectives.map((obj) => {
              const isDone = Boolean(obj.done_at && obj.done_at > 0);
              return (
                <List.Item
                  key={obj.id}
                  title={safeText(obj.title)}
                  icon={
                    isDone
                      ? { source: Icon.CheckCircle, tintColor: Color.Green }
                      : { source: Icon.BullsEye, tintColor: Color.Blue }
                  }
                  accessories={[
                    {
                      tag: {
                        value: isDone ? "Done" : "Open",
                        color: isDone ? Color.Green : Color.Blue,
                      },
                    },
                  ]}
                  actions={
                    <ActionPanel>
                      <Action
                        title={
                          isDone ? "Reopen Objective" : "Mark Objective Done"
                        }
                        icon={isDone ? Icon.Circle : Icon.CheckCircle}
                        onAction={async () => {
                          const nextDoneAt = isDone ? 0 : Date.now();
                          await mutateObj(
                            getOpenTodoClient().updateObjective(obj.id, {
                              done_at: nextDoneAt,
                            }),
                            {
                              optimisticUpdate: (prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      items: prev.items.map((item) =>
                                        item.id === obj.id
                                          ? { ...item, done_at: nextDoneAt }
                                          : item,
                                      ),
                                    }
                                  : prev,
                              rollbackOnError: true,
                              shouldRevalidateAfter: false,
                            },
                          );
                          if (!isDone) void celebrateIfEnabled();
                          await showToast({
                            style: Toast.Style.Success,
                            title: isDone
                              ? "Objective reopened"
                              : "Objective completed!",
                          });
                        }}
                      />
                      <Action.Push
                        title="Add Objective"
                        icon={Icon.Plus}
                        shortcut={Keyboard.Shortcut.Common.New}
                        target={
                          <CreateObjectiveForm
                            defaultPeriod={targetPeriod}
                            onCreated={refreshAll}
                          />
                        }
                      />
                      {awayActions}
                      <WorkspaceSwitcherAction
                        workspaces={workspaces}
                        selectedId={wsState.selectedId}
                        onSelect={wsState.setActiveWorkspace}
                      />
                      <Action.OpenInBrowser
                        title="Open Weekly Review in OpenTodo"
                        url={getBuiltInViewWebUrl(prefs.serverUrl, "review")}
                      />
                      <Action
                        title="Delete Objective"
                        style={Action.Style.Destructive}
                        icon={Icon.Trash}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={async () => {
                          if (
                            !(await confirmAlert({
                              title: `Delete "${safeText(obj.title)}"?`,
                              message:
                                "This removes the objective and cannot be undone from Raycast.",
                              primaryAction: {
                                title: "Delete",
                                style: Alert.ActionStyle.Destructive,
                              },
                            }))
                          ) {
                            return;
                          }
                          try {
                            await mutateObj(
                              getOpenTodoClient().deleteObjective(obj.id),
                              {
                                optimisticUpdate: (prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        items: prev.items.filter(
                                          (item) => item.id !== obj.id,
                                        ),
                                      }
                                    : prev,
                                rollbackOnError: true,
                                shouldRevalidateAfter: false,
                              },
                            );
                            await showToast({
                              style: Toast.Style.Success,
                              title: "Objective deleted",
                            });
                          } catch (err) {
                            await showFailureToast(err, {
                              title: "Failed to delete objective",
                            });
                          }
                        }}
                      />
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        )
      ) : section === "activity" ? (
        actError && !activityData ? (
          <List.EmptyView
            icon={Icon.ExclamationMark}
            title="Could not load workspace activity"
            description={formatErrorMessage(actError)}
            actions={
              <ActionPanel>
                <Action
                  title="Retry"
                  icon={Icon.ArrowClockwise}
                  onAction={refreshAll}
                />
                <Action
                  title="Open Extension Preferences"
                  icon={Icon.Gear}
                  onAction={openExtensionPreferences}
                />
              </ActionPanel>
            }
          />
        ) : (activityData ?? []).length === 0 ? (
          <List.EmptyView
            icon={Icon.Bell}
            title="No recent workspace activity"
            actions={
              <ActionPanel>
                <WorkspaceSwitcherAction
                  workspaces={workspaces}
                  selectedId={wsState.selectedId}
                  onSelect={wsState.setActiveWorkspace}
                />
                {activeWs && (
                  <Action.OpenInBrowser
                    title="Open Workspace Activity in OpenTodo"
                    url={getWorkspaceActivityWebUrl(
                      prefs.serverUrl,
                      activeWs.id,
                    )}
                  />
                )}
              </ActionPanel>
            }
          />
        ) : (
          <List.Section title={`Recent Activity · ${activeWs?.name ?? ""}`}>
            {(activityData ?? []).map((ev, idx) => (
              <List.Item
                key={ev.id ?? `${ev.ts ?? idx}`}
                title={safeText(
                  ev.summary || ev.task_title || ev.action || ev.kind,
                  "Activity event",
                )}
                subtitle={
                  ev.actor_name || ev.project_name
                    ? `${ev.actor_name ?? ""} ${ev.project_name ? `· ${safeText(ev.project_name)}` : ""}`.trim()
                    : undefined
                }
                icon={Icon.Clock}
                accessories={[
                  { text: formatRelativeTimestamp(ev.created_at ?? ev.ts) },
                ]}
                actions={
                  <ActionPanel>
                    {activeWs && (
                      <Action.OpenInBrowser
                        title="Open Full Activity Feed in OpenTodo"
                        url={getWorkspaceActivityWebUrl(
                          prefs.serverUrl,
                          activeWs.id,
                        )}
                      />
                    )}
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
            ))}
          </List.Section>
        )
      ) : (
        <List.Section title={`Workspace Snapshot · ${activeWs?.name ?? ""}`}>
          {stats && (
            <>
              <List.Item
                title="Completed Today"
                icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
                accessories={[
                  {
                    tag: { value: String(stats.doneToday), color: Color.Green },
                  },
                ]}
              />
              <List.Item
                title="Completed Last 7 Days"
                icon={{ source: Icon.Trophy, tintColor: Color.Blue }}
                accessories={[
                  { tag: { value: String(stats.done7d), color: Color.Blue } },
                ]}
              />
              <List.Item
                title="Today's Open Queue"
                icon={Icon.Calendar}
                accessories={[
                  {
                    text:
                      stats.plannedTodayMin > 0
                        ? `${formatDurationMinutes(stats.plannedTodayMin)} estimated`
                        : undefined,
                  },
                  { tag: String(stats.todayCount) },
                ]}
              />
              <List.Item
                title="Overdue Tasks"
                icon={{
                  source: Icon.ExclamationMark,
                  tintColor: stats.overdue > 0 ? Color.Red : Color.Green,
                }}
                accessories={[
                  {
                    tag: {
                      value: String(stats.overdue),
                      color: stats.overdue > 0 ? Color.Red : Color.Green,
                    },
                  },
                ]}
              />
              <List.Item
                title="Total Open Tasks"
                icon={Icon.BulletPoints}
                accessories={[{ tag: String(stats.openTotal) }]}
              />
              <List.Item
                title="Planned in Time Sectors"
                icon={Icon.Clock}
                accessories={[{ tag: String(stats.sectorCount) }]}
              />
              <List.Item
                title="Parked in Someday"
                icon={Icon.Moon}
                accessories={[{ tag: String(stats.somedayCount) }]}
              />
            </>
          )}
        </List.Section>
      )}
    </List>
  );
}
