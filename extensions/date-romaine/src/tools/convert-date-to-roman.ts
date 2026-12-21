import { getRomanDateOptions } from "../lib/preferences";
import { parseCivilDate, toRomanDate } from "../lib/roman-calendar";
import { toolOutput } from "../lib/tool-output";

type Input = {
  /**
   * Année civile. Négative avant notre ère, sans année zéro : -753 = 753 av. J.-C., -44 = 44 av. J.-C.
   * Entre -753 et 3000. Si absente, utilise `text`.
   */
  year?: number;
  /** Mois de 1 (janvier) à 12 (décembre). */
  month?: number;
  /** Jour du mois, de 1 à 31. */
  day?: number;
  /**
   * Date en texte libre si year/month/day ne sont pas donnés : « 21/12/2026 », « 2026-12-21 »,
   * « 21 avril 753 av. J.-C. », « demain ». Sans année, l'année en cours.
   */
  text?: string;
  /** Comput des années : "auc" (ab Urbe condita, défaut des préférences) ou "ad" (Anno Domini). */
  yearCounting?: "auc" | "ad";
  /** Chiffres romains : "subtractive" (IV, IX) ou "additive" (IIII, VIIII). */
  numerals?: "subtractive" | "additive";
  /**
   * Décalage grégorien : true pour convertir d'abord une date grégorienne (après le 15 octobre 1582)
   * dans le calendrier julien. false pour la lire telle quelle. Par défaut : les préférences.
   */
  gregorianShift?: boolean;
};

/** Convertit une date moderne en date romaine. */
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
