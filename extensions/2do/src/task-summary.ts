import { repeatRule, Task } from "./2do";

const NOTES_LIMIT = 500;

// A task as the AI tools return it: empty fields left out and long notes cut, to keep results small.
export function taskSummary(task: Task) {
  const { notes = "", action, tags = [] } = task;
  return {
    taskId: task.task_id,
    title: task.title,
    list: task.list_title,
    ...(task.task_type !== "normal" && { type: task.task_type }),
    ...(notes && { notes: notes.length > NOTES_LIMIT ? `${notes.slice(0, NOTES_LIMIT)}… (cut)` : notes }),
    ...(task.start_date && { start: [task.start_date, task.start_time].filter(Boolean).join(" ") }),
    ...(task.due_date && { due: [task.due_date, task.due_time].filter(Boolean).join(" ") }),
    ...(task.presentation?.is_overdue && { overdue: true }),
    ...(task.priority !== "none" && { priority: task.priority }),
    ...(task.starred && { starred: true }),
    ...(tags.length > 0 && { tags: tags.map((t) => t.title) }),
    ...(action && action.type !== "none" && { action }),
    ...(repeatRule(task) && { repeats: repeatRule(task) }),
    ...(task.completed && { completed: task.completion_date ?? true }),
  };
}
