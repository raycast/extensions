import type { Color, Image } from "@raycast/api";

import type { EventName } from "./times";

/** Unroll's names, colors and painted icons for each time of the day. Colors are the app's own prayer palette. */
export const NAMES: Record<EventName, string> = {
  fajr: "Fajr",
  sunrise: "Sunrise",
  dhuhr: "Dhuhr",
  asr: "Asr",
  maghrib: "Maghrib",
  isha: "Isha",
};

export const COLORS: Record<EventName, Color.Dynamic> = {
  fajr: { light: "#6A5AD0", dark: "#9D8FF6", adjustContrast: true },
  sunrise: { light: "#C98A1E", dark: "#E8B65A", adjustContrast: true },
  dhuhr: { light: "#D4931A", dark: "#F6BD45", adjustContrast: true },
  asr: { light: "#CC682C", dark: "#F39456", adjustContrast: true },
  maghrib: { light: "#C23A51", dark: "#EF6B80", adjustContrast: true },
  isha: { light: "#3242A8", dark: "#6F7EEC", adjustContrast: true },
};

/** Unroll's warm brown accent. */
export const ACCENT: Color.Dynamic = { light: "#7A4E2D", dark: "#D9B790", adjustContrast: true };

/** The painted icon; grey for a time that has passed. Isha has a lighter moon for the dark theme. */
export function eventIcon(name: EventName, passed = false): Image.ImageLike {
  if (passed) return { source: `${name}-grey.png` };
  if (name === "isha") return { source: { light: "isha.png", dark: "isha-night.png" } };
  return { source: `${name}.png` };
}

export const UNROLL_URL = "https://www.unrollapp.com/?ref=raycast";
