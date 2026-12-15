import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  Keyboard,
  launchCommand,
  LaunchType,
  List,
  open,
  showToast,
  Toast,
  updateCommandMetadata,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedPromise, withAccessToken } from "@raycast/utils";
import { useEffect, useState } from "react";
import { removeTask, setHabitCompleted, updateTask } from "./api";
import { formatDayKey } from "./dates";
import { getDeadlineFields } from "./deadlines";
import { withEmoji } from "./emojis";
import HabitForm from "./habit-form";
import { refreshMenuBar } from "./menu-bar-refresh";
import { oauthService } from "./oauth";
import { createHabitShortcut } from "./shortcuts";
import SignOutAction from "./sign-out-action";
import TaskForm from "./task-form";
import TodayHabitItem from "./today-habit-item";
import TodayTaskItem from "./today-task-item";
import { fetchToday, getRemainingSummary, isDueTask } from "./today-data";
import { getWebUrl } from "./urls";

function Today() {
  const { pop, push } = useNavigation();
  const [filter, setFilter] = useState<TodayFilter>("all");
  const [isShowingDetail, setIsShowingDetail] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string>();
  const { data, error, isLoading, mutate, revalidate } = useCachedPromise(fetchToday);

  const dayKey = data?.dayKey ?? "";
  const habits = data?.habits ?? [];
  const tasks = (data?.tasks ?? []).filter((task) => isDueTask(task, dayKey));
  const completedHabitsCount = habits.filter((habit) => habit.history[dayKey].completed).length;
  const overdueTasks = tasks.filter((task) => task.deadline < dayKey);
  const todayTasks = tasks.filter((task) => task.deadline === dayKey);
  const ownTaskLists = data?.taskLists ?? [];
  const taskLists = new Map(ownTaskLists.map((taskList) => [taskList.id, taskList]));
  const pendingHabitsCount = habits.length - completedHabitsCount;
  const pendingTasksCount = tasks.filter((task) => !task.completedAt).length;

  useEffect(() => {
    if (data) {
      updateCommandMetadata({ subtitle: getRemainingSummary(pendingHabitsCount, pendingTasksCount) });
    }
  }, [data, pendingHabitsCount, pendingTasksCount]);

  const visibleItems = [
    ...(filter !== "tasks"
      ? habits.map((habit) => ({ completed: habit.history[dayKey].completed, id: `habit-${habit.id}` }))
      : []),
    ...(filter !== "habits"
      ? [...overdueTasks, ...todayTasks].map((task) => ({ completed: !!task.completedAt, id: `task-${task.id}` }))
      : []),
  ];

  function selectNextPendingItem(itemId: string) {
    const index = visibleItems.findIndex((item) => item.id === itemId);
    const followingItems = [...visibleItems.slice(index + 1), ...visibleItems.slice(0, index)];
    const nextItem = followingItems.find((item) => !item.completed);

    if (nextItem) {
      setSelectedItemId(nextItem.id);
    }
  }

  async function onToggleHabit(habit: Habit) {
    const completed = !habit.history[dayKey].completed;

    if (completed) {
      selectNextPendingItem(`habit-${habit.id}`);
    }

    try {
      await mutate(setHabitCompleted(habit.id, dayKey, completed), {
        shouldRevalidateAfter: false,
        optimisticUpdate: (current) =>
          current && {
            ...current,
            habits: current.habits.map((currentHabit) =>
              currentHabit.id === habit.id
                ? {
                    ...currentHabit,
                    history: {
                      ...currentHabit.history,
                      [dayKey]: { completed, status: completed ? "completed" : "missed" },
                    },
                  }
                : currentHabit,
            ),
          },
      });

      if (completed && pendingHabitsCount === 1 && process.platform === "darwin") {
        await launchCommand({
          extensionName: "raycast",
          name: "confetti",
          ownerOrAuthorName: "raycast",
          type: LaunchType.UserInitiated,
        }).catch(() => undefined);
      }

      await refreshMenuBar();
    } catch (error) {
      await showFailureToast(error, { title: "Could not update the habit" });
    }
  }

  async function onUpdateTask(task: Task, changes: TaskUpdate, failureTitle: string) {
    try {
      await mutate(updateTask(task.id, changes), {
        shouldRevalidateAfter: false,
        optimisticUpdate: (current) =>
          current && {
            ...current,
            tasks: current.tasks.map((currentTask) =>
              currentTask.id === task.id ? { ...currentTask, ...changes } : currentTask,
            ),
          },
      });

      await refreshMenuBar();

      return true;
    } catch (error) {
      await showFailureToast(error, { title: failureTitle });

      return false;
    }
  }

  async function onToggleTask(task: Task) {
    const completedAt = task.completedAt ? null : new Date().toISOString();

    if (completedAt) {
      selectNextPendingItem(`task-${task.id}`);
    }

    await onUpdateTask(task, { completedAt }, "Could not update the task");
  }

  async function onSetDeadline(task: Task, deadline: Date | null) {
    const previousFields = {
      deadline: task.deadline,
      deadlineActive: task.deadlineActive,
      deadlineTime: task.deadlineTime,
    };

    const fields = getDeadlineFields(deadline);

    if (!(await onUpdateTask(task, fields, "Could not change the deadline"))) {
      return;
    }

    await showToast({
      message: task.name,
      primaryAction: {
        onAction: async (toast) => {
          await toast.hide();
          await onUpdateTask(task, previousFields, "Could not restore the deadline");
        },
        title: "Undo",
      },
      style: Toast.Style.Success,
      title: fields.deadline ? `Due ${formatDayKey(fields.deadline)}` : "Deadline removed",
    });
  }

  async function onMoveTask(task: Task, taskList: TaskList) {
    const previousTaskListId = task.taskListId;

    if (!(await onUpdateTask(task, { taskListId: taskList.id }, "Could not move the task"))) {
      return;
    }

    await showToast({
      message: task.name,
      primaryAction: {
        onAction: async (toast) => {
          await toast.hide();
          await onUpdateTask(task, { taskListId: previousTaskListId }, "Could not move the task back");
        },
        title: "Undo",
      },
      style: Toast.Style.Success,
      title: `Moved to ${withEmoji(taskList)}`,
    });
  }

  async function onRemoveTask(task: Task) {
    const confirmed = await confirmAlert({
      icon: { source: Icon.Trash, tintColor: Color.Red },
      message: "This cannot be undone.",
      primaryAction: { style: Alert.ActionStyle.Destructive, title: "Delete" },
      title: `Delete "${task.name}"?`,
    });

    if (!confirmed) {
      return;
    }

    try {
      await mutate(removeTask(task.id), {
        shouldRevalidateAfter: false,
        optimisticUpdate: (current) =>
          current && { ...current, tasks: current.tasks.filter((currentTask) => currentTask.id !== task.id) },
      });

      await refreshMenuBar();
      await showToast({ message: task.name, style: Toast.Style.Success, title: "Task deleted" });
    } catch (error) {
      await showFailureToast(error, { title: "Could not delete the task" });
    }
  }

  async function onSaveHabit() {
    pop();
    revalidate();

    await refreshMenuBar();
  }

  function onSaveTask(task: Task, toast: Toast, isNew: boolean) {
    pop();
    revalidate();

    const taskList = taskLists.get(task.taskListId);

    if (!isNew || !taskList) {
      return;
    }

    toast.title = `Task created in ${withEmoji(taskList)}`;

    toast.primaryAction = {
      onAction: () => open(getWebUrl(`/tasks/${taskList.slug}`)),
      shortcut: Keyboard.Shortcut.Common.Open,
      title: "Open Task List",
    };

    toast.secondaryAction = {
      onAction: async () => {
        await toast.hide();

        await removeTask(task.id)
          .then(() => refreshMenuBar())
          .catch((error) => showFailureToast(error, { title: "Could not undo the task" }));

        revalidate();
      },
      title: "Undo",
    };
  }

  function renderOpenHabitsAction(shortcut?: Keyboard.Shortcut) {
    return (
      <Action.OpenInBrowser icon={Icon.Globe} shortcut={shortcut} title="Open Habits" url={getWebUrl("/habits")} />
    );
  }

  function renderToggleDetailAction() {
    return (
      <Action
        icon={Icon.Sidebar}
        onAction={() => setIsShowingDetail(!isShowingDetail)}
        shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
        title={isShowingDetail ? "Hide Details" : "Show Details"}
      />
    );
  }

  function renderSharedActions(options?: { withOpenHabits?: boolean }) {
    return (
      <ActionPanel.Section>
        <Action
          icon={Icon.Plus}
          onAction={() => push(<TaskForm onSave={(task, toast) => onSaveTask(task, toast, true)} />)}
          shortcut={Keyboard.Shortcut.Common.New}
          title="Create Task"
        />
        <Action
          icon={Icon.Plus}
          onAction={() => push(<HabitForm onSave={onSaveHabit} />)}
          shortcut={createHabitShortcut}
          title="Create Habit"
        />
        {options?.withOpenHabits !== false && renderOpenHabitsAction()}
        <Action.OpenInBrowser icon={Icon.Globe} title="Open Tasks" url={getWebUrl("/tasks")} />
        <Action
          icon={Icon.ArrowClockwise}
          onAction={revalidate}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          title="Refresh"
        />
        <SignOutAction />
      </ActionPanel.Section>
    );
  }

  function renderHabit(habit: Habit) {
    return (
      <TodayHabitItem
        dayKey={dayKey}
        detailAction={renderToggleDetailAction()}
        habit={habit}
        key={`habit-${habit.id}`}
        onToggle={() => onToggleHabit(habit)}
        sharedActions={renderSharedActions({ withOpenHabits: false })}
      />
    );
  }

  function renderTask(task: Task, overdue: boolean) {
    const isShared = task.userId !== data?.userId;

    return (
      <TodayTaskItem
        detailAction={renderToggleDetailAction()}
        isShared={isShared}
        isShowingDetail={isShowingDetail}
        key={`task-${task.id}`}
        onEdit={() =>
          push(
            <TaskForm
              isShared={isShared}
              onSave={(savedTask, toast) => onSaveTask(savedTask, toast, false)}
              task={task}
            />,
          )
        }
        onMove={(taskList) => onMoveTask(task, taskList)}
        onRemove={() => onRemoveTask(task)}
        onSetDeadline={(deadline) => onSetDeadline(task, deadline)}
        onToggle={() => onToggleTask(task)}
        otherTaskLists={ownTaskLists.filter((ownTaskList) => ownTaskList.id !== task.taskListId)}
        overdue={overdue}
        sharedActions={renderSharedActions()}
        task={task}
        taskList={isShared ? undefined : taskLists.get(task.taskListId)}
      />
    );
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={isShowingDetail && visibleItems.length > 0}
      onSelectionChange={(itemId) => setSelectedItemId(itemId ?? undefined)}
      searchBarAccessory={
        <List.Dropdown onChange={(value) => setFilter(value as TodayFilter)} storeValue tooltip="Show">
          <List.Dropdown.Item title="All" value="all" />
          <List.Dropdown.Item title="Habits" value="habits" />
          <List.Dropdown.Item title="Tasks" value="tasks" />
        </List.Dropdown>
      }
      searchBarPlaceholder="Search today's habits and tasks"
      selectedItemId={selectedItemId}
    >
      {error && !data ? (
        <List.EmptyView
          actions={<ActionPanel>{renderSharedActions()}</ActionPanel>}
          description={error.message}
          icon={Icon.ExclamationMark}
          title="Could not load today's habits and tasks"
        />
      ) : (
        <List.EmptyView
          actions={<ActionPanel>{renderSharedActions()}</ActionPanel>}
          icon={Icon.CheckCircle}
          title={isLoading ? "Loading" : "Nothing planned for today"}
        />
      )}

      {filter !== "tasks" && (
        <List.Section
          subtitle={data?.isResting ? undefined : `${completedHabitsCount}/${habits.length}`}
          title="Habits"
        >
          {data?.isResting ? (
            <List.Item
              actions={
                <ActionPanel>
                  <Action.OpenInBrowser
                    icon={Icon.Globe}
                    title="Open Rest Mode"
                    url={getWebUrl("/settings/rest-mode")}
                  />
                  {renderSharedActions()}
                </ActionPanel>
              }
              detail={<List.Item.Detail markdown="Your habits are paused while you rest." />}
              icon={{ source: Icon.Moon, tintColor: Color.Purple }}
              key="rest-mode"
              subtitle={isShowingDetail ? undefined : "Your habits are paused while you rest"}
              title="Rest mode is on"
            />
          ) : (
            habits.map(renderHabit)
          )}
        </List.Section>
      )}

      {filter !== "habits" && (
        <List.Section subtitle={String(overdueTasks.length)} title="Overdue">
          {overdueTasks.map((task) => renderTask(task, true))}
        </List.Section>
      )}

      {filter !== "habits" && (
        <List.Section subtitle={String(todayTasks.length)} title="Today">
          {todayTasks.map((task) => renderTask(task, false))}
        </List.Section>
      )}
    </List>
  );
}

export default withAccessToken(oauthService)(Today);
