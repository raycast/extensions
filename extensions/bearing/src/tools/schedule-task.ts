import { call } from "../bearing";

type Input = {
  /** The task id, from find-tasks or get-today. */
  id: string;
  /** Start as YYYY-MM-DDTHH:MM. Leave out for the next free slot. */
  start?: string;
  /** Length in minutes. Leave out for the user's usual block length. */
  minutes?: number;
};

/** Blocks time on the calendar for a Bearing task. */
export default (input: Input) => call("time_block", input);
