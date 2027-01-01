import { getRomanDateOptions } from "../lib/preferences";
import { parseCivilDate, toRomanDate } from "../lib/roman-calendar";
import { toolOutput } from "../lib/tool-output";

type Input = {
  /** Civil year from -753 to 3000, excluding zero. Negative years indicate BCE. */
  year?: number;
  /** Month number, January = 1. */
  month?: number;
  /** Day of the month, 1–31. */
  day?: number;
  /** Civil date or relative day, e.g. 21 April 753 BCE or tomorrow. */
  text?: string;
  /** Year numbering system. */
  yearCounting?: "auc" | "ad";
  /** Roman numeral style. */
  numerals?: "subtractive" | "additive";
  /** Convert Gregorian input to Julian before counting. */
  gregorianShift?: boolean;
};

/** Convert a civil date to a Roman date. */
export default async function tool(input: Input) {
  const civil =
    input.year !== undefined && input.month !== undefined && input.day !== undefined
      ? { year: input.year, month: input.month, day: input.day }
      : parseCivilDate(input.text ?? "");
  const options = getRomanDateOptions({
    ...(input.yearCounting && { yearCounting: input.yearCounting }),
    ...(input.numerals && { numerals: input.numerals }),
    ...(input.gregorianShift !== undefined && { gregorianShift: input.gregorianShift }),
  });
  return toolOutput(toRomanDate(civil, options));
}
