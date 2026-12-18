import { call } from "../bearing";

type Input = {
  /** The task id, from find-tasks or get-today. */
  id: string;
};

/** Marks a Bearing task as done. */
export default (input: Input) => call("complete_task", { id: input.id });
