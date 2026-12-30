import type { Family } from "../types/catalog";

/** A family name as fonts.google.com writes it in URLs: `Instrument+Sans`. */
export const encodeFamily = (name: string) => encodeURIComponent(name).replace(/%20/g, "+");

export const specimenUrl = (family: Family, tab: "" | "/about" = "") =>
  `https://fonts.google.com/specimen/${encodeFamily(family.family)}${tab}`;

/** fonts.google.com's JSON endpoints prefix the body with `)]}'`. */
export const parseGoogleJson = (text: string): unknown => JSON.parse(text.slice(text.indexOf("{")));
