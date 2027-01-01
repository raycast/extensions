import { TimezoneBuddy } from "../interfaces/TimezoneBuddy";

export type BuddySortMode = "name" | "time" | "timezone";

// Minutes ahead of UTC right now, e.g. 330 for Asia/Kolkata (accounts for daylight saving).
export function getUtcOffsetMinutes(tz: string, date = new Date()): number {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" })
    .formatToParts(date)
    .find((p) => p.type === "timeZoneName")?.value;
  const match = part?.match(/GMT([+-])(\d{2}):(\d{2})/);
  if (!match) {
    return 0; // "GMT" with no offset
  }
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === "-" ? -minutes : minutes;
}

const byName = (a: TimezoneBuddy, b: TimezoneBuddy) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

export function sortBuddies(buddies: TimezoneBuddy[], mode: BuddySortMode): TimezoneBuddy[] {
  const sorted = [...buddies];
  switch (mode) {
    case "name":
      return sorted.sort(byName);
    case "time":
      return sorted.sort((a, b) => getUtcOffsetMinutes(a.tz) - getUtcOffsetMinutes(b.tz) || byName(a, b));
    case "timezone":
      return sorted.sort((a, b) => a.tz.localeCompare(b.tz) || byName(a, b));
  }
}
