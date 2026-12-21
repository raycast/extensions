import { isoDate, formatCivilDate, RomanDateResult } from "./roman-calendar";

/** Résultat structuré renvoyé à l'IA. */
export function toolOutput(result: RomanDateResult) {
  return {
    date: formatCivilDate(result.civil, true, result.options.language),
    iso: isoDate(result.civil),
    julianDate: formatCivilDate(result.julian, false, result.options.language),
    abbreviated: `${result.abbreviated} ${result.yearAbbreviated}`,
    capitals: result.capitals.join(" "),
    latin: result.full.join(" "),
    weekday: result.weekdayLatin,
    translation: result.translation.join(", "),
    french: result.french.join(", "),
    yearAUC: result.auc,
    options: result.options,
    notes: result.notes,
  };
}
