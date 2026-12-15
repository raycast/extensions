import { getDay } from "../api";
import { dayFrom, dayView } from "../assistant";

type Input = {
  /** The day to read, YYYY-MM-DD in the user's timezone. Leave out for today. */
  date?: string;
};

/**
 * Reads one day of the user's Caaals food diary: what was eaten, the day's
 * calorie target and what is left, protein, the Quality score, each entry with
 * its id, and meals planned but not eaten yet.
 */
export default async function getDiary(input: Input) {
  const date = dayFrom(input.date, { allowFuture: true });
  return dayView(await getDay(date, { includePlanned: true }));
}
