import { getRomanDateOptions } from "../lib/preferences";
import { toRomanDate, today } from "../lib/roman-calendar";
import { toolOutput } from "../lib/tool-output";

type Input = {
  /** Day offset from today. Use 1 for tomorrow or -1 for yesterday. */
  offsetDays?: number;
};

/** Get the Roman date for today or a nearby day. */
export default async function tool(input: Input) {
  const date = new Date();
  if (input.offsetDays) date.setDate(date.getDate() + Math.trunc(input.offsetDays));
  return toolOutput(toRomanDate(today(date), getRomanDateOptions()));
}
