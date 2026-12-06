import type { RecordSchedule, ScheduledChange } from "@nohead/sdk"

/** When a record publishes and unpublishes on its own. */
export type Schedule = Pick<RecordSchedule, "publish_at" | "unpublish_at">

/**
 * A collection's scheduled changes by record: its publishes and
 * unpublishes, as a draft's merge changes content, not whether it's live.
 */
export function schedulesOf(changes: ScheduledChange[]): Map<string, Schedule> {
  const schedules = new Map<string, Schedule>()
  for (const change of changes) {
    if (change.action === "merge") continue
    const schedule = schedules.get(change.record_id) ?? {
      publish_at: null,
      unpublish_at: null,
    }
    schedule[`${change.action}_at`] = change.at
    schedules.set(change.record_id, schedule)
  }
  return schedules
}

/** "Publishes tomorrow at 9:00 · Unpublishes Dec 20 at 18:00", as Nohead says it. */
export function scheduleSummary(
  schedule: Schedule | null | undefined,
  now = Date.now()
): string | null {
  if (!schedule) return null
  const parts = [
    schedule.publish_at &&
      `Publishes ${scheduledTime(schedule.publish_at, now)}`,
    schedule.unpublish_at &&
      `Unpublishes ${scheduledTime(schedule.unpublish_at, now)}`,
  ].filter(Boolean)
  return parts.length ? parts.join(" · ") : null
}

const clock = new Intl.DateTimeFormat(undefined, { timeStyle: "short" })
const dayThisYear = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
})
const dayOtherYear = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" })
const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()

/** "today at 9:00", "tomorrow at …", "Dec 20 at …", in the person's time. */
function scheduledTime(iso: string, now: number): string {
  const at = new Date(iso)
  const today = new Date(now)
  // Rounded, since a day with a daylight saving change has 23 or 25 hours.
  const days = Math.round((startOfDay(at) - startOfDay(today)) / 86_400_000)
  const day =
    days === 0
      ? "today"
      : days === 1
        ? "tomorrow"
        : (at.getFullYear() === today.getFullYear()
            ? dayThisYear
            : dayOtherYear
          ).format(at)
  return `${day} at ${clock.format(at)}`
}

/**
 * Where a new schedule starts: the next whole hour, so the time picked
 * first is already in the future.
 */
export function nextHour(now = new Date()): Date {
  const next = new Date(now)
  next.setHours(next.getHours() + 1, 0, 0, 0)
  return next
}

/**
 * The times a schedule form opens with: the record's schedule, or, with
 * none, the change the form is for (publishing an unpublished record,
 * unpublishing a live one) at the next hour.
 */
export function initialTimes(
  schedule: Schedule | null,
  published: boolean,
  now = new Date()
): { publishAt: Date | null; unpublishAt: Date | null } {
  const at = (iso: string | null | undefined) => (iso ? new Date(iso) : null)
  const scheduled = Boolean(schedule?.publish_at || schedule?.unpublish_at)
  return {
    publishAt: published
      ? null
      : (at(schedule?.publish_at) ?? (scheduled ? null : nextHour(now))),
    unpublishAt:
      at(schedule?.unpublish_at) ?? (published ? nextHour(now) : null),
  }
}

/**
 * Why a scheduled change failed, as a sentence, without the API's "Could
 * not be published: ", as the form says what failed.
 */
export function scheduleFailure(lastError: string): string {
  const reason = lastError.replace(/^Could not be \w+: /, "")
  const sentence = reason.charAt(0).toUpperCase() + reason.slice(1)
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`
}
