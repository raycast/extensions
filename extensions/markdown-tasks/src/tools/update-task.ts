import { Tool } from "@raycast/api";
import { describeMove, findTaskById, toolContext, updateTask, withoutStatusTags } from "../api/aiTools.service";
import { childNotes } from "../api/tasks.service";

type Input = {
  /** Task id from get-tasks or create-tasks. */
  id: string;
  /** New title. */
  title?: string;
  /** Lines to add below the current notes, separated by \n. Use this for "add a note". */
  addNotes?: string;
  /** Notes that replace all current notes and subtasks, separated by \n. Only when the user asks to rewrite notes. */
  notes?: string;
  /** True to delete all current notes and subtasks. Only when the user asks to clear them. Omit when sending notes. */
  clearNotes?: boolean;
  /** New When date (the day the user plans to do it), yyyy-mm-dd, or "none" to clear it. Omit to keep it. */
  when?: string;
  /** New deadline, yyyy-mm-dd, or "none" to clear it. Omit to keep it. */
  due?: string;
  /** True to mark as waiting on someone (#waiting), false to make it a normal task again. */
  waiting?: boolean;
  /** True to make this the task the user is doing now (#doing; stops any other doing task), false to stop doing it. */
  doing?: boolean;
  /** New priority, or "none" to clear it. Omit to keep it. */
  priority?: "highest" | "high" | "medium" | "low" | "lowest" | "none";
  /** "completed" to check it off, "cancelled" to cancel it, "open" to reopen it. */
  status?: "open" | "completed" | "cancelled";
  /** Move to this project (title, alias or path from get-projects), or "Inbox". */
  project?: string;
  /** Move to this area (name from get-projects), with no project. Omit when moving to a project. */
  area?: string;
};

function changes(input: Input, currentNotes: string, destination?: string) {
  const rows: { name: string; value?: string }[] = [];
  const set = (v?: string) => (v?.trim() ? v.trim() : undefined);
  if (set(input.title)) rows.push({ name: "Title", value: set(input.title) });
  if (input.status) rows.push({ name: "Status", value: input.status });
  if (set(input.when)) rows.push({ name: "When", value: set(input.when) });
  if (set(input.due)) rows.push({ name: "Due", value: set(input.due) });
  if (input.priority) rows.push({ name: "Priority", value: input.priority });
  if (input.waiting !== undefined) rows.push({ name: "Waiting", value: input.waiting ? "yes" : "no" });
  if (input.doing !== undefined) rows.push({ name: "Doing", value: input.doing ? "yes, stops any other" : "no" });
  if (destination) rows.push({ name: "Move to", value: destination });
  if (set(input.notes)) {
    // Show what is being replaced, so dropped notes or subtasks are visible before confirming.
    if (currentNotes) rows.push({ name: "Replaces notes", value: currentNotes });
    rows.push({ name: "Notes", value: set(input.notes) });
  }
  if (input.clearNotes && currentNotes) rows.push({ name: "Deletes notes", value: currentNotes });
  if (set(input.addNotes)) rows.push({ name: "Add notes", value: set(input.addNotes) });
  return rows;
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const ctx = await toolContext();
  const task = await findTaskById(ctx, input.id);
  const destination = await describeMove(ctx, input);
  return {
    message: `Update "${withoutStatusTags(task.title)}"?`,
    info: [{ name: "Project", value: task.note }, ...changes(input, childNotes(task).join("\n"), destination)],
  };
};

/** Edit a task: title, notes (add or replace), When and due dates, priority, waiting, doing, status (complete, cancel, reopen), or move it to another project or area. Returns the task with its new id. */
export default async function tool(input: Input) {
  return updateTask(await toolContext(), input);
}
