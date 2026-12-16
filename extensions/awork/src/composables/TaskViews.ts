import { midnight } from "./TaskPayload";

export type TaskView = Preferences.Widgets.TaskCount["taskView"];
export type TaskSource = Exclude<TaskView, "all">;

export const taskViews = {
  new: { title: "New Tasks", command: "newTasks" },
  "my-tasks": { title: "My Tasks", command: "myTasks" },
  private: { title: "Private Tasks", command: "privateTasks" },
} satisfies Record<TaskSource, { title: string; command: string }>;

export const taskSources = Object.keys(taskViews) as TaskSource[];
export const isTaskSource = (value: string): value is TaskSource => Object.hasOwn(taskViews, value);

// Keep the command results and the widget counts on the same awork filters.
export function taskViewQuery(source: TaskSource, now: Date) {
  const path = source === "private" ? "me/privatetasks" : "me/assignedtasks";
  const query: Record<string, string> = { filterby: "taskStatus/type ne 'done'" };
  if (source !== "private") query.filterby += " and project/projectStatus/type ne 'closed'";
  if (source === "new") {
    // Both bounds are inclusive. Count today and the previous six local dates,
    // including across DST changes, without including tomorrow's midnight.
    query.assignedOnFrom = midnight(now, -6).toISOString();
    query.assignedOnTo = now.toISOString();
  }
  return { path, query };
}
