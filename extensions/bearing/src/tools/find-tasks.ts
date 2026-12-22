import { call } from "../bearing";

type Input = {
  /** Words in the task name. Leave out to list every open task. */
  query?: string;
  /** Only tasks in this class or project. */
  area?: string;
  /** Only tasks due on or before this date, as YYYY-MM-DD. */
  dueBefore?: string;
};

/** Finds open tasks in Bearing, with ids, due dates, priorities (1 normal to 4 urgent), classes and goals. */
export default (input: Input) =>
  call("list_tasks", { query: input.query, area: input.area, due_before: input.dueBefore });
