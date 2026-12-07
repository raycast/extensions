import {
  Action,
  ActionPanel,
  Color,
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
import { useMemo, useState } from "react";
import { formatErrorMessage } from "./api/errors";
import {
  celebrateIfEnabled,
  getExtensionPreferences,
  getOpenTodoClient,
} from "./api/instance";
import type {
  DayPart,
  HabitLogInput,
  HabitSummary,
  Project,
  TaskCreateInput,
  Workspace,
} from "./api/types";
import { WorkspaceFeatureDisabledView } from "./components/WorkspaceFeatureDisabledView";
import { WorkspaceSwitcherAction } from "./components/WorkspaceSwitcherAction";
import { useOpenTodoData } from "./hooks/useOpenTodoData";
import { useActiveWorkspace } from "./hooks/useWorkspace";
import { addDaysYmd, getLocalTimeZone, getLocalToday } from "./lib/dates";
import { safeText } from "./lib/e2ee";
import { getHabitStateIcon, habitStateGlyph } from "./lib/ui";
import { getHabitWebUrl } from "./lib/urls";
import {
  getWriteWorkspaceId,
  isWorkspaceFeatureEnabled,
} from "./lib/workspaces";

function CreateHabitForm({
  workspace,
  wsProjects,
  onCreated,
}: {
  workspace: Workspace | undefined;
  wsProjects: Project[];
  onCreated: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [title, setTitle] = useState("");
  const [rule, setRule] = useState("every day");
  const [tiny, setTiny] = useState("");
  const [anchor, setAnchor] = useState("");
  const [projectId, setProjectId] = useState("");
  const [dayPart, setDayPart] = useState("");
  const [target, setTarget] = useState("");
  const [period, setPeriod] = useState<"week" | "month">("week");
  const [amount, setAmount] = useState("");
  const [step, setStep] = useState("1");
  const [unit, setUnit] = useState("");

  async function handleSubmit() {
    if (!title.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Habit title is required",
      });
      return;
    }
    const client = getOpenTodoClient();
    const writeWsId = getWriteWorkspaceId(workspace, {
      isScopedToken: client.isWorkspaceScopedToken,
    });
    const today = getLocalToday();

    const payload: TaskCreateInput = {
      title: title.trim(),
      habit: true,
      recurrence: rule.trim() || "every day",
      due: { date: today },
      ...(projectId
        ? { project_id: projectId }
        : writeWsId
          ? { workspace_id: writeWsId }
          : {}),
      ...(tiny.trim() ? { habit_tiny: tiny.trim() } : {}),
      ...(anchor.trim() ? { habit_anchor: anchor.trim() } : {}),
      ...(dayPart === "evening"
        ? { evening: true }
        : dayPart === "morning" || dayPart === "afternoon"
          ? { day_part: dayPart as DayPart }
          : {}),
      ...(target.trim() && Number(target) > 0
        ? { habit_target: Number(target), habit_period: period }
        : {}),
      ...(amount.trim() && Number(amount) > 0
        ? {
            habit_amount: Number(amount),
            habit_step: Number(step) > 0 ? Number(step) : 1,
            ...(unit.trim() ? { habit_unit: unit.trim() } : {}),
          }
        : {}),
    };

    try {
      await client.createTask(payload);
      await showToast({
        style: Toast.Style.Success,
        title: `Created habit "${title.trim()}"`,
      });
      await onCreated();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to create habit" });
    }
  }

  return (
    <Form
      navigationTitle={`New Habit${workspace ? ` · ${workspace.name}` : ""}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create Habit"
            icon={Icon.Plus}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Habit"
        placeholder="e.g. Read 20 minutes, Drink water"
        value={title}
        onChange={setTitle}
        autoFocus
      />
      <Form.TextField
        id="rule"
        title="Schedule Rule"
        placeholder="every day, every weekday, every mon, wed, fri"
        value={rule}
        onChange={setRule}
      />
      <Form.TextField
        id="tiny"
        title="Tiny Version (2-min fallback)"
        placeholder="e.g. Read 1 page"
        value={tiny}
        onChange={setTiny}
      />
      <Form.TextField
        id="anchor"
        title="Anchor Cue"
        placeholder="e.g. After morning coffee"
        value={anchor}
        onChange={setAnchor}
      />
      <Form.Dropdown
        id="dayPart"
        title="Day Part"
        value={dayPart}
        onChange={setDayPart}
      >
        <Form.Dropdown.Item value="" title="Anytime" />
        <Form.Dropdown.Item value="morning" title="Morning" />
        <Form.Dropdown.Item value="afternoon" title="Afternoon" />
        <Form.Dropdown.Item value="evening" title="This Evening" />
      </Form.Dropdown>
      <Form.Dropdown
        id="project"
        title="Project (Optional)"
        value={projectId}
        onChange={setProjectId}
      >
        <Form.Dropdown.Item value="" title="Personal / None" />
        {wsProjects.map((p) => (
          <Form.Dropdown.Item
            key={p.id}
            value={p.id}
            title={safeText(p.name)}
          />
        ))}
      </Form.Dropdown>
      <Form.Separator />
      <Form.TextField
        id="target"
        title="Flexible Target (Optional)"
        placeholder="e.g. 3 (times per week/month)"
        value={target}
        onChange={setTarget}
      />
      {target.trim() !== "" && (
        <Form.Dropdown
          id="period"
          title="Target Period"
          value={period}
          onChange={(v) => setPeriod(v as "week" | "month")}
        >
          <Form.Dropdown.Item value="week" title="Per Week" />
          <Form.Dropdown.Item value="month" title="Per Month" />
        </Form.Dropdown>
      )}
      <Form.TextField
        id="amount"
        title="Daily Amount Goal (Optional)"
        placeholder="e.g. 8 (for 8 glasses)"
        value={amount}
        onChange={setAmount}
      />
      {amount.trim() !== "" && (
        <>
          <Form.TextField
            id="step"
            title="Increment Step"
            placeholder="1"
            value={step}
            onChange={setStep}
          />
          <Form.TextField
            id="unit"
            title="Unit"
            placeholder="e.g. glasses, mins, pages"
            value={unit}
            onChange={setUnit}
          />
        </>
      )}
    </Form>
  );
}

function HabitCheckInForm({
  habit,
  onLogged,
}: {
  habit: HabitSummary;
  onLogged: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const tz = getLocalTimeZone();
  const [date, setDate] = useState(habit.current_date ?? getLocalToday());
  const [state, setState] = useState<"done" | "tiny" | "skipped" | "clear">(
    "done",
  );
  const [setAmount, setSetAmount] = useState(
    habit.today_amount ? String(habit.today_amount) : "",
  );
  const [note, setNote] = useState("");

  async function handleSubmit() {
    try {
      const payload: HabitLogInput = {
        date: date.trim() || undefined,
        timezone: tz,
        ...(note.trim() ? { note: note.trim() } : {}),
      };
      if (habit.amount && setAmount.trim()) {
        payload.set_amount = Number(setAmount);
      } else {
        payload.state = state;
      }
      await getOpenTodoClient().logHabit(habit.id, payload);
      if (state === "done" || state === "tiny") await celebrateIfEnabled();
      await showToast({
        style: Toast.Style.Success,
        title: `Logged ${safeText(habit.untrusted_text.title)}`,
      });
      await onLogged();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to log habit" });
    }
  }

  return (
    <Form
      navigationTitle={`Check-In · ${safeText(habit.untrusted_text.title)}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Check-In"
            icon={Icon.CheckCircle}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="date"
        title="Date (YYYY-MM-DD)"
        placeholder="e.g. 2026-12-07"
        value={date}
        onChange={setDate}
      />
      {habit.amount ? (
        <Form.TextField
          id="amount"
          title={`Total Amount (goal: ${habit.amount} ${habit.untrusted_text.unit ?? ""})`}
          placeholder={String(habit.amount)}
          value={setAmount}
          onChange={setSetAmount}
        />
      ) : (
        <Form.Dropdown
          id="state"
          title="Status"
          value={state}
          onChange={(v) => setState(v as typeof state)}
        >
          <Form.Dropdown.Item value="done" title="Done (Full)" />
          <Form.Dropdown.Item
            value="tiny"
            title={
              habit.untrusted_text.tiny
                ? `Tiny (${habit.untrusted_text.tiny})`
                : "Tiny Version"
            }
          />
          <Form.Dropdown.Item
            value="skipped"
            title="Skipped (Preserves Streak)"
          />
          <Form.Dropdown.Item value="clear" title="Clear Log" />
        </Form.Dropdown>
      )}
      <Form.TextArea
        id="note"
        title="Check-in Note (Optional)"
        placeholder="How did it feel?"
        value={note}
        onChange={setNote}
      />
    </Form>
  );
}

export default function HabitsCommand() {
  const prefs = getExtensionPreferences();
  const tz = getLocalTimeZone();
  const today = getLocalToday();
  const [filter, setFilter] = useState<
    "active" | "due" | "at_risk" | "graduated"
  >("active");
  const [selectedHabitId, setSelectedHabitId] = useState<string | null>(null);

  const {
    data: coreData,
    isLoading: coreLoading,
    revalidate: revalidateCore,
    partitioner,
  } = useOpenTodoData();
  const {
    data: habits = [],
    isLoading: habitsLoading,
    error,
    revalidate: revalidateHabits,
    mutate: mutateHabits,
  } = useCachedPromise(
    async (zone: string) =>
      getOpenTodoClient().listHabits({ graduated: true, timezone: zone }),
    [tz],
    {
      keepPreviousData: true,
    },
  );

  const { data: habitDetail, revalidate: revalidateDetail } = useCachedPromise(
    async (id: string, fromDate: string, toDate: string, zone: string) =>
      getOpenTodoClient().getHabit(id, {
        from: fromDate,
        to: toDate,
        timezone: zone,
      }),
    [selectedHabitId ?? "", addDaysYmd(today, -27), today, tz],
    { execute: Boolean(selectedHabitId) },
  );

  const workspaces = coreData?.workspaces ?? [];
  const wsState = useActiveWorkspace(workspaces, { allowAll: false });
  const activeWs = wsState.activeWorkspace;
  const activeWsId = activeWs?.id ?? partitioner?.defaultWorkspaceId ?? "";
  const habitsEnabled = isWorkspaceFeatureEnabled(activeWs, "habits");

  const wsProjects = useMemo(() => {
    if (!coreData || !partitioner) return [];
    return partitioner
      .filterProjects(coreData.projects, activeWsId)
      .filter((p) => !p.deleted_at && !p.archived);
  }, [coreData, partitioner, activeWsId]);

  const wsHabits = useMemo(() => {
    const scoped = partitioner
      ? partitioner.filterHabits(habits, activeWsId)
      : habits;
    return scoped.filter((h) => {
      if (filter === "graduated") return Boolean(h.graduated_at);
      if (h.graduated_at) return false;
      if (filter === "due") return Boolean(h.pending || h.overdue);
      if (filter === "at_risk") return Boolean(h.at_risk);
      return true;
    });
  }, [habits, partitioner, activeWsId, filter]);

  const refreshAll = async () => {
    await Promise.all([
      revalidateHabits(),
      revalidateCore(),
      selectedHabitId ? revalidateDetail() : Promise.resolve(),
    ]);
  };

  async function quickLog(
    habit: HabitSummary,
    input: HabitLogInput,
    message: string,
  ) {
    try {
      const apiPromise = getOpenTodoClient().logHabit(habit.id, {
        ...input,
        timezone: tz,
      });
      await mutateHabits(apiPromise, {
        optimisticUpdate: (prev) =>
          (prev ?? []).map((h) => {
            if (h.id !== habit.id) return h;
            if (input.amount && input.amount > 0) {
              const nextAmt = (h.today_amount ?? 0) + input.amount;
              return {
                ...h,
                today_amount: nextAmt,
                pending: h.amount ? nextAmt < h.amount : false,
              };
            }
            if (input.state === "clear") {
              return { ...h, pending: true };
            }
            return {
              ...h,
              pending: false,
              overdue: false,
              streak:
                input.state === "done" || input.state === "tiny"
                  ? h.streak + 1
                  : h.streak,
            };
          }),
        rollbackOnError: true,
        shouldRevalidateAfter: true,
      });
      if (
        input.state === "done" ||
        input.state === "tiny" ||
        (input.amount && input.amount > 0)
      ) {
        void celebrateIfEnabled();
      }
      await showToast({
        style: Toast.Style.Success,
        title: message,
        message: safeText(habit.untrusted_text.title),
      });
      if (selectedHabitId === habit.id) void revalidateDetail();
    } catch (err) {
      await showFailureToast(err, { title: "Habit log failed" });
    }
  }

  return (
    <List
      isLoading={(coreLoading || habitsLoading) && habits.length === 0}
      searchBarPlaceholder="Search habits… (Enter = Log Done, ⌘T = Tiny, ⌘⌥S = Skip)"
      isShowingDetail={habitsEnabled && wsHabits.length > 0}
      onSelectionChange={(id) => setSelectedHabitId(id)}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter Habits"
          value={filter}
          onChange={(v) => setFilter(v as typeof filter)}
        >
          <List.Dropdown.Item
            title="Active Habits"
            value="active"
            icon={Icon.Repeat}
          />
          <List.Dropdown.Item
            title="Due Today"
            value="due"
            icon={Icon.Calendar}
          />
          <List.Dropdown.Item
            title="At Risk"
            value="at_risk"
            icon={{ source: Icon.Warning, tintColor: Color.Orange }}
          />
          <List.Dropdown.Item
            title="Graduated"
            value="graduated"
            icon={{ source: Icon.Trophy, tintColor: Color.Yellow }}
          />
        </List.Dropdown>
      }
    >
      {error && habits.length === 0 ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could not load habits"
          description={formatErrorMessage(error)}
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
      ) : activeWs && !habitsEnabled ? (
        <WorkspaceFeatureDisabledView
          workspace={activeWs}
          workspaces={workspaces}
          feature="habits"
          onSelectWorkspace={wsState.setActiveWorkspace}
          onFeatureEnabled={refreshAll}
        />
      ) : wsHabits.length === 0 ? (
        <List.EmptyView
          icon={Icon.Repeat}
          title={
            filter === "due"
              ? "All habits handled for today!"
              : "No habits match this filter"
          }
          description="Press ⌘N to create a habit or ⌘⇧W to switch workspace."
          actions={
            <ActionPanel>
              <Action.Push
                title="Create Habit"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                target={
                  <CreateHabitForm
                    workspace={activeWs}
                    wsProjects={wsProjects}
                    onCreated={refreshAll}
                  />
                }
              />
              <WorkspaceSwitcherAction
                workspaces={workspaces}
                selectedId={wsState.selectedId}
                onSelect={wsState.setActiveWorkspace}
              />
            </ActionPanel>
          }
        />
      ) : (
        wsHabits.map((habit) => {
          const title = safeText(habit.untrusted_text.title, "Untitled Habit");
          const isAmountHabit = Boolean(habit.amount && habit.amount > 0);
          const todayState =
            habitDetail?.habit.id === habit.id
              ? (habitDetail.days.find((d) => d.date === today)?.state ??
                (habit.pending ? "pending" : "done"))
              : habit.pending
                ? "pending"
                : "done";

          const accessories: List.Item.Accessory[] = [];
          if (habit.at_risk)
            accessories.push({
              tag: { value: "At Risk", color: Color.Orange },
            });
          if (habit.back_on_track)
            accessories.push({
              tag: { value: "Back on Track", color: Color.Green },
            });
          if (isAmountHabit) {
            accessories.push({
              tag: {
                value:
                  `${habit.today_amount ?? 0}/${habit.amount} ${habit.untrusted_text.unit ?? ""}`.trim(),
                color:
                  (habit.today_amount ?? 0) >= (habit.amount ?? 1)
                    ? Color.Green
                    : Color.Blue,
              },
            });
          } else if (habit.target && habit.period) {
            accessories.push({
              tag: {
                value: `${habit.met ?? 0}/${habit.target} / ${habit.period}`,
                color: Color.Blue,
              },
            });
          }
          accessories.push({ text: `🔥 ${habit.streak}` });
          accessories.push({ text: `${Math.round(habit.strength)}%` });

          const detailMd = (() => {
            const lines: string[] = [`# ${title}`];
            if (habit.untrusted_text.anchor)
              lines.push(
                `**Anchor:** ${safeText(habit.untrusted_text.anchor)}`,
              );
            if (habit.untrusted_text.tiny)
              lines.push(
                `**Tiny version (2 min):** ${safeText(habit.untrusted_text.tiny)}`,
              );

            if (
              habitDetail &&
              habitDetail.habit.id === habit.id &&
              habitDetail.days.length > 0
            ) {
              const strip = habitDetail.days
                .map((d) => habitStateGlyph(d.state))
                .join(" ");
              lines.push(
                `## Last ${habitDetail.days.length} Days\n\n\`${strip}\`\n\n*● Done · ◐ Tiny · ◔ Partial · → Skipped · × Missed · · Rest · ○ Pending*`,
              );

              const notesList = habitDetail.days
                .filter((d) => d.untrusted_text?.note)
                .slice(-5)
                .reverse()
                .map(
                  (d) =>
                    `- **${d.date}** (${d.state}): ${safeText(d.untrusted_text?.note)}`,
                );
              if (notesList.length > 0) {
                lines.push(
                  `## Recent Check-In Notes\n\n${notesList.join("\n")}`,
                );
              }
            }
            return lines.join("\n\n");
          })();

          return (
            <List.Item
              key={habit.id}
              id={habit.id}
              title={title}
              subtitle={
                habit.untrusted_text.anchor
                  ? safeText(habit.untrusted_text.anchor)
                  : habit.rule
              }
              icon={getHabitStateIcon(todayState)}
              accessories={accessories}
              detail={
                <List.Item.Detail
                  markdown={detailMd}
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label
                        title="Rule"
                        text={habit.rule}
                      />
                      <List.Item.Detail.Metadata.Label
                        title="Strength"
                        text={`${Math.round(habit.strength)} / 100`}
                      />
                      <List.Item.Detail.Metadata.Label
                        title="Kept (Recent)"
                        text={`${habit.kept} of ${habit.kept_of}`}
                      />
                      <List.Item.Detail.Metadata.Label
                        title="Streak"
                        text={`${habit.streak} current · ${habit.best_streak} best`}
                      />
                      {habit.target && habit.period && (
                        <List.Item.Detail.Metadata.Label
                          title="Target"
                          text={`${habit.met ?? 0} of ${habit.target} per ${habit.period}`}
                        />
                      )}
                      {isAmountHabit && (
                        <List.Item.Detail.Metadata.Label
                          title="Today's Amount"
                          text={`${habit.today_amount ?? 0} / ${habit.amount} ${habit.untrusted_text.unit ?? ""}`.trim()}
                        />
                      )}
                      {habit.day_part && (
                        <List.Item.Detail.Metadata.Label
                          title="Day Part"
                          text={habit.day_part}
                        />
                      )}
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <ActionPanel.Section title="Log Habit">
                    {isAmountHabit ? (
                      <Action
                        title={`Add +${habit.step ?? 1} ${habit.untrusted_text.unit ?? ""}`.trim()}
                        icon={Icon.PlusCircle}
                        onAction={() =>
                          quickLog(
                            habit,
                            { amount: habit.step ?? 1 },
                            `+${habit.step ?? 1} ${habit.untrusted_text.unit ?? "logged"}`,
                          )
                        }
                      />
                    ) : (
                      <Action
                        title="Log Done Today"
                        icon={{
                          source: Icon.CheckCircle,
                          tintColor: Color.Green,
                        }}
                        onAction={() =>
                          quickLog(
                            habit,
                            { state: "done" },
                            "Habit logged as Done!",
                          )
                        }
                      />
                    )}
                    <Action
                      title={
                        habit.untrusted_text.tiny
                          ? `Log Tiny Version (${safeText(habit.untrusted_text.tiny)})`
                          : "Log Tiny Version"
                      }
                      icon={{
                        source: Icon.CheckCircle,
                        tintColor: Color.Yellow,
                      }}
                      shortcut={{ modifiers: ["cmd"], key: "t" }}
                      onAction={() =>
                        quickLog(
                          habit,
                          { state: "tiny" },
                          "Logged Tiny version!",
                        )
                      }
                    />
                    <Action
                      title="Skip Today (Preserves Streak)"
                      icon={Icon.Forward}
                      shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
                      onAction={() =>
                        quickLog(
                          habit,
                          { state: "skipped" },
                          "Habit skipped for today",
                        )
                      }
                    />
                    <Action.Push
                      title="Log with Check-In Note / Past Day"
                      icon={Icon.Pencil}
                      shortcut={{ modifiers: ["cmd"], key: "l" }}
                      target={
                        <HabitCheckInForm habit={habit} onLogged={refreshAll} />
                      }
                    />
                    <Action
                      title="Clear Today's Log"
                      icon={Icon.XMarkCircle}
                      shortcut={{
                        modifiers: ["cmd", "shift"],
                        key: "backspace",
                      }}
                      onAction={() =>
                        quickLog(
                          habit,
                          { state: "clear" },
                          "Cleared today's log",
                        )
                      }
                    />
                  </ActionPanel.Section>

                  <ActionPanel.Section title="Manage">
                    <Action.Push
                      title="Create New Habit"
                      icon={Icon.Plus}
                      shortcut={Keyboard.Shortcut.Common.New}
                      target={
                        <CreateHabitForm
                          workspace={activeWs}
                          wsProjects={wsProjects}
                          onCreated={refreshAll}
                        />
                      }
                    />
                    <Action
                      title={
                        habit.graduated_at
                          ? "Resume Graduated Habit"
                          : "Graduate Habit"
                      }
                      icon={Icon.Trophy}
                      onAction={async () => {
                        try {
                          await getOpenTodoClient().updateTask(habit.id, {
                            habit_graduated_at: habit.graduated_at
                              ? null
                              : Date.now(),
                          });
                          await showToast({
                            style: Toast.Style.Success,
                            title: habit.graduated_at
                              ? "Habit resumed"
                              : "Habit graduated!",
                          });
                          await refreshAll();
                        } catch (err) {
                          await showFailureToast(err, {
                            title: "Action failed",
                          });
                        }
                      }}
                    />
                    <WorkspaceSwitcherAction
                      workspaces={workspaces}
                      selectedId={wsState.selectedId}
                      onSelect={wsState.setActiveWorkspace}
                    />
                    <Action.OpenInBrowser
                      title="Open Habit in OpenTodo Web"
                      url={getHabitWebUrl(prefs.serverUrl, habit.id)}
                      shortcut={Keyboard.Shortcut.Common.Open}
                    />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={refreshAll}
                    />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
