import { eventId, Source, TimelineEvent } from "./events";
import { localDate, MONTHS } from "./localDate";

const LINE = /^reboot\s+time\s+\w{3}\s+(\w{3})\s+(\d{1,2})\s+(\d{4})\s+(\d{2}):(\d{2})\b/;
const BOOT_TIME = /^\{ sec = (\d+),/;

/** From the local minute, so that both sources give the same ID. */
function restartId(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  const day = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  return eventId("restart", `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`);
}

const restartEvent = (date: Date, source: Source): TimelineEvent => ({
  id: restartId(date),
  date,
  kind: "restart",
  category: "system",
  title: "Restart",
  source,
  packageIds: [],
});

/** Reads `sysctl -n kern.boottime`, which works for every account. */
export function parseBootTime(output: string): TimelineEvent | undefined {
  const match = BOOT_TIME.exec(output);
  if (!match) return undefined;
  const minute = Math.floor(Number(match[1]) / 60) * 60_000;
  // The restart log may round to the minute before or after.
  const aliases = [-1, 1].map((side) => restartId(new Date(minute + side * 60_000)));
  return { ...restartEvent(new Date(minute), "Boot Time"), aliases };
}

/** Reads `LC_ALL=C last -y reboot`. The times are local and exact to the minute; unclear ones are skipped. */
export function parseReboots(output: string): { events: TimelineEvent[]; skipped: number } {
  const events: TimelineEvent[] = [];
  let skipped = 0;
  for (const line of output.split("\n")) {
    if (!line.startsWith("reboot")) continue;
    const match = LINE.exec(line);
    const month = match ? MONTHS.indexOf(match[1]) : -1;
    if (!match || month < 0) {
      skipped++;
      continue;
    }
    const [, , day, year, hour, minute] = match;
    const date = localDate(Number(year), month, Number(day), Number(hour), Number(minute));
    if (!date) {
      skipped++;
      continue;
    }
    events.push(restartEvent(date, "Restart Log"));
  }
  return { events, skipped };
}
