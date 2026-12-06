import { Color } from "@raycast/api";

export const API = "https://jourtempo.fr/api/v1";
export const WEBSITE = "https://jourtempo.fr/";

export type Colour = "bleu" | "blanc" | "rouge";

export interface Day {
  date: string;
  code: string;
  libelle: string;
}

export interface TempoResponse {
  aujourdhui: Day;
  demain: Day;
  saison?: {
    compteurs?: Record<Colour, { quota: number; tombes: number; restants: number }>;
  };
}

export interface EjpDay {
  date: string;
  ejp: boolean | null;
  code: string;
}

export interface EjpResponse {
  en_saison: boolean;
  aujourdhui: EjpDay;
  demain: EjpDay;
  saison?: { restants: number; quota: number };
}

const NAMES: Record<Colour, string> = { bleu: "Blue", blanc: "White", rouge: "Red" };
const COLOURS: Record<Colour, Color> = { bleu: Color.Blue, blanc: Color.SecondaryText, rouge: Color.Red };

export function isColour(code: string): code is Colour {
  return code === "bleu" || code === "blanc" || code === "rouge";
}

export function colourName(code: string): string {
  return isColour(code) ? NAMES[code] : "Not announced yet";
}

export function colourTint(code: string): Color {
  return isColour(code) ? COLOURS[code] : Color.SecondaryText;
}

export function formatDate(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

export function ejpLabel(day: EjpDay, inSeason: boolean): string {
  if (!inSeason) return "Out of season";
  if (day.ejp === true) return "EJP day";
  if (day.ejp === false) return "Normal day";
  return "Not published yet";
}
