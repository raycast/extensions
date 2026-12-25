import { Color, Image } from "@raycast/api";
import type { UpcomingDate } from "./hijri";
import type { Kind } from "./prayers";

// White line icons in assets/, drawn by scripts/icons.mjs, tinted at runtime.
const FILES: Record<Kind | UpcomingDate["kind"], string> = {
  fajr: "fajr.png",
  sunrise: "sunrise.png",
  dhuhr: "dhuhr.png",
  asr: "asr.png",
  maghrib: "maghrib.png",
  isha: "isha.png",
  lastThird: "last-third.png",
  calendar: "calendar.png",
  moon: "moon.png",
  star: "star.png",
};

export const ACCENT = Color.Green;
export const URGENT = Color.Orange;

export function icon(kind: Kind | UpcomingDate["kind"], tint: Color.ColorLike = Color.SecondaryText): Image {
  return { source: FILES[kind], tintColor: tint };
}
