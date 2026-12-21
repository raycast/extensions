import { getRomanDateOptions } from "../lib/preferences";
import { toRomanDate, today } from "../lib/roman-calendar";
import { toolOutput } from "../lib/tool-output";

type Input = {
  /** Décalage en jours par rapport à aujourd'hui : 0 aujourd'hui, 1 demain, -1 hier, 7 dans une semaine. */
  offsetDays?: number;
};

/** Donne la date romaine d'aujourd'hui (ou d'un jour proche). */
export default async function tool(input: Input) {
  const date = new Date();
  if (input.offsetDays) date.setDate(date.getDate() + Math.trunc(input.offsetDays));
  return toolOutput(toRomanDate(today(date), getRomanDateOptions()));
}
