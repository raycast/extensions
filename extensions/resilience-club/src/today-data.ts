import { fetchHabits, fetchTaskLists, fetchTasks, fetchUser } from "./api";
import { getDayKey } from "./dates";

export async function fetchToday(): Promise<TodayData> {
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

export function getRemainingSummary(pendingHabitsCount: number, pendingTasksCount: number) {
  const parts = [
    ...(pendingHabitsCount ? [pluralize(pendingHabitsCount, "habit")] : []),
    ...(pendingTasksCount ? [pluralize(pendingTasksCount, "task")] : []),
  ];

  return parts.length ? `${parts.join(" and ")} left` : "All done for today";
}

export function isDueTask(task: Task, dayKey: string) {
  return task.deadlineActive && task.deadline !== "" && task.deadline <= dayKey;
}
