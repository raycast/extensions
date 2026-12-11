import { Action, ActionPanel, Color, Icon, Keyboard, List, updateCommandMetadata, useNavigation } from "@raycast/api";
import { showFailureToast, useCachedPromise, withAccessToken } from "@raycast/utils";
import { useEffect, useState } from "react";
import { fetchHabits, fetchTaskLists, fetchTasks, fetchUser, setHabitCompleted, updateTask } from "./api";
import { formatDayKey, formatTime, getDayKey } from "./dates";
import { withEmoji } from "./emojis";
import HabitForm from "./habit-form";
import { oauthService } from "./oauth";
import SignOutAction from "./sign-out-action";
import TaskForm from "./task-form";
import { getWebUrl } from "./urls";

async function fetchToday(): Promise<TodayData> {
  const [user, habits, overdueTasks, todayTasks, taskLists] = await Promise.all([
    fetchUser(),
    fetchHabits(),
    fetchTasks({ deadlineScope: "overdue", includeShared: true }),
    fetchTasks({ deadlineScope: "today", includeShared: true }),
    fetchTaskLists(),
  ]);

  const dayKey = getDayKey(user.timeZone);

  const habitsOfToday = habits
    .filter((habit) => ["completed", "missed"].includes(habit.history[dayKey]?.status))
    .sort(
      (left, right) =>
        Number(left.history[dayKey].completed) - Number(right.history[dayKey].completed) || left.order - right.order,
    );

  return {
    dayKey,
    habits: habitsOfToday,
    isResting: !!user.restModeStartedAt,
    taskLists,
    tasks: [...overdueTasks, ...todayTasks],
    userId: user.id,
  };
}

function pluralize(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function getRemainingSummary(pendingHabitsCount: number, pendingTasksCount: number) {
  const parts = [
    ...(pendingHabitsCount ? [pluralize(pendingHabitsCount, "habit")] : []),
    ...(pendingTasksCount ? [pluralize(pendingTasksCount, "task")] : []),
  ];

  return parts.length ? `${parts.join(" and ")} left` : "All done for today";
}

function Today() {
  const { pop, push } = useNavigation();
  const [filter, setFilter] = useState<TodayFilter>("all");
  const [selectedItemId, setSelectedItemId] = useState<string>();
  const { data, error, isLoading, mutate, revalidate } = useCachedPromise(fetchToday);

  const dayKey = data?.dayKey ?? "";
  const habits = data?.habits ?? [];
  const tasks = data?.tasks ?? [];
  const completedHabitsCount = habits.filter((habit) => habit.history[dayKey].completed).length;
  const overdueTasks = tasks.filter((task) => task.deadline < dayKey);
  const todayTasks = tasks.filter((task) => task.deadline >= dayKey);
  const taskLists = new Map((data?.taskLists ?? []).map((taskList) => [taskList.id, taskList]));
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
    } catch (error) {
      await showFailureToast(error, { title: "Could not update the habit" });
    }
  }

  async function onToggleTask(task: Task) {
    const completedAt = task.completedAt ? null : new Date().toISOString();

    if (completedAt) {
      selectNextPendingItem(`task-${task.id}`);
    }

    try {
      await mutate(updateTask(task.id, { completedAt }), {
        shouldRevalidateAfter: false,
        optimisticUpdate: (current) =>
          current && {
            ...current,
            tasks: current.tasks.map((currentTask) =>
              currentTask.id === task.id ? { ...currentTask, completedAt } : currentTask,
            ),
          },
      });
    } catch (error) {
      await showFailureToast(error, { title: "Could not update the task" });
    }
  }

  function onSaveItem() {
    pop();
    revalidate();
  }

  function renderOpenHabitsAction(shortcut?: Keyboard.Shortcut) {
    return (
      <Action.OpenInBrowser icon={Icon.Globe} shortcut={shortcut} title="Open Habits" url={getWebUrl("/habits")} />
    );
  }

  function renderSharedActions(options?: { withOpenHabits?: boolean }) {
    return (
      <ActionPanel.Section>
        <Action
          icon={Icon.Plus}
          onAction={() => push(<TaskForm onSave={onSaveItem} />)}
          shortcut={Keyboard.Shortcut.Common.New}
          title="Create Task"
        />
        <Action icon={Icon.Plus} onAction={() => push(<HabitForm onSave={onSaveItem} />)} title="Create Habit" />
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
    const completed = habit.history[dayKey].completed;

    return (
      <List.Item
        accessories={habit.timeActive && habit.time ? [{ icon: Icon.Clock, text: formatTime(habit.time) }] : []}
        actions={
          <ActionPanel>
            <Action
              icon={completed ? Icon.Circle : Icon.CheckCircle}
              onAction={() => onToggleHabit(habit)}
              title={completed ? "Uncheck Habit" : "Complete Habit"}
            />
            {renderOpenHabitsAction(Keyboard.Shortcut.Common.Open)}
            {renderSharedActions({ withOpenHabits: false })}
          </ActionPanel>
        }
        icon={completed ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Circle}
        key={`habit-${habit.id}`}
        title={withEmoji(habit)}
      />
    );
  }

  function renderTask(task: Task, overdue: boolean) {
    const completed = !!task.completedAt;
    const isShared = task.userId !== data?.userId;
    const taskList = isShared ? undefined : taskLists.get(task.taskListId);
    const deadlineText = overdue ? formatDayKey(task.deadline) : task.deadlineTime && formatTime(task.deadlineTime);

    return (
      <List.Item
        accessories={[
          ...(isShared ? [{ icon: Icon.TwoPeople, tag: "Shared" }] : []),
          ...(taskList ? [{ tag: taskList.name }] : []),
          ...(deadlineText
            ? [{ icon: Icon.Calendar, text: { color: overdue ? Color.Red : undefined, value: deadlineText } }]
            : []),
        ]}
        actions={
          <ActionPanel>
            <Action
              icon={completed ? Icon.Circle : Icon.CheckCircle}
              onAction={() => onToggleTask(task)}
              title={completed ? "Reopen Task" : "Complete Task"}
            />
            <Action
              icon={Icon.Pencil}
              onAction={() => push(<TaskForm isShared={isShared} onSave={onSaveItem} task={task} />)}
              shortcut={Keyboard.Shortcut.Common.Edit}
              title="Edit Task"
            />
            {taskList && (
              <Action.OpenInBrowser
                icon={Icon.Globe}
                shortcut={Keyboard.Shortcut.Common.Open}
                title="Open Task List"
                url={getWebUrl(`/tasks/${taskList.slug}`)}
              />
            )}
            {renderSharedActions()}
          </ActionPanel>
        }
        icon={completed ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Circle}
        key={`task-${task.id}`}
        title={task.name}
      />
    );
  }

  return (
    <List
      isLoading={isLoading}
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
              icon={{ source: Icon.Moon, tintColor: Color.Purple }}
              key="rest-mode"
              subtitle="Your habits are paused while you rest"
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
