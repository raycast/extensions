import { Temporal } from "@js-temporal/polyfill";
import type { Due } from "./client";

export function zonedInstant(date: string, time: string, zone: string): number {
  const wall = Temporal.PlainDateTime.from(date + "T" + time);
  const instant = wall.toZonedDateTime(zone, { disambiguation: "compatible" });
  if (instant.toPlainDateTime().equals(wall)) return instant.epochMilliseconds;
  // OpenTodo places a nonexistent wall time at the beginning of the next valid minute.
  const transition = instant
    .add({ nanoseconds: 1 })
    .getTimeZoneTransition("previous");
  return (transition ?? instant).epochMilliseconds;
}

export function localDue(
  due?: Due | null,
  zone?: string,
): Due | null | undefined {
  if (!due?.tz || !due.time) return due;
  try {
    const instant = Temporal.Instant.fromEpochMilliseconds(
      zonedInstant(due.date, due.time, due.tz),
    );
    const local = instant.toZonedDateTimeISO(zone ?? Temporal.Now.timeZoneId());
    return {
      date: local.toPlainDate().toString(),
      time: local.toPlainTime().toString({ smallestUnit: "minute" }),
    };
  } catch {
    return due;
  }
}

export function localDate(date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join("-");
}
