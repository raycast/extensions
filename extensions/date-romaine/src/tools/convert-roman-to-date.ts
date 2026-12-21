import { getRomanDateOptions } from "../lib/preferences";
import { fromRomanDate } from "../lib/roman-calendar";
import { toolOutput } from "../lib/tool-output";

type Input = {
  /**
   * La date romaine telle qu'écrite, en latin : « a. d. XII Kal. Ian. MMDCCLXXIX A.V.C. »,
   * « ante diem tertium Nonas Maias anno 2779 ab Urbe condita », « pridie Idus Martias 44 av. J.-C. »,
   * « Kalendis Ianuariis 2027 ». L'année est facultative (année en cours par défaut).
   * Une année en chiffres arabes sans marqueur est comptée depuis notre ère ; en chiffres romains sans marqueur,
   * elle suit `yearCounting`.
   */
  romanDate: string;
  /** Comput des années quand l'année n'a pas de marqueur (A.V.C., A.D.) : "auc" ou "ad". */
  yearCounting?: "auc" | "ad";
  /**
   * Décalage grégorien : true pour rendre une date postérieure à 1582 dans le calendrier grégorien
   * (la date romaine étant julienne), false pour garder les chiffres juliens tels quels.
   */
  gregorianShift?: boolean;
};

/** Convertit une date romaine en date moderne. */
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
