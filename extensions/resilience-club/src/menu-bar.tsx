import { Icon, launchCommand, LaunchType, MenuBarExtra, open } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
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
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: "Could not open the command" });
  }
}

type MenuEntry = {
  hint?: string;
  id: string;
  subtitle?: string;
  title: string;
};

function addToDuplicates(
  entries: MenuEntry[],
  getAddition: (entry: MenuEntry, position: number) => string | undefined,
) {
  const positions = new Map<string, number>();
  const counts = new Map<string, number>();

  for (const entry of entries) {
    const label = `${entry.title}\n${entry.subtitle ?? ""}`;

    counts.set(label, (counts.get(label) ?? 0) + 1);
  }

  return entries.map((entry) => {
    const label = `${entry.title}\n${entry.subtitle ?? ""}`;
    const position = positions.get(label) ?? 0;

    positions.set(label, position + 1);

    const addition = (counts.get(label) ?? 0) > 1 ? getAddition(entry, position) : undefined;

    return addition ? { ...entry, subtitle: [entry.subtitle, addition].filter(Boolean).join(" · ") } : entry;
  });
}

function getDistinctSubtitles(entries: MenuEntry[]) {
  const entriesWithHints = addToDuplicates(entries, (entry) => entry.hint);

  const distinctEntries = addToDuplicates(entriesWithHints, (_entry, position) =>
    position ? String(position + 1) : undefined,
  );

  return new Map(distinctEntries.map((entry) => [entry.id, entry.subtitle]));
}

export default function MenuBar() {
  const { data, error, isLoading, mutate } = useCachedPromise(fetchMenuBarData);

  const dayKey = data?.dayKey ?? "";
  const pendingHabits = (data?.habits ?? []).filter((habit) => !habit.history[dayKey].completed);
  const pendingTasks = (data?.tasks ?? []).filter((task) => isDueTask(task, dayKey) && !task.completedAt);
  const overdueTasks = pendingTasks.filter((task) => task.deadline < dayKey);
  const todayTasks = pendingTasks.filter((task) => task.deadline === dayKey);
  const pendingCount = (data?.isResting ? 0 : pendingHabits.length) + pendingTasks.length;

  const taskLists = new Map(
    (data?.taskLists ?? []).map((taskList) => [taskList.id, taskList.name.toLocaleUpperCase()]),
  );

  const subtitles = getDistinctSubtitles([
    ...(data?.isResting ? [] : pendingHabits).map((habit) => ({
      id: `habit-${habit.id}`,
      subtitle: habit.timeActive && habit.time ? formatTime(habit.time) : undefined,
      title: withEmoji(habit).toLocaleUpperCase(),
    })),
    ...pendingTasks.map((task) => ({
      hint: taskLists.get(task.taskListId),
      id: `task-${task.id}`,
      subtitle:
        (task.deadline < dayKey ? formatDayKey(task.deadline) : task.deadlineTime && formatTime(task.deadlineTime)) ||
        undefined,
      title: task.name.toLocaleUpperCase(),
    })),
  ]);

  async function onCompleteHabit(habit: Habit) {
    try {
      await mutate(setHabitCompleted(habit.id, dayKey, true));
    } catch (error) {
      await showFailureToast(error, { title: "Could not complete the habit" });
    }
  }

  async function onCompleteTask(task: Task) {
    try {
      await mutate(updateTask(task.id, { completedAt: new Date().toISOString() }));
    } catch (error) {
      await showFailureToast(error, { title: "Could not complete the task" });
    }
  }

  function renderTask(task: Task) {
    return (
      <MenuBarExtra.Item
        icon={Icon.Circle}
        key={task.id}
        onAction={() => onCompleteTask(task)}
        subtitle={subtitles.get(`task-${task.id}`)}
        title={task.name.toLocaleUpperCase()}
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
              subtitle={subtitles.get(`habit-${habit.id}`)}
              title={withEmoji(habit).toLocaleUpperCase()}
              tooltip="Complete this habit"
            />
          ))}
        </MenuBarExtra.Section>
      )}

      {overdueTasks.length > 0 && (
        <MenuBarExtra.Section title="Overdue">{overdueTasks.map(renderTask)}</MenuBarExtra.Section>
      )}

      {todayTasks.length > 0 && <MenuBarExtra.Section title="Today">{todayTasks.map(renderTask)}</MenuBarExtra.Section>}

      {data && !pendingCount && <MenuBarExtra.Item icon={Icon.CheckCircle} title="All done for today" />}

      <MenuBarExtra.Section>
        <MenuBarExtra.Item icon={Icon.List} onAction={() => launch("today")} title="Today's Habits and Tasks" />
        <MenuBarExtra.Item icon={Icon.Plus} onAction={() => launch("create-task")} title="Create Task" />
        <MenuBarExtra.Item icon={Icon.Globe} onAction={() => open(getWebUrl("/habits"))} title="Open Resilience Club" />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
