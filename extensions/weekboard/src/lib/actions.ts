import { type DayKey, isClosed, parseLine, type Task, type TaskCreate, type TaskUpdate } from "../domain";

/** The task a typed line describes; undefined when nothing is left for a title once the tokens are out. */
export const taskFromLine = (line: string, today: DayKey): TaskCreate | undefined => {
  const { title, status, area, day, tags, people } = parseLine(line, today);
  return title ? { title, status, area, day: day ?? null, tags, people, today } : undefined;
};

/** Moving unfinished work off a past day counts as carrying it over, as the web app does; a dropped task reopens. */
export const moveTo = (task: Task, day: DayKey | null, today: DayKey): TaskUpdate => ({
  day,
  today,
  ...(day !== null && task.day !== null && task.day < today && !isClosed(task.status) ? { carried: true } : {}),
  ...(task.status === "dropped" ? { status: "todo" as const } : {}),
});
