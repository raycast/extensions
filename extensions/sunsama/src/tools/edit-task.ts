import { connectedSession, requireSession } from "../lib/mcp";
import { Tool } from "@raycast/api";
import {
  alignWithObjective,
  editNotes,
  editTitle,
  getObjectiveTitle,
  getTask,
  plannedTimeSteps,
  setChannel,
  setDailyPriority,
  setDueDate,
  setParallel,
  subtasksWithPlannedTime,
} from "../lib/sunsama-client";
import { parseDay } from "../lib/date";
import { checkMinutes } from "../lib/time";

type Input = {
  /** The task id, from get-tasks. */
  taskId: string;
  /** A new title. */
  title?: string;
  /** New notes in Markdown. Replaces the existing notes entirely. */
  notes?: string;
  /**
   * New planned time in whole minutes. Subtask planned times are cleared
   * first, since Sunsama derives the task total from them.
   */
  timeEstimate?: number;
  /** The channel name to move it to. Use the exact name from get-channels. */
  channel?: string;
  /** true for Parallel, alongside other Parallel tasks; false for Focused. */
  parallel?: boolean;
  /** New priority for the task's day, or "none" to clear it. */
  priority?: "urgent" | "important" | "normal" | "low" | "none";
  /** New deadline as YYYY-MM-DD, or "none" to clear it. */
  dueDate?: string;
  /** Objective id from get-objectives, or "none" to unlink the task. */
  objectiveId?: string;
};

/** The value to send for a field where "none" means clear it. */
const orNull = <T extends string>(value: T) =>
  value === "none" ? null : (value as Exclude<T, "none">);

/**
 * Edit a task's title, notes, planned time, channel, Focused or Parallel mode,
 * priority, due date, or objective. Only the fields given are changed.
 *
 * Each field is its own request to Sunsama, so one can fail after another has
 * already landed. Every field is attempted unless the sign-in ends, and the
 * result says which ones changed and which failed, so a retry can be limited to
 * what didn't take.
 */
export default async function tool(input: Input) {
  const { taskId } = input;
  const edits: Array<[string, () => Promise<void>]> = [];

  if (input.title?.trim()) {
    const title = input.title.trim();
    edits.push(["title", () => editTitle(taskId, title)]);
  }
  if (typeof input.notes === "string") {
    const notes = input.notes;
    edits.push(["notes", () => editNotes(taskId, notes)]);
  }
  if (typeof input.timeEstimate === "number") {
    const minutes = checkMinutes(input.timeEstimate);
    // Sunsama derives the task total from subtask estimates and rejects a
    // task-level one while any exist, so those are cleared first.
    edits.push([
      "timeEstimate",
      async () => {
        const session = await connectedSession();
        const task = await getTask(taskId);
        const steps = plannedTimeSteps(
          taskId,
          minutes,
          task ? subtasksWithPlannedTime(task) : [],
        );
        let cleared = 0;
        try {
          for (const step of steps) {
            await requireSession(session);
            await step.run();
            if (step.clears) cleared++;
          }
        } catch (error) {
          if (cleared === 0) throw error;
          const detail = error instanceof Error ? error.message : String(error);
          throw new Error(
            `Cleared ${cleared} subtask planned times, then: ${detail}`,
          );
        }
      },
    ]);
  }
  if (input.channel?.trim()) {
    const channel = input.channel.trim();
    edits.push(["channel", () => setChannel(taskId, channel)]);
  }

  if (typeof input.parallel === "boolean") {
    const parallel = input.parallel;
    edits.push(["parallel", () => setParallel(taskId, parallel)]);
  }
  if (input.priority) {
    const priority = orNull(input.priority);
    edits.push(["priority", () => setDailyPriority(taskId, priority)]);
  }
  if (input.dueDate?.trim()) {
    const given = orNull(input.dueDate.trim());
    const dueDate = given && parseDay(given);
    edits.push(["dueDate", () => setDueDate(taskId, dueDate)]);
  }
  if (input.objectiveId?.trim()) {
    const objectiveId = orNull(input.objectiveId.trim());
    edits.push(["objective", () => alignWithObjective(taskId, objectiveId)]);
  }

  if (edits.length === 0) throw new Error("Nothing to change.");

  const changed: string[] = [];
  const failed: Array<{ field: string; error: string }> = [];
  const session = await connectedSession();
  for (const [field, run] of edits) {
    try {
      await requireSession(session);
      await run();
      changed.push(field);
    } catch (error) {
      failed.push({
        field,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (changed.length === 0)
    throw new Error(failed.map((f) => `${f.field}: ${f.error}`).join("; "));
  return { changed, failed };
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  if (typeof input.timeEstimate === "number") checkMinutes(input.timeEstimate);
  const objectiveId = input.objectiveId?.trim();
  const [task, objective] = await Promise.all([
    getTask(input.taskId),
    objectiveId && objectiveId !== "none"
      ? getObjectiveTitle(objectiveId).then((title) => title ?? objectiveId)
      : undefined,
  ]);
  /** "none" clears a field, so say that instead. */
  const orClear = (value?: string) => (value === "none" ? "Clear" : value);
  return {
    message: "Apply these changes?",
    info: [
      { name: "Task", value: task?.title ?? input.taskId },
      { name: "Title", value: input.title },
      {
        name: "Notes",
        value: input.notes?.trim() === "" ? "Clear" : input.notes,
      },
      {
        name: "Planned time",
        value:
          typeof input.timeEstimate === "number"
            ? `${input.timeEstimate} minutes`
            : undefined,
      },
      {
        name: "Subtask planned times",
        value:
          typeof input.timeEstimate === "number" &&
          task &&
          subtasksWithPlannedTime(task).length > 0
            ? "Clear"
            : undefined,
      },
      { name: "Channel", value: input.channel },
      {
        name: "Focus mode",
        value:
          typeof input.parallel === "boolean"
            ? input.parallel
              ? "Parallel"
              : "Focused"
            : undefined,
      },
      { name: "Priority", value: orClear(input.priority) },
      { name: "Due date", value: orClear(input.dueDate) },
      {
        name: "Objective",
        value: objectiveId === "none" ? "Unlink" : objective,
      },
    ],
  };
};
