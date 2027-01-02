import { getObjectives } from "../lib/sunsama-client";
import { dayOrToday } from "../lib/date";

type Input = {
  /** Any day in the week to list, as YYYY-MM-DD. Leave empty for this week. */
  day?: string;
};

/** List a week's objectives with their ids, notes, and whether they are done. */
export default async function tool(input: Input) {
  return {
    objectives: await getObjectives(dayOrToday(input.day)),
  };
}
