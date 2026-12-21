import { isoDate, formatCivilDate, RomanDateResult } from "./roman-calendar";

/** Résultat structuré renvoyé à l'IA. */
export function toolOutput(result: RomanDateResult) {
  return {
    date: formatCivilDate(result.civil, true, result.options.translationLanguage),
    iso: isoDate(result.civil),
    julianDate: formatCivilDate(result.julian, false, result.options.translationLanguage),
    abbreviated: `${result.abbreviated} ${result.yearAbbreviated}`,
    capitals: result.capitals.join(" "),
    latin: result.full.join(" "),
    weekday: result.weekdayLatin,
    weekdayNames: result.weekdayNames,
    translation: result.translation.join(", "),
    yearAUC: result.auc,
    options: result.options,
    notes: result.notes,
  };
}
