import { isoDate, formatCivilDate, RomanDateResult } from "./roman-calendar";

/** Structured result returned to Raycast AI. */
export function toolOutput(result: RomanDateResult) {
  return {
    date: formatCivilDate(result.civil, true),
    iso: isoDate(result.civil),
    julianDate: formatCivilDate(result.julian),
    abbreviated: `${result.abbreviated} ${result.yearAbbreviated}`,
    capitals: result.capitals.join(" "),
    latin: result.full.join(" "),
    weekday: result.weekdayLatin,
    translation: result.translation.join(", "),
    yearAUC: result.auc,
    options: result.options,
    notes: result.notes,
  };
}
