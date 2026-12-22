import { getRomanDateOptions } from "../lib/preferences";
import { fromRomanDate } from "../lib/roman-calendar";
import { toolOutput } from "../lib/tool-output";

type Input = {
  /** Latin date, e.g. pridie Idus Martias 44 BCE. An omitted year defaults to the current year. */
  romanDate: string;
  /** Year numbering for Roman numerals without an era. */
  yearCounting?: "auc" | "ad";
  /** Convert Julian dates to Gregorian after the reform. */
  gregorianShift?: boolean;
};

/** Convert a Latin Roman date to a civil date. */
export default async function tool(input: Input) {
  const options = getRomanDateOptions({
    ...(input.yearCounting && { yearCounting: input.yearCounting }),
    ...(input.gregorianShift !== undefined && { gregorianShift: input.gregorianShift }),
  });
  const r = fromRomanDate(input.romanDate, options);
  return {
    ...toolOutput(r.roman),

    yearAssumed: r.yearAssumed,
    writtenWeekdayMismatch: r.weekdayMismatch,
  };
}
