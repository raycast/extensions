import { Icon, launchCommand, LaunchType, MenuBarExtra, open } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { setHabitCompleted, setBackgroundToken, updateTask } from "./api";
import { formatDayKey, formatTime } from "./dates";
import { withEmoji } from "./emojis";
import { getStoredToken } from "./oauth";
import { fetchToday, getRemainingSummary, isDueTask } from "./today-data";
import { getWebUrl } from "./urls";

async function fetchMenuBarData() {
  const token = await getStoredToken();

  if (!token) {
    return undefined;
  }

  setBackgroundToken(token);

  return await fetchToday();
}

async function launch(name: string) {
  await launchCommand({ name, type: LaunchType.UserInitiated });
}

export default function MenuBar() {
  const { data, error, isLoading, mutate } = useCachedPromise(fetchMenuBarData);

  const dayKey = data?.dayKey ?? "";
  const pendingHabits = (data?.habits ?? []).filter((habit) => !habit.history[dayKey].completed);
  const pendingTasks = (data?.tasks ?? []).filter((task) => isDueTask(task, dayKey) && !task.completedAt);
  const overdueTasks = pendingTasks.filter((task) => task.deadline < dayKey);
  const todayTasks = pendingTasks.filter((task) => task.deadline === dayKey);
  const pendingCount = (data?.isResting ? 0 : pendingHabits.length) + pendingTasks.length;

  async function onCompleteHabit(habit: Habit) {
    await mutate(setHabitCompleted(habit.id, dayKey, true)).catch(() => undefined);
  }

  async function onCompleteTask(task: Task) {
    await mutate(updateTask(task.id, { completedAt: new Date().toISOString() })).catch(() => undefined);
  }

  function renderTask(task: Task, overdue: boolean) {
    const subtitle = overdue ? formatDayKey(task.deadline) : task.deadlineTime && formatTime(task.deadlineTime);

    return (
      <MenuBarExtra.Item
        icon={Icon.Circle}
        key={task.id}
        onAction={() => onCompleteTask(task)}
        subtitle={subtitle || undefined}
        title={task.name}
        tooltip="Complete this task"
      />
    );
  }

  return (
    <MenuBarExtra
      icon={pendingCount || !data ? Icon.Circle : Icon.CheckCircle}
      isLoading={isLoading}
      title={pendingCount ? String(pendingCount) : undefined}
      tooltip={data ? getRemainingSummary(data.isResting ? 0 : pendingHabits.length, pendingTasks.length) : undefined}
    >
      {!data && !isLoading && (
        <MenuBarExtra.Item
          icon={error ? Icon.ExclamationMark : Icon.Person}
          onAction={() => launch("today")}
          title={error ? "Could not load today" : "Sign in to Resilience Club"}
        />
      )}

      {data?.isResting && <MenuBarExtra.Item icon={Icon.Moon} title="Rest mode is on" />}

      {data && !data.isResting && pendingHabits.length > 0 && (
        <MenuBarExtra.Section title="Habits">
          {pendingHabits.map((habit) => (
            <MenuBarExtra.Item
              icon={Icon.Circle}
              key={habit.id}
              onAction={() => onCompleteHabit(habit)}
              subtitle={habit.timeActive && habit.time ? formatTime(habit.time) : undefined}
              title={withEmoji(habit)}
              tooltip="Complete this habit"
            />
          ))}
        </MenuBarExtra.Section>
      )}

      {overdueTasks.length > 0 && (
        <MenuBarExtra.Section title="Overdue">
          {overdueTasks.map((task) => renderTask(task, true))}
        </MenuBarExtra.Section>
      )}

      {todayTasks.length > 0 && (
        <MenuBarExtra.Section title="Today">{todayTasks.map((task) => renderTask(task, false))}</MenuBarExtra.Section>
      )}

      {data && !pendingCount && <MenuBarExtra.Item icon={Icon.CheckCircle} title="All done for today" />}

      <MenuBarExtra.Section>
        <MenuBarExtra.Item icon={Icon.List} onAction={() => launch("today")} title="Today's Habits and Tasks" />
        <MenuBarExtra.Item icon={Icon.Plus} onAction={() => launch("create-task")} title="Create Task" />
        <MenuBarExtra.Item icon={Icon.Globe} onAction={() => open(getWebUrl("/habits"))} title="Open Resilience Club" />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
