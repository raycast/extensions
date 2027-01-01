import { Conference } from "./types";

const pacific = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  hourCycle: "h23",
  hour: "2-digit",
});

export function deadlineTime(value: unknown, zone: unknown): number | undefined {
  if (typeof value !== "string" || typeof zone !== "string") return;
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) return;

  const iso = value.replace(" ", "T") + ".000Z";
  const wallTime = Date.parse(iso);
  if (!Number.isFinite(wallTime) || new Date(wallTime).toISOString() !== iso) return;

  const hour = 3_600_000;
  if (zone === "AoE") return wallTime + 12 * hour;
  if (zone === "PT") {
    // Only one offset should reproduce the Pacific wall clock. Skip missing or repeated hours at DST changes.
    const candidates = [7, 8].map((offset) => wallTime + offset * hour);
    const matches = candidates.filter((time) => pacific.format(time) === value.slice(11, 13));
    return matches.length === 1 ? matches[0] : undefined;
  }
  const utc = /^UTC([+-](?:0?\d|1[0-2]))?$/.exec(zone);
  if (utc) return wallTime - Number(utc[1] ?? 0) * hour;
}

export type Deadline = {
  year: number;
  link: string;
  stage: "Abstract" | "Paper";
  time: number;
};

export function nextDeadline(confs: Conference[], now: number): Deadline | undefined {
  let next: Deadline | undefined;
  for (const edition of confs) {
    if (!Array.isArray(edition?.timeline)) continue;
    const { year, link, timezone } = edition;
    if (!Number.isInteger(year) || year < 1000 || year > 9999) continue;
    if (typeof link !== "string" || !/^https?:\/\//i.test(link) || !URL.canParse(link)) continue;
    for (const round of edition.timeline) {
      for (const field of ["abstract_deadline", "deadline"] as const) {
        const time = deadlineTime(round?.[field], timezone);
        if (time !== undefined && time > now && (!next || time < next.time)) {
          next = { year, link, time, stage: field === "deadline" ? "Paper" : "Abstract" };
        }
      }
    }
  }
  return next;
}
