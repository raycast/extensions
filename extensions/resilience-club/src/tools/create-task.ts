import { Tool } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import { createTask, fetchTaskLists } from "../api";
import { formatDayKey, formatTime } from "../dates";
import { withEmoji } from "../emojis";
import { refreshMenuBar } from "../menu-bar-refresh";
import { oauthService } from "../oauth";
import { getPreferredTaskList, rememberTaskList } from "../task-lists";

type Input = {
  /**
   * The title of the task, as plain text.
   */
  name: string;
  /**
   * The id of the list that receives the task, as returned by the get-task-lists tool. Never guess it.
   * Leave it out when the member names no list: the task then goes to the list used last.
   */
  taskListId?: number;
  /**
   * The day the task is due, as YYYY-MM-DD in the member's local time (2026-03-14).
   * Leave it out when the member gives no date.
   */
  deadline?: string;
  /**
   * The time the task is due, as HH:mm on a 24-hour clock in the member's local time (09:30, 18:00).
   * Only with a deadline. Leave it out when the member gives no time.
   */
  deadlineTime?: string;
  /**
   * Notes for the task, as plain text. Leave it out when there are none.
   */
  notes?: string;
};

async function getTaskList(input: Input) {
  const taskLists = await fetchTaskLists();

  if (input.taskListId === undefined) {
    const taskList = getPreferredTaskList(taskLists);

    if (!taskList) {
      throw new Error("No task list found");
    }

    return taskList;
  }

  const taskList = taskLists.find((currentTaskList) => currentTaskList.id === input.taskListId);

  if (!taskList) {
    throw new Error("This task list was not found. Call get-task-lists to get the ids of the member's lists.");
  }

  return taskList;
}

async function createTaskTool(input: Input) {
  const taskList = await getTaskList(input);

  const task = await createTask({
    ...(input.deadline && { deadline: input.deadline, deadlineTime: input.deadlineTime ?? "" }),
    name: input.name.trim(),
    notes: input.notes?.trim() ?? "",
    taskListId: taskList.id,
  });

  rememberTaskList(taskList.id);

  await refreshMenuBar();

  return {
    deadline: task.deadline,
    deadlineTime: task.deadlineTime,
    id: task.id,
    list: taskList.name,
    name: task.name,
  };
}

export const confirmation: Tool.Confirmation<Input> = withAccessToken(oauthService)(async (input: Input) => {
  const taskList = await getTaskList(input);

  const deadline = input.deadline && [
    formatDayKey(input.deadline),
    ...(input.deadlineTime ? [formatTime(input.deadlineTime)] : []),
  ];

  return {
    info: [
      { name: "Task", value: input.name.trim() },
      { name: "List", value: withEmoji(taskList) },
      ...(deadline ? [{ name: "Deadline", value: deadline.join(", ") }] : []),
      ...(input.notes?.trim() ? [{ name: "Notes", value: input.notes.trim() }] : []),
    ],
    message: "Create this task?",
  };
});

export default withAccessToken(oauthService)(createTaskTool);
