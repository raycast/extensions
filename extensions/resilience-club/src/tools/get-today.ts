import { withAccessToken } from "@raycast/utils";
import { oauthService } from "../oauth";
import { fetchToday, isDueTask } from "../today-data";

async function getToday() {
  const today = await fetchToday();
  const taskLists = new Map(today.taskLists.map((taskList) => [taskList.id, taskList.name]));

  return {
    date: today.dayKey,
    habits: today.habits.map((habit) => ({
      completed: habit.history[today.dayKey].completed,
      id: habit.id,
      name: habit.name,
      time: habit.timeActive ? habit.time : "",
    })),
    isResting: today.isResting,
    tasks: today.tasks
      .filter((task) => isDueTask(task, today.dayKey))
      .map((task) => ({
        completed: !!task.completedAt,
        deadline: task.deadline,
        deadlineTime: task.deadlineTime,
        id: task.id,
        list: taskLists.get(task.taskListId) ?? "",
        name: task.name,
        overdue: task.deadline < today.dayKey,
      })),
  };
}

export default withAccessToken(oauthService)(getToday);
